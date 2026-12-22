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
import {
  articleHtml,
  escapeHtml,
  postFromSource,
  postMeta
} from '../src/blog/markdown.js';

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
  return page({
    title: `${post.title} — ${SITE_NAME}`,
    description: post.description || post.title,
    body: `${articleHtml(post)}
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
