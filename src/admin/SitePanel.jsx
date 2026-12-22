import {API_BASE_URL} from '../config.js';
import {formatBytes} from './imageTools.js';
import PathsEditor from './PathsEditor.jsx';
import SettingsEditor from './SettingsEditor.jsx';

// Pages built into this site; they win over any configured path.
const PAGES = [
  {path: '/', label: 'Home', note: 'About, featured projects, photo teaser'},
  {path: '/photography/', label: 'Photography', note: 'photos, arranged by color'},
  {path: '/projects/', label: 'Projects', note: 'apps and repos (the Projects view)'},
  {path: '/blog/', label: 'Blog', note: 'Markdown posts from posts/ in the repo'},
  {path: '/homelab/', label: 'Self-hosted platform', note: 'featured project write-up'},
  {path: '/terrain/', label: 'Terrain', note: 'placeholder until its repo publishes to Pages'},
  {path: '/familytree/', label: 'Family Tree', note: 'placeholder until its repo publishes to Pages'},
  {path: '/admin.html', label: 'Admin', note: 'this page'}
];

const STATIC_PATHS = new Set(PAGES.map((p) => p.path.replace(/^\/+|\/+$/g, '')));

/** Site-wide overview: what's live, where, and the bundled data snapshot. */
export default function SitePanel({token, run, photos, email, onOpenTab}) {
  const live = photos?.filter((p) => !p.archived) ?? [];
  const stats = [
    {label: 'Photos', value: live.length},
    {label: 'Published', value: live.filter((p) => p.published).length},
    {label: 'Drafts', value: live.filter((p) => !p.published).length},
    {label: 'Archived', value: (photos?.length ?? 0) - live.length},
    {label: 'Missing colors', value: live.filter((p) => !p.color).length},
    {label: 'Stored', value: formatBytes(photos?.reduce((sum, p) => sum + (p.size ?? 0), 0)) ?? '0 KB'}
  ];

  const exportJson = () => {
    const data = photos
      .filter((p) => p.published && p.color)
      .map(({name, color}) => ({name, color}));
    const blob = new Blob([JSON.stringify({data}, null, 1)], {
      type: 'application/json'
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'images.json';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="panel-stack">
      <div className="links-panel">
        <div className="match-head">
          <strong>Overview</strong>
          <button onClick={() => onOpenTab('photos')}>Manage photos →</button>
        </div>
        <div className="stat-grid">
          {stats.map((s) => (
            <div key={s.label} className="stat">
              <span className="stat-value">{photos ? s.value : '…'}</span>
              <span className="stat-label">{s.label}</span>
            </div>
          ))}
        </div>
      </div>

      <SettingsEditor token={token} run={run} />

      <div className="links-panel">
        <div className="match-head">
          <span>
            <strong>URLs</strong> — built into the site
          </span>
        </div>
        <ul className="page-list">
          {PAGES.map((p) => (
            <li key={p.path}>
              <a href={p.path} target="_blank" rel="noreferrer">{p.path}</a>
              <span>{p.label}</span>
              <span className="muted">{p.note}</span>
            </li>
          ))}
        </ul>
        <p className="drop-hint">
          Any other repo with GitHub Pages enabled is served at /&lt;repo-name&gt;/ — see the
          Projects tab.
        </p>
      </div>

      <PathsEditor token={token} run={run} staticPaths={STATIC_PATHS} />

      <div className="links-panel">
        <div className="match-head">
          <span>
            <strong>Fallback snapshot</strong> — the gallery uses <code>src/images.json</code> when
            the API is unreachable
          </span>
          <button onClick={exportJson} disabled={!photos}>
            Export images.json
          </button>
        </div>
        <p className="drop-hint">Commit the downloaded file to refresh the bundled snapshot.</p>
      </div>

      <div className="links-panel">
        <div className="match-head">
          <strong>Configuration</strong>
        </div>
        <dl className="config-list">
          <dt>API</dt>
          <dd><code>{API_BASE_URL}</code></dd>
          <dt>Signed in as</dt>
          <dd>{email}</dd>
        </dl>
      </div>
    </div>
  );
}
