import {useEffect, useMemo, useRef, useState} from 'react';
import blogCss from '../blog/blog.css?raw';
import {
  accentHue,
  articleHtml,
  parseFrontMatter,
  postFromSource,
  serializePost,
  slugify
} from '../blog/markdown.js';
import {mermaidTheme} from '../blog/mermaidTheme.js';
import {api} from './api.js';

// Loaded by "+ New". Guidance lives in HTML comments, which are stripped
// from the published post; TODO(Gino) placeholders trip the publish check.
// Keep in step with docs/blog-post-format.md.
const TEMPLATE_BODY = `<!--
  Format and rules: docs/blog-post-format.md in the site repo.
  - First person, specific, honest about gaps and trade-offs. No overclaiming.
  - Never include hostnames, IPs, network layout, which apps accept passwords,
    employer/client names, contact details or secrets.
  - No counts that will change ("dozens", not a number).
  - Headings start at ##. The first paragraph is plain prose (it gets a drop cap).
  - Diagrams: a mermaid code block; quote labels with (), : or /.
  These comments never appear on the site.
-->

TODO(Gino): Opening paragraph: what this is about and why it matters to you.

## TODO(Gino): First section

TODO(Gino): The substance: what you built or did, and why.

## Trade-offs

TODO(Gino): What you gave up, what's still rough, what you'd do differently.

<!-- A diagram, if one helps:

\`\`\`mermaid
flowchart LR
  A[Browser] --> B["Identity provider (passkeys)"]
\`\`\`
-->
`;

// Checked before publishing; each hit asks for confirmation.
const PUBLISH_CHECKS = [
  [/TODO\(Gino\)/, 'still has TODO(Gino) placeholders'],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/, 'contains something that looks like an IP address'],
  [/\b[\w-]+\.(?:lan|local|internal|localdomain|home\.arpa)\b/i, 'contains something that looks like an internal hostname'],
  [/\b(?:api[_-]?key|secret|password|passwd|token)\s*[:=]\s*\S+/i, 'contains something that looks like a credential']
];

function publishIssues(form) {
  const text = `${form.title}\n${form.description}\n${form.body.replace(/<!--[\s\S]*?-->/g, '')}`;
  return PUBLISH_CHECKS.filter(([re]) => re.test(text)).map(([, message]) => message);
}

function today() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Splits a stored post into editable fields. */
function toForm(post) {
  const {meta, body} = parseFrontMatter(post.content);
  const {title = '', description = '', tags = [], draft = false, date, series = '', seriesDescription = '', ...extra} = meta;
  const fileDate = /posts\/(\d{4}-\d{2}-\d{2})-/.exec(post.path)?.[1];
  return {
    path: post.path,
    sha: post.sha,
    title,
    description,
    date: String(date ?? fileDate ?? today()),
    tags: Array.isArray(tags) ? tags.join(', ') : String(tags),
    series: String(series),
    seriesDescription: String(seriesDescription),
    draft: draft === true,
    body: body.replace(/^\s*\n/, ''),
    extra
  };
}

function newForm() {
  return {
    path: null,
    sha: null,
    title: '',
    description: '',
    date: today(),
    tags: '',
    series: '',
    seriesDescription: '',
    draft: true,
    body: TEMPLATE_BODY,
    extra: {}
  };
}

function pathFor(form) {
  return `posts/${form.date}-${slugify(form.title) || 'untitled'}.md`;
}

function toContent(form) {
  const fileDate = /posts\/(\d{4}-\d{2}-\d{2})-/.exec(form.path ?? pathFor(form))?.[1];
  return serializePost(
    {
      ...form.extra,
      title: form.title.trim(),
      description: form.description.trim(),
      // The file name carries the date; only store it when they differ.
      date: form.date !== fileDate ? form.date : undefined,
      tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean),
      series: form.series.trim(),
      seriesDescription: form.series.trim() ? form.seriesDescription.trim() : '',
      draft: form.draft
    },
    form.body
  );
}

function decodeEntities(html) {
  const el = document.createElement('textarea');
  el.innerHTML = html;
  return el.value;
}

let mermaidPromise;
let renderSeq = 0;

/** Renders mermaid blocks to inline SVG so the sandboxed preview needs no scripts. */
async function renderDiagrams(html, hue) {
  const blocks = [...html.matchAll(/<pre class="mermaid">([\s\S]*?)<\/pre>/g)];
  if (!blocks.length) return html;
  mermaidPromise ??= import('mermaid').then(({default: mermaid}) => mermaid);
  const mermaid = await mermaidPromise;
  mermaid.initialize({startOnLoad: false, theme: 'base', themeVariables: mermaidTheme(hue)});
  let out = html;
  for (const [whole, source] of blocks) {
    let svg;
    try {
      ({svg} = await mermaid.render(`preview-diagram-${++renderSeq}`, decodeEntities(source)));
    } catch (err) {
      svg = `<pre class="diagram-error">Diagram error: ${String(err.message ?? err).replace(/</g, '&lt;')}</pre>`;
    }
    out = out.replace(whole, `<div class="mermaid-preview">${svg}</div>`);
  }
  return out;
}

function previewDocument(article) {
  return `<!doctype html><html><head><meta charset="utf-8">
<base href="${window.location.origin}/" target="_blank">
<style>${blogCss}
.mermaid-preview { text-align: center; margin: 20px 0; }
.mermaid-preview svg { max-width: 100%; height: auto; }
.diagram-error { color: #ff8a80; white-space: pre-wrap; }</style>
</head><body><main class="blog-main">${article}</main></body></html>`;
}

/** Write, preview, publish and delete blog posts (committed to the site repo). */
export default function BlogPanel({token, run}) {
  const [posts, setPosts] = useState(null);
  const [form, setForm] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [mode, setMode] = useState('split');
  const [preview, setPreview] = useState('');
  const [loadError, setLoadError] = useState(null);
  const timer = useRef(null);

  const load = () =>
    api
      .listPosts(token)
      .then(({posts: list}) => {
        setPosts(list ?? []);
        setLoadError(null);
      })
      .catch((err) => {
        setPosts([]);
        setLoadError(String(err.message ?? err));
      });

  useEffect(() => {
    load();
  }, [token]);

  const summaries = useMemo(
    () =>
      (posts ?? [])
        .map((p) => ({...postFromSource(p.path, p.content), path: p.path}))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [posts]
  );

  // Debounced preview render.
  useEffect(() => {
    if (!form) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const path = form.path ?? pathFor(form);
      const post = postFromSource(path, toContent(form));
      // Other parts of the same series, with this post's unsaved edits in place.
      const seriesParts = post.seriesSlug
        ? [...summaries.filter((p) => p.seriesSlug === post.seriesSlug && p.path !== path), post]
        : [];
      const html = await renderDiagrams(articleHtml(post, {seriesParts}), accentHue(post.slug));
      setPreview(previewDocument(html));
    }, 250);
    return () => clearTimeout(timer.current);
  }, [form, summaries]);

  const seriesNames = [...new Set(summaries.map((p) => p.series).filter(Boolean))];

  const confirmDiscard = () => !dirty || window.confirm('Discard unsaved changes to this post?');

  const open = (path) => {
    if (!confirmDiscard()) return;
    setForm(toForm(posts.find((p) => p.path === path)));
    setDirty(false);
  };

  const startNew = () => {
    if (!confirmDiscard()) return;
    setForm(newForm());
    setDirty(true);
  };

  const edit = (field, value) => {
    setForm((f) => ({...f, [field]: value}));
    setDirty(true);
  };

  const save = (overrides = {}, verb) => {
    const next = {...form, ...overrides};
    if (!next.title.trim()) {
      window.alert('Give the post a title first.');
      return;
    }
    if (!next.draft) {
      const issues = publishIssues(next);
      if (issues.length && !window.confirm(`Before publishing: this post ${issues.join('; ')}.\n\nPublish anyway?`)) {
        return;
      }
    }
    const isNew = !next.path;
    const path = next.path ?? pathFor(next);
    if (isNew && posts.some((p) => p.path === path)) {
      window.alert(`A post already exists at ${path}. Change the title or date.`);
      return;
    }
    const content = toContent({...next, path});
    const action = verb ?? (isNew ? 'Add' : 'Update');
    run(`${action === 'Add' ? 'Creating' : 'Saving'} post…`, async () => {
      const saved = await api.savePost(token, {
        path,
        content,
        sha: next.sha ?? undefined,
        message: `${action} post: ${next.title.trim()}`
      });
      setPosts((list) => [
        ...list.filter((p) => p.path !== path),
        {path, sha: saved.sha, content}
      ]);
      setForm({...next, path, sha: saved.sha});
      setDirty(false);
      return next.draft
        ? `Saved ${path} as a draft (commit ${saved.commit.slice(0, 7)}).`
        : `Committed ${path} (${saved.commit.slice(0, 7)}) — live in a minute or two once the deploy finishes.`;
    });
  };

  const remove = () => {
    if (!form.path) {
      setForm(null);
      setDirty(false);
      return;
    }
    if (!window.confirm(`Delete "${form.title}" (${form.path}) from the repo? Git history keeps a copy.`)) return;
    run('Deleting post…', async () => {
      await api.deletePost(token, {path: form.path, sha: form.sha, message: `Delete post: ${form.title}`});
      setPosts((list) => list.filter((p) => p.path !== form.path));
      setForm(null);
      setDirty(false);
      return `Deleted ${form.path}.`;
    });
  };

  if (posts === null) return <p className="status">Loading posts…</p>;

  const slug = form ? (form.path ?? pathFor(form)).replace(/^posts\/\d{4}-\d{2}-\d{2}-|\.md$/g, '') : '';
  const published = summaries.filter((p) => !p.draft).length;

  return (
    <div className="blog-panel">
      <aside className="post-sidebar">
        <div className="match-head">
          <strong>Posts</strong>
          <button className="primary" onClick={startNew}>+ New</button>
        </div>
        <p className="drop-hint">
          {published} published · the site's Blog link shows once at least one post is published.
        </p>
        {loadError && (
          <p className="error">
            {loadError}
            {/GITHUB_TOKEN/.test(loadError) && ' — see the README for the one-time token setup.'}
          </p>
        )}
        <ul className="post-items">
          {summaries.map((p) => (
            <li key={p.path}>
              <button
                className={`post-item${form?.path === p.path ? ' active' : ''}`}
                onClick={() => open(p.path)}
              >
                <span className="post-item-title">{p.title}</span>
                <span className="post-item-meta">
                  {p.date}
                  {p.series && <> · {p.series}</>} · <span className={p.draft ? 'state-draft' : 'state-live'}>{p.draft ? 'draft' : 'published'}</span>
                </span>
              </button>
            </li>
          ))}
          {!summaries.length && !loadError && <li className="drop-hint">No posts yet.</li>}
        </ul>
      </aside>

      <section className="post-editor">
        {!form ? (
          <p className="drop-hint">Pick a post to edit, or start a new one.</p>
        ) : (
          <>
            <div className="editor-head">
              <div className="editor-fields">
                <input
                  className="post-title-input"
                  placeholder="Title"
                  value={form.title}
                  onChange={(e) => edit('title', e.target.value)}
                />
                <input
                  placeholder="One-line description (index and link previews)"
                  value={form.description}
                  onChange={(e) => edit('description', e.target.value)}
                />
                <div className="editor-row">
                  <label>
                    date
                    <input
                      type="date"
                      value={form.date}
                      onChange={(e) => edit('date', e.target.value)}
                    />
                  </label>
                  <label className="grow">
                    tags
                    <input
                      placeholder="identity, passkeys"
                      value={form.tags}
                      onChange={(e) => edit('tags', e.target.value)}
                    />
                  </label>
                </div>
                <div className="editor-row">
                  <label className="grow">
                    series
                    <input
                      list="series-names"
                      placeholder="optional, e.g. Merlot 2026"
                      value={form.series}
                      onChange={(e) => edit('series', e.target.value)}
                    />
                  </label>
                  <datalist id="series-names">
                    {seriesNames.map((n) => (
                      <option key={n} value={n} />
                    ))}
                  </datalist>
                </div>
                {form.series.trim() && (
                  <input
                    placeholder="Series intro for its page (optional; set it on any part)"
                    value={form.seriesDescription}
                    onChange={(e) => edit('seriesDescription', e.target.value)}
                  />
                )}
                <p className="drop-hint">
                  {form.path ? form.path : `New file: ${pathFor(form)}`}
                  {' · '}
                  <a
                    href="https://github.com/ginoclement/ginoclement.github.io/blob/master/docs/blog-post-format.md"
                    target="_blank"
                    rel="noreferrer"
                  >
                    format guide ↗
                  </a>
                  {form.path && !form.draft && (
                    <>
                      {' · '}
                      <a href={`/blog/${slug}/`} target="_blank" rel="noreferrer">view live ↗</a>
                    </>
                  )}
                </p>
              </div>
              <div className="editor-actions">
                <span className={`status-chip ${form.draft ? 'state-draft' : 'state-live'}`}>
                  {form.draft ? 'Draft' : 'Published'}
                  {dirty && ' · unsaved'}
                </span>
                <button onClick={() => save()} disabled={!dirty}>
                  Save{form.draft ? ' draft' : ''}
                </button>
                {form.draft ? (
                  <button className="primary" onClick={() => save({draft: false}, 'Publish')}>
                    Publish
                  </button>
                ) : (
                  <button onClick={() => save({draft: true}, 'Unpublish')}>Unpublish</button>
                )}
                <button className="danger" onClick={remove}>
                  {form.path ? 'Delete' : 'Discard'}
                </button>
              </div>
            </div>

            <div className="mode-toggle">
              {['write', 'split', 'preview'].map((m) => (
                <button
                  key={m}
                  className={`chip${mode === m ? ' active' : ''}`}
                  onClick={() => setMode(m)}
                >
                  {m}
                </button>
              ))}
            </div>

            <div className={`editor-panes mode-${mode}`}>
              {mode !== 'preview' && (
                <textarea
                  className="post-body"
                  spellCheck
                  value={form.body}
                  onChange={(e) => edit('body', e.target.value)}
                />
              )}
              {mode !== 'write' && (
                <iframe
                  className="post-preview"
                  title="Post preview"
                  sandbox="allow-popups allow-popups-to-escape-sandbox"
                  srcDoc={preview}
                />
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
