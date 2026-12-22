// Post parsing and rendering shared by the build (plugins/blog.js) and the
// admin's live preview, so a previewed post looks exactly like the published
// one. No Node or DOM APIs here.
import {Marked} from 'marked';

export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function slugify(s) {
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

const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

/** Parses a minimal `key: value` front matter block. */
export function parseFrontMatter(source) {
  const match = FRONT_MATTER.exec(source);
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

/** Inverse of parseFrontMatter: known keys first, then any extras. */
export function serializePost(meta, body) {
  const order = ['title', 'description', 'date', 'tags', 'draft'];
  const keys = [...order.filter((k) => k in meta), ...Object.keys(meta).filter((k) => !order.includes(k))];
  const lines = [];
  for (const key of keys) {
    let value = meta[key];
    if (value === undefined || value === null || value === '' || value === false) continue;
    if (Array.isArray(value)) {
      if (!value.length) continue;
      value = value.join(', ');
    }
    lines.push(`${key}: ${String(value).replace(/\r?\n/g, ' ')}`);
  }
  const text = body.replace(/^\s*\n/, '');
  return `---\n${lines.join('\n')}\n---\n\n${text.endsWith('\n') ? text : `${text}\n`}`;
}

/** Builds a post record from its file name (YYYY-MM-DD-slug.md) and source. */
export function postFromSource(file, source) {
  const {meta, body} = parseFrontMatter(source);
  const base = file.replace(/^.*\//, '').replace(/\.md$/, '');
  const fileDate = /^(\d{4}-\d{2}-\d{2})-/.exec(base)?.[1];
  const slug = meta.slug ? slugify(meta.slug) : slugify(base.replace(/^\d{4}-\d{2}-\d{2}-/, ''));
  const words = body.split(/\s+/).filter(Boolean).length;
  return {
    slug,
    title: meta.title ?? slug,
    description: meta.description ?? '',
    date: String(meta.date ?? fileDate ?? ''),
    tags: Array.isArray(meta.tags) ? meta.tags : [],
    draft: meta.draft === true,
    minutes: Math.max(1, Math.round(words / 230)),
    html: marked.parse(body)
  };
}

export function formatDate(date) {
  const d = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', {year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC'});
}

export function postMeta(post) {
  return [
    post.date && `<time datetime="${escapeHtml(post.date)}">${formatDate(post.date)}</time>`,
    `${post.minutes} min read`,
    post.draft && '<span class="draft">draft</span>'
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The <article> for a post page (also used by the admin preview). */
export function articleHtml(post) {
  const tags = post.tags.length
    ? `<div class="tags">${post.tags.map((t) => `<span>${escapeHtml(t)}</span>`).join('')}</div>`
    : '';
  return `      <article class="post">
        <header>
          <h1>${escapeHtml(post.title)}</h1>
          <div class="post-meta">${postMeta(post)}</div>
          ${tags}
        </header>
${post.html}
      </article>`;
}
