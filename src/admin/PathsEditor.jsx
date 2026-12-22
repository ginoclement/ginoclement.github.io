import {useEffect, useState} from 'react';
import {API_BASE_URL} from '../config.js';
import {api} from './api.js';

const EMPTY = {path: '', type: 'redirect', target: 'https://', title: '', description: ''};

// Mirrors the Worker's validation so problems show before saving.
const PATH_RE = /^[a-z0-9][a-z0-9._-]*(\/[a-z0-9][a-z0-9._-]*)*$/;
const RESERVED = new Set(['projects', 'blog', 'photography', 'homelab', 'admin', 'admin.html', 'assets', 'api', 'images', '404.html']);

function cleanPath(input) {
  return input.trim().toLowerCase().replace(/^\/+|\/+$/g, '');
}

function problemWith(row, staticPaths, all) {
  const path = cleanPath(row.path);
  if (!path) return 'needs a path';
  if (!PATH_RE.test(path)) return 'use letters, numbers, - _ . and /';
  if (RESERVED.has(path.split('/')[0])) return 'reserved by the site';
  if (all.filter((r) => cleanPath(r.path) === path).length > 1) return 'duplicate';
  if (staticPaths.has(path)) return 'a static page already lives here and will win';
  if (row.type === 'redirect' && !/^https?:\/\/.+/.test(row.target)) return 'needs a target URL';
  if (row.target && row.target !== 'https://' && !/^https?:\/\//.test(row.target)) {
    return 'target must start with http(s)://';
  }
  return null;
}

/** Short URLs on this site, resolved by 404.html: redirects and placeholders. */
export default function PathsEditor({token, run, staticPaths}) {
  const [paths, setPaths] = useState(null);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    fetch(`${API_BASE_URL}/api/paths`)
      .then((r) => (r.ok ? r.json() : {paths: []}))
      .then(({paths: saved}) => setPaths(saved ?? []))
      .catch(() => setPaths([]));
  }, []);

  if (paths === null) return <p className="status">Loading paths…</p>;

  const edit = (i, field, value) => {
    setPaths((p) => p.map((row, j) => (j === i ? {...row, [field]: value} : row)));
    setDirty(true);
  };

  const remove = (i) => {
    setPaths((p) => p.filter((_, j) => j !== i));
    setDirty(true);
  };

  const problems = paths.map((row) => problemWith(row, staticPaths, paths));
  // Shadowed static paths still save; they just won't take effect.
  const blocking = problems.some((p) => p && !p.startsWith('a static page'));

  const save = () =>
    run('Saving paths…', async () => {
      const cleaned = paths.map((row) => ({
        ...row,
        path: cleanPath(row.path),
        target: row.target === 'https://' ? '' : row.target.trim()
      }));
      const {paths: saved} = await api.savePaths(token, cleaned);
      setPaths(saved);
      setDirty(false);
      return `Saved ${saved.length} path(s) — live within a minute.`;
    });

  return (
    <div className="links-panel">
      <div className="match-head">
        <span>
          <strong>Paths</strong> — short URLs on this site that redirect elsewhere or show a
          placeholder
        </span>
        <span className="links-actions">
          <button onClick={() => { setPaths((p) => [...p, {...EMPTY}]); setDirty(true); }}>
            + Add
          </button>
          <button className="primary" onClick={save} disabled={!dirty || blocking}>
            Save
          </button>
        </span>
      </div>
      {paths.map((row, i) => (
        <div key={i} className="path-row">
          <div className="link-row">
            <span className="path-input">
              <span className="muted">/</span>
              <input
                placeholder="path"
                value={row.path}
                onChange={(e) => edit(i, 'path', e.target.value)}
              />
            </span>
            <select value={row.type} onChange={(e) => edit(i, 'type', e.target.value)}>
              <option value="redirect">redirect</option>
              <option value="placeholder">placeholder</option>
            </select>
            <input
              className="link-url"
              placeholder={row.type === 'redirect' ? 'https://… (required)' : 'link (optional)'}
              value={row.target}
              onChange={(e) => edit(i, 'target', e.target.value)}
            />
            <span className="link-buttons">
              {cleanPath(row.path) && !dirty && (
                <a className="button-link small" href={`/${cleanPath(row.path)}`} target="_blank" rel="noreferrer">
                  test ↗
                </a>
              )}
              <button className="danger" onClick={() => remove(i)} title="Remove">✕</button>
            </span>
          </div>
          {row.type === 'placeholder' && (
            <div className="link-row">
              <input
                className="link-title"
                placeholder="title"
                value={row.title}
                onChange={(e) => edit(i, 'title', e.target.value)}
              />
              <input
                className="link-desc"
                placeholder="description (default: Landing here soon.)"
                value={row.description}
                onChange={(e) => edit(i, 'description', e.target.value)}
              />
            </div>
          )}
          {problems[i] && <p className="path-problem">⚠ {problems[i]}</p>}
        </div>
      ))}
      {paths.length === 0 && (
        <p className="drop-hint">No paths yet — e.g. /beer → https://beer.ginoclement.com.</p>
      )}
      <p className="drop-hint">
        A real page at the same path (a static page here, or a repo published to GitHub Pages)
        takes precedence over a configured path.
      </p>
    </div>
  );
}
