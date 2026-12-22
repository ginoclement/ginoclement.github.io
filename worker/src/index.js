/**
 * API for the photo gallery, backed by a Cloudflare R2 bucket.
 *
 * Photos live at the root of the bucket (key = filename), so files uploaded
 * straight through the Cloudflare dashboard are picked up too (see /api/sync).
 * Gallery metadata (dominant color, palette, published flag) lives in a single
 * JSON object at the reserved key `_manifest.json`.
 *
 * Public endpoints:
 *   GET  /api/gallery          -> {data: [{name, color}]} of published photos
 *   GET  /images/<name>        -> the image bytes
 *   GET  /api/links            -> {links} curated for the Projects page (minus hidden)
 *   GET  /api/paths            -> {paths} short URLs resolved by the site's 404.html
 *   GET  /api/contact          -> {enabled: true}; lets the site show its form
 *   POST /api/contact          -> store a contact-form message (read in the admin)
 *
 * Admin endpoints (require a Google OIDC ID token in `Authorization: Bearer`,
 * verified against Google's JWKS and the ALLOWED_EMAILS allowlist):
 *   GET    /api/photos         -> full manifest entries
 *   PUT    /api/photos/<name>  -> upload image bytes (metadata in x-photo-meta)
 *   PATCH  /api/photos/<name>  -> update {published, title, color, palette, ...}
 *   DELETE /api/photos/<name>  -> remove image and manifest entry
 *   POST   /api/sync           -> register bucket objects missing from manifest
 *   GET    /api/links/all      -> every link, including hidden ones
 *   PUT    /api/links          -> replace {links}
 *   PUT    /api/paths          -> replace {paths}
 *   GET    /api/messages       -> contact-form messages, newest first
 *   DELETE /api/messages/<id>  -> delete one message
 *   GET    /api/posts          -> blog posts (Markdown in the site repo's posts/)
 *   PUT    /api/posts          -> create/update a post {path, content, sha?, message}
 *   DELETE /api/posts          -> delete a post {path, sha, message}
 *
 * Posts are committed to GitHub through its contents API, so they stay in git
 * and the site's deploy workflow publishes them. Needs the GITHUB_TOKEN secret
 * (fine-grained, Contents: read & write on the site repo).
 */

const MANIFEST_KEY = '_manifest.json';
const LINKS_KEY = '_links.json';
const SETTINGS_KEY = '_settings.json';
const PATHS_KEY = '_paths.json';
const MESSAGE_PREFIX = '_messages/';
const MESSAGES_PER_HOUR = 3;
// Site paths that configured paths may not claim.
const RESERVED_PATHS = new Set(['projects', 'blog', 'photography', 'admin', 'admin.html', 'assets', 'api', 'images', '404.html']);
const PATH_TYPES = new Set(['redirect', 'placeholder']);
const THUMB_PREFIX = '_thumbs/';
const LEGACY_THUMB_PREFIX = '_thumb_';
const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const IMAGE_EXTENSIONS = /\.(jpe?g|png|webp|avif|gif)$/i;

// ---------------------------------------------------------------- OIDC auth

let jwksCache = {keys: null, fetchedAt: 0};

async function getJwks({force = false} = {}) {
  const age = Date.now() - jwksCache.fetchedAt;
  // Forced refreshes (an unknown key id: Google rotated its keys) are allowed
  // at most once a minute so bad tokens can't hammer Google.
  if (!jwksCache.keys || age > 60 * 60 * 1000 || (force && age > 60 * 1000)) {
    const res = await fetch(JWKS_URL);
    if (!res.ok) throw new Error('failed to fetch Google JWKS');
    jwksCache = {keys: (await res.json()).keys, fetchedAt: Date.now()};
  }
  return jwksCache.keys;
}

function b64urlToBytes(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  const pad = s.length % 4 ? '='.repeat(4 - (s.length % 4)) : '';
  return Uint8Array.from(atob(s + pad), (c) => c.charCodeAt(0));
}

function decodeJwtPart(part) {
  return JSON.parse(new TextDecoder().decode(b64urlToBytes(part)));
}

/**
 * Verifies a Google ID token. Returns {payload} on success, or {reason}: a
 * short code the admin shows, so a rejected sign-in never fails silently.
 */
async function verifyIdToken(token, env) {
  try {
    const [headerPart, payloadPart, signaturePart] = token.split('.');
    if (!signaturePart) return {reason: 'malformed'};
    const header = decodeJwtPart(headerPart);
    const payload = decodeJwtPart(payloadPart);
    if (header.alg !== 'RS256') return {reason: 'bad-algorithm'};

    let jwk = (await getJwks()).find((k) => k.kid === header.kid);
    if (!jwk) jwk = (await getJwks({force: true})).find((k) => k.kid === header.kid);
    if (!jwk) return {reason: 'unknown-signing-key'};
    const key = await crypto.subtle.importKey(
      'jwk', jwk, {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, false, ['verify']
    );
    const valid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      b64urlToBytes(signaturePart),
      new TextEncoder().encode(`${headerPart}.${payloadPart}`)
    );
    if (!valid) return {reason: 'bad-signature'};

    const allowedEmails = (env.ALLOWED_EMAILS ?? '')
      .split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
    if (!ISSUERS.includes(payload.iss)) return {reason: 'wrong-issuer'};
    if (payload.aud !== env.GOOGLE_CLIENT_ID) return {reason: 'wrong-client-id'};
    // A little leeway for clock skew between Google and the Worker.
    if (payload.exp * 1000 < Date.now() - 60 * 1000) return {reason: 'expired'};
    if (!payload.email_verified) return {reason: 'email-not-verified'};
    if (!allowedEmails.includes((payload.email ?? '').toLowerCase())) return {reason: 'account-not-allowed'};
    return {payload};
  } catch {
    return {reason: 'verification-failed'};
  }
}

async function requireAuth(request, env) {
  const auth = request.headers.get('authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  return token ? verifyIdToken(token, env) : {reason: 'missing-token'};
}

// ----------------------------------------------------------------- manifest

async function loadManifest(env) {
  const obj = await env.PHOTOS.get(MANIFEST_KEY);
  if (!obj) return {photos: {}};
  try {
    return await obj.json();
  } catch {
    return {photos: {}};
  }
}

async function loadLinks(env) {
  const obj = await env.PHOTOS.get(LINKS_KEY);
  if (!obj) return [];
  try {
    return (await obj.json()).links ?? [];
  } catch {
    return [];
  }
}

function saveManifest(env, manifest) {
  return env.PHOTOS.put(MANIFEST_KEY, JSON.stringify(manifest), {
    httpMetadata: {contentType: 'application/json'}
  });
}

function photoList(manifest) {
  return Object.entries(manifest.photos)
    .map(([name, entry]) => ({name, ...entry}))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ------------------------------------------------------------------ helpers

function corsHeaders(request, env) {
  const origin = request.headers.get('origin') ?? '';
  const allowed = (env.ALLOWED_ORIGINS ?? '')
    .split(',').map((o) => o.trim()).filter(Boolean);
  if (!allowed.includes(origin)) return {};
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET,PUT,PATCH,POST,DELETE,OPTIONS',
    'access-control-allow-headers': 'authorization,content-type,x-photo-meta',
    'access-control-max-age': '86400',
    vary: 'origin'
  };
}

function json(body, status, extraHeaders) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {'content-type': 'application/json', ...extraHeaders}
  });
}

/**
 * Validates a photo key. Folder paths are allowed ("trips/utah/arch.jpg");
 * empty segments, traversal, and reserved _-prefixed segments are not.
 */
function validName(name) {
  if (!name || name.includes('..')) return false;
  const segments = name.split('/');
  return segments.every((s) => s && !s.startsWith('_') && s !== '.');
}

/** Extracts and validates the photo name from a route path. */
function photoName(pathname, prefix) {
  const name = decodeURIComponent(pathname.slice(prefix.length));
  return validName(name) ? name : null;
}

async function getThumb(env, name) {
  return (
    (await env.PHOTOS.get(THUMB_PREFIX + name)) ??
    (await env.PHOTOS.get(LEGACY_THUMB_PREFIX + name))
  );
}

async function deleteThumbs(env, name) {
  await env.PHOTOS.delete(THUMB_PREFIX + name);
  await env.PHOTOS.delete(LEGACY_THUMB_PREFIX + name);
}

// --------------------------------------------------------- contact messages

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function saveContactMessage(request, env) {
  let data;
  try {
    data = await request.json();
  } catch {
    return {status: 400, body: {error: 'bad json'}};
  }
  // Bots fill the hidden "website" field or submit instantly; pretend success.
  if (data.website || (Number(data.elapsedMs) || 0) < 3000) return {status: 200, body: {ok: true}};
  const name = String(data.name ?? '').trim().slice(0, 120);
  const email = String(data.email ?? '').trim().slice(0, 200);
  const message = String(data.message ?? '').trim().slice(0, 5000);
  if (!message || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return {status: 400, body: {error: 'Please include your email address and a message.'}};
  }
  // Rate limit per sender IP (stored only as a truncated hash).
  const ipHash = (await sha256Hex(request.headers.get('cf-connecting-ip') ?? 'unknown')).slice(0, 12);
  const now = Date.now();
  const recent = await env.PHOTOS.list({prefix: MESSAGE_PREFIX, limit: 1000});
  const fromSender = recent.objects.filter((o) => {
    const [ts, hash] = o.key.slice(MESSAGE_PREFIX.length).replace(/\.json$/, '').split('-');
    return hash === ipHash && now - Number(ts) < 60 * 60 * 1000;
  });
  if (fromSender.length >= MESSAGES_PER_HOUR) {
    return {status: 429, body: {error: 'Too many messages — please try again later.'}};
  }
  const id = `${now}-${ipHash}-${crypto.randomUUID().slice(0, 8)}`;
  await env.PHOTOS.put(`${MESSAGE_PREFIX}${id}.json`, JSON.stringify({id, name, email, message, receivedAt: now}), {
    httpMetadata: {contentType: 'application/json'}
  });
  return {status: 200, body: {ok: true}};
}

async function listMessages(env) {
  const listing = await env.PHOTOS.list({prefix: MESSAGE_PREFIX, limit: 1000});
  const messages = await Promise.all(
    listing.objects.map(async (o) => {
      const obj = await env.PHOTOS.get(o.key);
      return obj ? obj.json() : null;
    })
  );
  return messages.filter(Boolean).sort((a, b) => b.receivedAt - a.receivedAt);
}

// -------------------------------------------------------------- blog posts

const POST_PATH = /^posts\/\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]*\.md$/;

function postsConfig(env) {
  return {
    repo: env.GITHUB_REPO || 'ginoclement/ginoclement.github.io',
    branch: env.GITHUB_BRANCH || 'master',
    author: {
      name: env.POSTS_AUTHOR_NAME || 'Gino Clement',
      email: env.POSTS_AUTHOR_EMAIL || '6053220+ginoclement@users.noreply.github.com'
    }
  };
}

async function github(env, method, path, body) {
  if (!env.GITHUB_TOKEN) throw new Error('GITHUB_TOKEN secret is not set on the Worker');
  const res = await fetch(`https://api.github.com${path}`, {
    method,
    headers: {
      authorization: `Bearer ${env.GITHUB_TOKEN}`,
      accept: 'application/vnd.github+json',
      'user-agent': 'ginoclement-site-admin',
      ...(body ? {'content-type': 'application/json'} : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || `GitHub ${method} failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function utf8ToBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function base64ToUtf8(b64) {
  return new TextDecoder().decode(b64ToBytes(b64.replace(/\s/g, '')));
}

function b64ToBytes(b64) {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

async function listPosts(env) {
  const {repo, branch} = postsConfig(env);
  let entries;
  try {
    entries = await github(env, 'GET', `/repos/${repo}/contents/posts?ref=${branch}`);
  } catch (err) {
    if (err.status === 404) return [];
    throw err;
  }
  const files = entries.filter((e) => e.type === 'file' && POST_PATH.test(e.path));
  return Promise.all(
    files.map(async (f) => {
      const file = await github(env, 'GET', `/repos/${repo}/contents/${f.path}?ref=${branch}`);
      return {path: f.path, sha: file.sha, content: base64ToUtf8(file.content)};
    })
  );
}

// ------------------------------------------------------------------- routes

async function handle(request, env) {
  const url = new URL(request.url);
  const cors = corsHeaders(request, env);
  const method = request.method;

  if (method === 'OPTIONS') {
    return new Response(null, {status: 204, headers: cors});
  }

  // --- public ---

  if (method === 'GET' && url.pathname === '/api/gallery') {
    const manifest = await loadManifest(env);
    const data = photoList(manifest)
      .filter((p) => p.published && p.color && !p.archived)
      .map(({name, title, color, palette, exif, features, uploadedAt}) => ({
        name,
        title,
        color,
        palette,
        exif,
        features,
        v: uploadedAt
      }));
    return json({data}, 200, {
      ...cors,
      'access-control-allow-origin': '*',
      'cache-control': 'public, max-age=60'
    });
  }

  if (method === 'GET' && url.pathname === '/api/links') {
    // Hidden links are left out entirely, not just unrendered.
    const links = (await loadLinks(env)).filter((l) => !l.hidden);
    return json({links}, 200, {
      ...cors,
      'access-control-allow-origin': '*',
      'cache-control': 'public, max-age=60'
    });
  }

  if (method === 'GET' && url.pathname === '/api/paths') {
    const obj = await env.PHOTOS.get(PATHS_KEY);
    const body = obj ? await obj.text() : '{"paths":[]}';
    return new Response(body, {
      status: 200,
      headers: {
        'content-type': 'application/json',
        ...cors,
        'access-control-allow-origin': '*',
        'cache-control': 'public, max-age=60'
      }
    });
  }

  if (method === 'GET' && url.pathname === '/api/settings') {
    const obj = await env.PHOTOS.get(SETTINGS_KEY);
    const body = obj ? await obj.text() : '{"views":{}}';
    return new Response(body, {
      status: 200,
      headers: {
        'content-type': 'application/json',
        ...cors,
        'access-control-allow-origin': '*',
        'cache-control': 'public, max-age=60'
      }
    });
  }

  if (method === 'GET' && url.pathname.startsWith('/faces/')) {
    const slug = url.pathname.slice('/faces/'.length);
    if (!/^[a-z0-9-]{1,60}$/.test(slug)) return json({error: 'bad name'}, 400, cors);
    const obj = await env.PHOTOS.get(`_faces/${slug}`);
    if (!obj) return json({error: 'not found'}, 404, cors);
    return new Response(obj.body, {
      headers: {
        'content-type': obj.httpMetadata?.contentType ?? 'image/jpeg',
        etag: obj.httpEtag,
        'cache-control': 'public, max-age=86400',
        'access-control-allow-origin': '*'
      }
    });
  }

  if (method === 'GET' && url.pathname === '/api/contact') {
    return json({enabled: true}, 200, {...cors, 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=300'});
  }

  if (method === 'POST' && url.pathname === '/api/contact') {
    const {status, body} = await saveContactMessage(request, env);
    return json(body, status, {...cors, 'access-control-allow-origin': '*'});
  }

  if (method === 'GET' && url.pathname.startsWith('/images/')) {
    const name = photoName(url.pathname, '/images/');
    if (!name) return json({error: 'bad name'}, 400, cors);
    // ?thumb=1 serves the small variant, falling back to the original.
    let obj = null;
    if (url.searchParams.get('thumb')) {
      obj = await getThumb(env, name);
    }
    if (!obj) obj = await env.PHOTOS.get(name);
    if (!obj) return json({error: 'not found'}, 404, cors);
    return new Response(obj.body, {
      headers: {
        'content-type': obj.httpMetadata?.contentType ?? 'image/jpeg',
        etag: obj.httpEtag,
        'cache-control': 'public, max-age=86400',
        'access-control-allow-origin': '*'
      }
    });
  }

  // --- admin ---

  const auth = await requireAuth(request, env);
  if (!auth.payload) return json({error: 'unauthorized', reason: auth.reason}, 401, cors);
  const user = auth.payload;

  if (method === 'GET' && url.pathname === '/api/messages') {
    return json({messages: await listMessages(env)}, 200, cors);
  }

  if (method === 'DELETE' && url.pathname.startsWith('/api/messages/')) {
    const id = url.pathname.slice('/api/messages/'.length);
    if (!/^\d+-[0-9a-f]{12}-[0-9a-f]{8}$/.test(id)) return json({error: 'bad id'}, 400, cors);
    await env.PHOTOS.delete(`${MESSAGE_PREFIX}${id}.json`);
    return json({deleted: id}, 200, cors);
  }

  if (url.pathname === '/api/posts') {
    try {
      if (method === 'GET') return json({posts: await listPosts(env)}, 200, cors);
      let data;
      try {
        data = await request.json();
      } catch {
        return json({error: 'bad json'}, 400, cors);
      }
      if (!POST_PATH.test(data.path ?? '')) {
        return json({error: 'path must look like posts/YYYY-MM-DD-slug.md'}, 400, cors);
      }
      const {repo, branch, author} = postsConfig(env);
      const message = String(data.message || `Update ${data.path}`).slice(0, 200);
      if (method === 'PUT') {
        if (typeof data.content !== 'string' || data.content.length > 200_000) {
          return json({error: 'content must be a string under 200 KB'}, 400, cors);
        }
        const result = await github(env, 'PUT', `/repos/${repo}/contents/${data.path}`, {
          message,
          content: utf8ToBase64(data.content),
          branch,
          author,
          committer: author,
          // Without a sha GitHub only creates; with a stale one it refuses (409).
          ...(data.sha ? {sha: data.sha} : {})
        });
        return json({path: data.path, sha: result.content.sha, commit: result.commit.sha}, 200, cors);
      }
      if (method === 'DELETE') {
        const result = await github(env, 'DELETE', `/repos/${repo}/contents/${data.path}`, {
          message,
          sha: data.sha,
          branch,
          author,
          committer: author
        });
        return json({deleted: data.path, commit: result.commit.sha}, 200, cors);
      }
    } catch (err) {
      const status = err.status === 409 || err.status === 422 ? 409 : 502;
      return json({error: err.message}, status, cors);
    }
  }

  if (method === 'PUT' && url.pathname === '/api/settings') {
    let data;
    try {
      data = await request.json();
    } catch {
      return json({error: 'bad json'}, 400, cors);
    }
    const entries = Object.entries(data.views ?? {}).slice(0, 50);
    const views = {};
    for (const [key, value] of entries) {
      if (typeof value === 'boolean') views[String(key).slice(0, 40)] = value;
    }
    const faceStyle = ['still', 'drift', 'parallax'].includes(data.faceStyle)
      ? data.faceStyle
      : 'drift';
    await env.PHOTOS.put(SETTINGS_KEY, JSON.stringify({views, faceStyle}), {
      httpMetadata: {contentType: 'application/json'}
    });
    return json({views, faceStyle}, 200, cors);
  }

  if (url.pathname.startsWith('/api/faces/')) {
    const slug = url.pathname.slice('/api/faces/'.length);
    if (!/^[a-z0-9-]{1,60}$/.test(slug)) return json({error: 'bad name'}, 400, cors);
    if (method === 'PUT') {
      const contentType = request.headers.get('content-type') ?? '';
      if (!contentType.startsWith('image/')) {
        return json({error: 'body must be an image'}, 400, cors);
      }
      await env.PHOTOS.put(`_faces/${slug}`, request.body, {
        httpMetadata: {contentType}
      });
      return json({image: slug}, 200, cors);
    }
    if (method === 'DELETE') {
      await env.PHOTOS.delete(`_faces/${slug}`);
      return json({deleted: slug}, 200, cors);
    }
  }

  if (method === 'GET' && url.pathname === '/api/links/all') {
    return json({links: await loadLinks(env)}, 200, cors);
  }

  if (method === 'PUT' && url.pathname === '/api/links') {
    let data;
    try {
      data = await request.json();
    } catch {
      return json({error: 'bad json'}, 400, cors);
    }
    if (!Array.isArray(data.links) || data.links.length > 100) {
      return json({error: 'links must be an array of at most 100'}, 400, cors);
    }
    const links = data.links
      .map((l) => ({
        title: String(l.title ?? '').slice(0, 80),
        url: String(l.url ?? '').slice(0, 300),
        description: String(l.description ?? '').slice(0, 300),
        tag: String(l.tag ?? '').slice(0, 40),
        hidden: Boolean(l.hidden),
        image: /^[a-z0-9-]{1,60}$/.test(l.image ?? '') ? l.image : '',
        imageV: Number(l.imageV) || 0,
        motion: ['still', 'drift', 'zoom', 'sway', 'parallax'].includes(l.motion)
          ? l.motion
          : ''
      }))
      .filter((l) => l.title && /^https?:\/\//.test(l.url));
    await env.PHOTOS.put(LINKS_KEY, JSON.stringify({links}), {
      httpMetadata: {contentType: 'application/json'}
    });
    return json({links}, 200, cors);
  }

  if (method === 'PUT' && url.pathname === '/api/paths') {
    let data;
    try {
      data = await request.json();
    } catch {
      return json({error: 'bad json'}, 400, cors);
    }
    if (!Array.isArray(data.paths) || data.paths.length > 100) {
      return json({error: 'paths must be an array of at most 100'}, 400, cors);
    }
    const seen = new Set();
    const paths = [];
    for (const p of data.paths) {
      const path = String(p.path ?? '')
        .trim()
        .toLowerCase()
        .replace(/^\/+|\/+$/g, '');
      const type = PATH_TYPES.has(p.type) ? p.type : 'redirect';
      const target = String(p.target ?? '').trim().slice(0, 300);
      if (!/^[a-z0-9][a-z0-9._-]*(\/[a-z0-9][a-z0-9._-]*)*$/.test(path) || path.length > 80) {
        return json({error: `invalid path "${p.path}"`}, 400, cors);
      }
      if (RESERVED_PATHS.has(path.split('/')[0])) {
        return json({error: `/${path} is reserved by the site`}, 400, cors);
      }
      if (seen.has(path)) return json({error: `duplicate path /${path}`}, 400, cors);
      if (target && !/^https?:\/\//.test(target)) {
        return json({error: `target for /${path} must be an http(s) URL`}, 400, cors);
      }
      if (type === 'redirect' && !target) {
        return json({error: `redirect /${path} needs a target URL`}, 400, cors);
      }
      seen.add(path);
      paths.push({
        path,
        type,
        target,
        title: String(p.title ?? '').slice(0, 80),
        description: String(p.description ?? '').slice(0, 300)
      });
    }
    await env.PHOTOS.put(PATHS_KEY, JSON.stringify({paths}), {
      httpMetadata: {contentType: 'application/json'}
    });
    return json({paths}, 200, cors);
  }

  if (method === 'GET' && url.pathname === '/api/photos') {
    const manifest = await loadManifest(env);
    return json({photos: photoList(manifest), user: user.email}, 200, cors);
  }

  if (method === 'POST' && url.pathname === '/api/sync') {
    const manifest = await loadManifest(env);
    let added = 0;
    let updated = 0;
    let cursor;
    do {
      const page = await env.PHOTOS.list({cursor, limit: 1000});
      for (const obj of page.objects) {
        const key = obj.key;
        if (!validName(key)) continue;
        if (!IMAGE_EXTENSIONS.test(key)) continue;
        if (!manifest.photos[key]) {
          manifest.photos[key] = {published: false, uploadedAt: Date.now(), size: obj.size};
          added++;
        } else if (manifest.photos[key].size !== obj.size) {
          manifest.photos[key].size = obj.size;
          updated++;
        }
      }
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    if (added || updated) await saveManifest(env, manifest);
    return json({added, updated, total: Object.keys(manifest.photos).length}, 200, cors);
  }

  if (url.pathname.startsWith('/api/photos/')) {
    const name = photoName(url.pathname, '/api/photos/');
    if (!name) return json({error: 'bad name'}, 400, cors);
    const manifest = await loadManifest(env);

    // PUT ?thumb=1 stores the small variant for an existing photo.
    if (method === 'PUT' && url.searchParams.get('thumb')) {
      const contentType = request.headers.get('content-type') ?? '';
      if (!contentType.startsWith('image/')) {
        return json({error: 'body must be an image'}, 400, cors);
      }
      if (!manifest.photos[name]) return json({error: 'not found'}, 404, cors);
      await env.PHOTOS.put(THUMB_PREFIX + name, request.body, {
        httpMetadata: {contentType}
      });
      manifest.photos[name].thumb = true;
      await saveManifest(env, manifest);
      return json({photo: {name, ...manifest.photos[name]}}, 200, cors);
    }

    if (method === 'PUT') {
      const contentType = request.headers.get('content-type') ?? '';
      if (!contentType.startsWith('image/')) {
        return json({error: 'body must be an image'}, 400, cors);
      }
      let meta = {};
      try {
        meta = JSON.parse(request.headers.get('x-photo-meta') ?? '{}');
      } catch {
        return json({error: 'bad x-photo-meta'}, 400, cors);
      }
      await env.PHOTOS.put(name, request.body, {
        httpMetadata: {contentType}
      });
      manifest.photos[name] = {
        ...manifest.photos[name],
        color: meta.color ?? manifest.photos[name]?.color ?? null,
        palette: meta.palette ?? manifest.photos[name]?.palette ?? null,
        exif: meta.exif ?? manifest.photos[name]?.exif ?? null,
        features: meta.features ?? manifest.photos[name]?.features ?? null,
        hash: meta.hash ?? manifest.photos[name]?.hash ?? null,
        width: meta.width ?? null,
        height: meta.height ?? null,
        size: meta.size ?? null,
        thumb: manifest.photos[name]?.thumb ?? false,
        published: manifest.photos[name]?.published ?? false,
        uploadedAt: Date.now()
      };
      await saveManifest(env, manifest);
      return json({photo: {name, ...manifest.photos[name]}}, 200, cors);
    }

    if (method === 'PATCH') {
      const entry = manifest.photos[name];
      if (!entry) return json({error: 'not found'}, 404, cors);
      const patch = await request.json();
      let finalName = name;

      // {name: "folder/new.jpg"} moves/renames the photo and its thumbnail.
      if (typeof patch.name === 'string' && patch.name !== name) {
        if (!validName(patch.name)) return json({error: 'bad target name'}, 400, cors);
        if (manifest.photos[patch.name]) {
          return json({error: 'target name already exists'}, 409, cors);
        }
        const obj = await env.PHOTOS.get(name);
        if (obj) {
          await env.PHOTOS.put(patch.name, obj.body, {httpMetadata: obj.httpMetadata});
          await env.PHOTOS.delete(name);
        }
        const thumb = await getThumb(env, name);
        if (thumb) {
          await env.PHOTOS.put(THUMB_PREFIX + patch.name, thumb.body, {
            httpMetadata: thumb.httpMetadata
          });
        }
        await deleteThumbs(env, name);
        delete manifest.photos[name];
        manifest.photos[patch.name] = entry;
        finalName = patch.name;
      }

      if (typeof patch.published === 'boolean') entry.published = patch.published;
      if (typeof patch.archived === 'boolean') entry.archived = patch.archived;
      if (typeof patch.title === 'string') entry.title = patch.title.trim().slice(0, 120) || undefined;
      if (Array.isArray(patch.color)) entry.color = patch.color;
      if (Array.isArray(patch.palette)) entry.palette = patch.palette;
      if (Array.isArray(patch.features)) entry.features = patch.features;
      if (patch.exif && typeof patch.exif === 'object') entry.exif = patch.exif;
      if (typeof patch.hash === 'string') entry.hash = patch.hash;
      await saveManifest(env, manifest);
      return json({photo: {name: finalName, ...entry}}, 200, cors);
    }

    if (method === 'DELETE') {
      await env.PHOTOS.delete(name);
      await deleteThumbs(env, name);
      delete manifest.photos[name];
      await saveManifest(env, manifest);
      return json({deleted: name}, 200, cors);
    }
  }

  return json({error: 'not found'}, 404, cors);
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (err) {
      return json({error: String(err)}, 500, corsHeaders(request, env));
    }
  }
};
