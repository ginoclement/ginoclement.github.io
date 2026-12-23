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
  const order = ['title', 'description', 'date', 'tags', 'series', 'seriesDescription', 'draft'];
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
  const parsed = parseFrontMatter(source);
  const meta = parsed.meta;
  // HTML comments are notes for the writer (e.g. the admin's template):
  // never published, not counted toward reading time.
  const body = parsed.body.replace(/<!--[\s\S]*?-->\n?/g, '');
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
    // A series is a story told over several posts, ordered by date.
    series: meta.series ? String(meta.series) : '',
    seriesSlug: meta.series ? slugify(String(meta.series)) : '',
    seriesDescription: meta.seriesDescription ? String(meta.seriesDescription) : '',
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

// Accent hues drawn from the photography palette (rust, amber, moss, teal,
// blue, violet); each post gets one, picked by its slug.
const ACCENT_HUES = [14, 36, 95, 172, 218, 266];

export function accentHue(key) {
  let hash = 0;
  for (const ch of String(key)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return ACCENT_HUES[hash % ACCENT_HUES.length];
}

/** Five swatches around the post's accent, like a photo's palette. */
function paletteStrip(hue) {
  const swatches = [
    [hue, 62, 34],
    [hue, 70, 52],
    [(hue + 28) % 360, 64, 62],
    [(hue + 330) % 360, 45, 44],
    [hue, 30, 78]
  ];
  return `<div class="palette-strip" aria-hidden="true">${swatches
    .map(([h, sat, l]) => `<i style="background:hsl(${h} ${sat}% ${l}%)"></i>`)
    .join('')}</div>`;
}

export function tagHref(tag) {
  return `/blog/tags/${slugify(tag)}/`;
}

export function seriesHref(post) {
  return `/blog/series/${post.seriesSlug}/`;
}

export function tagsHtml(tags) {
  return tags.length
    ? `<div class="tags">${tags.map((t) => `<a href="${tagHref(t)}">${escapeHtml(t)}</a>`).join('')}</div>`
    : '';
}

/** Oldest first: the order a series is meant to be read in. */
export function seriesOrder(parts) {
  return [...parts].sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}

/**
 * "Part N of M" box for a post in a series: every part in reading order,
 * plus previous/next links. `parts` holds the series' posts (any order).
 */
export function seriesNavHtml(post, parts, {compact = false} = {}) {
  if (!post.series) return '';
  const ordered = seriesOrder(parts);
  const i = ordered.findIndex((p) => p.slug === post.slug);
  if (i === -1) return '';
  const prev = ordered[i - 1];
  const next = ordered[i + 1];
  const items = ordered
    .map((p, j) =>
      j === i
        ? `<li aria-current="page"><strong>${escapeHtml(p.title)}</strong></li>`
        : `<li><a href="/blog/${p.slug}/">${escapeHtml(p.title)}</a></li>`
    )
    .join('');
  // The compact form (end of the post) keeps only the label and prev/next.
  return `<nav class="series-box${compact ? ' series-box-end' : ''}" aria-label="Series">
          <p class="series-label">Part ${i + 1} of ${ordered.length} in <a href="${seriesHref(post)}">${escapeHtml(post.series)}</a></p>
          ${compact ? '' : `<ol>${items}</ol>`}
          <div class="series-pn">
            ${prev ? `<a href="/blog/${prev.slug}/">← ${escapeHtml(prev.title)}</a>` : '<span></span>'}
            ${next ? `<a href="/blog/${next.slug}/">${escapeHtml(next.title)} →</a>` : ''}
          </div>
        </nav>`;
}

/** The <article> for a post page (also used by the admin preview). */
export function articleHtml(post, {seriesParts = []} = {}) {
  const seriesNav = seriesNavHtml(post, seriesParts);
  const seriesEnd = seriesNavHtml(post, seriesParts, {compact: true});
  const hue = accentHue(post.slug);
  return `      <article class="post" style="--h: ${hue}">
        <header>
          ${paletteStrip(hue)}
          <h1>${escapeHtml(post.title)}</h1>
          <div class="post-meta">${postMeta(post)}</div>
          ${tagsHtml(post.tags)}
        </header>
        ${seriesNav}
${post.html}
        ${seriesEnd}
      </article>`;
}
