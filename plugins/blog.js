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
 *   draft: true               (shown in dev only)
 *   ---
 *
 * ```mermaid fenced blocks render as diagrams in the browser.
 *
 * The app gets `__BLOG_POST_COUNT__` (published posts only) so the Blog link
 * can stay hidden until there is something to read.
 */
import {mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {Marked} from 'marked';

const SITE_NAME = 'Gino Clement';

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function slugify(s) {
  return s
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z]+;/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

const marked = new Marked({
  gfm: true,
  renderer: {
    // Mermaid reads the diagram source from the element's text at runtime.
    code({text, lang}) {
      if (lang === 'mermaid') return `<pre class="mermaid">${escapeHtml(text)}</pre>\n`;
      const cls = lang ? ` class="language-${escapeHtml(lang)}"` : '';
      return `<pre><code${cls}>${escapeHtml(text)}</code></pre>\n`;
    },
    // Linkable headings.
    heading({tokens, depth}) {
      const html = this.parser.parseInline(tokens);
      const id = slugify(html);
      return `<h${depth} id="${id}"><a class="anchor" href="#${id}">${html}</a></h${depth}>\n`;
    }
  }
});

/** Parses a minimal `key: value` front matter block. */
function parseFrontMatter(source) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source);
  if (!match) return {meta: {}, body: source};
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const m = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (!m) continue;
    let value = m[2].trim().replace(/^(['"])(.*)\1$/, '$2');
    if (m[1] === 'tags') {
      value = value
        .replace(/^\[|\]$/g, '')
        .split(',')
        .map((t) => t.trim().replace(/^(['"])(.*)\1$/, '$2'))
        .filter(Boolean);
    } else if (value === 'true' || value === 'false') {
      value = value === 'true';
    }
    meta[m[1]] = value;
  }
  return {meta, body: source.slice(match[0].length)};
}

function loadPosts(postsDir, includeDrafts) {
  let files = [];
  try {
    files = readdirSync(postsDir).filter((f) => f.endsWith('.md'));
  } catch {
    return [];
  }
  return files
    .map((file) => {
      const {meta, body} = parseFrontMatter(readFileSync(join(postsDir, file), 'utf8'));
      const base = file.replace(/\.md$/, '');
      const fileDate = /^(\d{4}-\d{2}-\d{2})-/.exec(base)?.[1];
      const slug = meta.slug ? slugify(meta.slug) : slugify(base.replace(/^\d{4}-\d{2}-\d{2}-/, ''));
      const date = String(meta.date ?? fileDate ?? '');
      const words = body.split(/\s+/).filter(Boolean).length;
      return {
        slug,
        title: meta.title ?? slug,
        description: meta.description ?? '',
        date,
        tags: Array.isArray(meta.tags) ? meta.tags : [],
        draft: meta.draft === true,
        minutes: Math.max(1, Math.round(words / 230)),
        html: marked.parse(body)
      };
    })
    .filter((p) => includeDrafts || !p.draft)
    .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

function formatDate(date) {
  const d = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', {year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC'});
}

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
    <script type="module" src="/src/blog/main.js"></script>
  </body>
</html>
`;
}

function postMeta(post) {
  return [
    post.date && `<time datetime="${escapeHtml(post.date)}">${formatDate(post.date)}</time>`,
    `${post.minutes} min read`,
    post.draft && '<span class="draft">draft</span>'
  ]
    .filter(Boolean)
    .join(' · ');
}

function indexPage(posts) {
  const items = posts.length
    ? posts
        .map(
          (p) => `      <li>
        <a href="/blog/${p.slug}/">
          <h2>${escapeHtml(p.title)}</h2>
          ${p.description ? `<p>${escapeHtml(p.description)}</p>` : ''}
          <div class="post-meta">${postMeta(p)}</div>
        </a>
      </li>`
        )
        .join('\n')
    : '      <li class="empty">No posts yet.</li>';
  return page({
    title: `Blog — ${SITE_NAME}`,
    description: `Writing by ${SITE_NAME}.`,
    body: `      <h1>Blog</h1>
      <ul class="post-list">
${items}
      </ul>`
  });
}

function postPage(post) {
  const tags = post.tags.length
    ? `<div class="tags">${post.tags.map((t) => `<span>${escapeHtml(t)}</span>`).join('')}</div>`
    : '';
  return page({
    title: `${post.title} — ${SITE_NAME}`,
    description: post.description || post.title,
    body: `      <article class="post">
        <header>
          <h1>${escapeHtml(post.title)}</h1>
          <div class="post-meta">${postMeta(post)}</div>
          ${tags}
        </header>
${post.html}
      </article>
      <footer class="post-footer"><a href="/blog/">← All posts</a></footer>`
  });
}

export default function blog({postsDir = 'posts', outDir = 'blog'} = {}) {
  let root;
  let includeDrafts;
  let publishedCount = 0;

  const generate = () => {
    const out = resolve(root, outDir);
    const posts = loadPosts(resolve(root, postsDir), includeDrafts);
    publishedCount = posts.filter((p) => !p.draft).length;
    rmSync(out, {recursive: true, force: true});
    mkdirSync(out, {recursive: true});
    writeFileSync(join(out, 'index.html'), indexPage(posts));
    const inputs = {blog: join(out, 'index.html')};
    for (const post of posts) {
      mkdirSync(join(out, post.slug), {recursive: true});
      writeFileSync(join(out, post.slug, 'index.html'), postPage(post));
      inputs[`blog-${post.slug}`] = join(out, post.slug, 'index.html');
    }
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
        define: {__BLOG_POST_COUNT__: JSON.stringify(publishedCount)}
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
