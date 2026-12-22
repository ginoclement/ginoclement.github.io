/**
 * Builds the blog from Markdown files in posts/.
 *
 * Each post becomes a real HTML page at /blog/<slug>/, plus an index at
 * /blog/. The pages are generated into blog/ (gitignored) before Vite starts
 * and added as build inputs, so Vite bundles their script and CSS like any
 * other page. In dev, editing a post regenerates the pages and reloads.
 *
 * A post is `posts/YYYY-MM-DD-some-slug.md` with optional front matter:
 *
 *   ---
 *   title: Some title
 *   description: One-line summary for the index and link previews
 *   date: 2026-12-18          (defaults to the filename's date)
 *   tags: photos, deck.gl
 *   series: Merlot 2026       (optional: a story told over several posts)
 *   seriesDescription: ...    (optional: intro for the series page; any part)
 *   draft: true               (shown in dev only)
 *   ---
 *
 * Tags get pages at /blog/tags/<tag>/; series get /blog/series/<slug>/ with
 * their parts in reading order (oldest first), and each part shows a "Part N
 * of M" box with previous/next links.
 *
 * ```mermaid fenced blocks render as diagrams in the browser.
 *
 * The app gets `__BLOG_POST_COUNT__` and `__BLOG_PUBLISHED__` (slugs of
 * published posts) so the Blog link, and anything linking to a post, can stay
 * hidden until there is something to read.
 */
import {mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {
  accentHue,
  articleHtml,
  escapeHtml,
  postFromSource,
  postMeta,
  seriesHref,
  seriesOrder,
  slugify
} from '../src/blog/markdown.js';

// Directory names under /blog/ that posts can't use as their slug.
const RESERVED_SLUGS = new Set(['tags', 'series']);

const SITE_NAME = 'Gino Clement';

function loadPosts(postsDir, includeDrafts) {
  let files = [];
  try {
    files = readdirSync(postsDir).filter((f) => f.endsWith('.md'));
  } catch {
    return [];
  }
  return files
    .map((file) => postFromSource(file, readFileSync(join(postsDir, file), 'utf8')))
    .filter((p) => includeDrafts || !p.draft)
    .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

const FONTS =
  'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,700&family=JetBrains+Mono:wght@400;600&display=swap';

function page({title, description, body}) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta name="theme-color" content="#0c0e13" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link rel="stylesheet" href="${FONTS}" />
  </head>
  <body>
    <header class="blog-header">
      <a class="home" href="/">${SITE_NAME}</a>
      <nav>
        <a href="/photography/">Photography</a>
        <a href="/projects/">Projects</a>
        <a href="/blog/">Blog</a>
      </nav>
    </header>
    <main class="blog-main">
${body}
    </main>
    <footer class="site-foot">
      <a href="/">ginoclement.com</a>
      <span>·</span>
      <a href="/blog/">Blog</a>
      <span>·</span>
      <a href="/projects/">Projects</a>
      <span>·</span>
      <a href="/photography/">Photography</a>
    </footer>
    <script type="module" src="/src/blog/main.js"></script>
  </body>
</html>
`;
}

function postItems(posts) {
  return posts
    .map(
      (p) => `      <li style="--h: ${accentHue(p.slug)}">
        <a href="/blog/${p.slug}/">
          <h2>${escapeHtml(p.title)}</h2>
          ${p.description ? `<p>${escapeHtml(p.description)}</p>` : ''}
          <div class="post-meta">${postMeta(p)}${p.series ? ` · ${escapeHtml(p.series)}` : ''}</div>
        </a>
      </li>`
    )
    .join('\n');
}

/** Groups posts by series: [{slug, title, description, parts (reading order)}]. */
function seriesList(posts) {
  const bySlug = new Map();
  for (const p of posts) {
    if (!p.seriesSlug) continue;
    const s = bySlug.get(p.seriesSlug) ?? {slug: p.seriesSlug, title: p.series, description: '', parts: []};
    s.parts.push(p);
    s.description ||= p.seriesDescription;
    bySlug.set(p.seriesSlug, s);
  }
  return [...bySlug.values()]
    .map((s) => ({...s, parts: seriesOrder(s.parts)}))
    .sort((a, b) => b.parts.at(-1).date.localeCompare(a.parts.at(-1).date));
}

function tagList(posts) {
  const byTag = new Map();
  for (const p of posts) {
    for (const tag of p.tags) {
      const slug = slugify(tag);
      if (!slug) continue;
      const t = byTag.get(slug) ?? {slug, name: tag, posts: []};
      t.posts.push(p);
      byTag.set(slug, t);
    }
  }
  return [...byTag.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function indexPage(posts, series, tags) {
  const seriesBlock = series.length
    ? `      <h2 class="list-head">Series</h2>
      <ul class="series-list">
${series
  .map(
    (s) => `        <li style="--h: ${accentHue(s.slug)}">
          <a href="/blog/series/${s.slug}/">
            <strong>${escapeHtml(s.title)}</strong>
            <span>${s.parts.length} part${s.parts.length === 1 ? '' : 's'} · latest ${escapeHtml(s.parts.at(-1).date)}</span>
          </a>
        </li>`
  )
  .join('\n')}
      </ul>
      <h2 class="list-head">All posts</h2>`
    : '';
  const tagCloud = tags.length
    ? `      <div class="tags tag-cloud">${tags
        .map((t) => `<a href="/blog/tags/${t.slug}/">${escapeHtml(t.name)} <em>${t.posts.length}</em></a>`)
        .join('')}</div>`
    : '';
  return page({
    title: `Blog — ${SITE_NAME}`,
    description: `Writing by ${SITE_NAME}.`,
    body: `      <h1>Blog</h1>
${tagCloud}
${seriesBlock}
      <ul class="post-list">
${posts.length ? postItems(posts) : '      <li class="empty">No posts yet.</li>'}
      </ul>`
  });
}

function seriesPage(s) {
  return page({
    title: `${s.title} — ${SITE_NAME}`,
    description: s.description || `A ${s.parts.length}-part series by ${SITE_NAME}.`,
    body: `      <p class="crumb"><a href="/blog/">Blog</a> · Series</p>
      <h1>${escapeHtml(s.title)}</h1>
      ${s.description ? `<p class="lede">${escapeHtml(s.description)}</p>` : ''}
      <ol class="post-list series-parts">
${postItems(s.parts)}
      </ol>`
  });
}

function tagPage(t) {
  return page({
    title: `Posts tagged “${t.name}” — ${SITE_NAME}`,
    description: `Posts by ${SITE_NAME} tagged ${t.name}.`,
    body: `      <p class="crumb"><a href="/blog/">Blog</a> · Tag</p>
      <h1>${escapeHtml(t.name)}</h1>
      <ul class="post-list">
${postItems(t.posts)}
      </ul>`
  });
}

function postPage(post, seriesParts) {
  return page({
    title: `${post.title} — ${SITE_NAME}`,
    description: post.description || post.title,
    body: `${articleHtml(post, {seriesParts})}
      <footer class="post-footer"><a href="/blog/">← All posts</a>${
        post.series ? ` · <a href="${seriesHref(post)}">${escapeHtml(post.series)}</a>` : ''
      }</footer>`
  });
}

export default function blog({postsDir = 'posts', outDir = 'blog'} = {}) {
  let root;
  let includeDrafts;
  let publishedCount = 0;
  let publishedSlugs = [];

  const generate = () => {
    const out = resolve(root, outDir);
    const posts = loadPosts(resolve(root, postsDir), includeDrafts);
    publishedSlugs = posts.filter((p) => !p.draft).map((p) => p.slug);
    publishedCount = publishedSlugs.length;
    rmSync(out, {recursive: true, force: true});
    mkdirSync(out, {recursive: true});
    for (const post of posts) {
      if (RESERVED_SLUGS.has(post.slug)) {
        throw new Error(`Post slug "${post.slug}" is reserved for /blog/${post.slug}/; rename the file.`);
      }
    }
    const series = seriesList(posts);
    const tags = tagList(posts);
    const write = (dir, html, key) => {
      mkdirSync(join(out, dir), {recursive: true});
      writeFileSync(join(out, dir, 'index.html'), html);
      inputs[key] = join(out, dir, 'index.html');
    };
    const inputs = {};
    write('', indexPage(posts, series, tags), 'blog');
    for (const post of posts) {
      const parts = series.find((s) => s.slug === post.seriesSlug)?.parts ?? [];
      write(post.slug, postPage(post, parts), `blog-${post.slug}`);
    }
    for (const s of series) write(join('series', s.slug), seriesPage(s), `blog-series-${s.slug}`);
    for (const t of tags) write(join('tags', t.slug), tagPage(t), `blog-tag-${t.slug}`);
    return inputs;
  };

  return {
    name: 'blog',
    config(config, {command}) {
      root = resolve(config.root ?? process.cwd());
      includeDrafts = command === 'serve';
      const input = generate();
      return {
        build: {rollupOptions: {input}},
        define: {
          __BLOG_POST_COUNT__: JSON.stringify(publishedCount),
          __BLOG_PUBLISHED__: JSON.stringify(publishedSlugs)
        }
      };
    },
    configureServer(server) {
      const dir = resolve(root, postsDir);
      server.watcher.add(dir);
      const onChange = (file) => {
        if (!file.startsWith(dir)) return;
        generate();
        server.ws.send({type: 'full-reload'});
      };
      server.watcher.on('add', onChange);
      server.watcher.on('change', onChange);
      server.watcher.on('unlink', onChange);
    }
  };
}
