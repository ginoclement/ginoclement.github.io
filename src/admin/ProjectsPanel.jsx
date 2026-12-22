import {useEffect, useState} from 'react';
import {EXCLUDED_REPOS, GITHUB_USER} from '../config.js';
import LinksEditor from './LinksEditor.jsx';

// Top-level paths this site serves itself; a GitHub Pages repo with one of
// these names would shadow it.
const RESERVED_PATHS = new Set(['projects', 'blog', 'photography', 'homelab', 'admin', 'assets']);

/** Everything that feeds the site's /projects page. */
export default function ProjectsPanel({token, run}) {
  const [repos, setRepos] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch(`https://api.github.com/users/${GITHUB_USER}/repos?per_page=100&sort=updated`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
      .then((list) => setRepos(list.filter((r) => !r.fork && !EXCLUDED_REPOS.has(r.name))))
      .catch(() => setFailed(true));
  }, []);

  return (
    <div className="panel-stack">
      <p className="panel-intro">
        Curated links and your public GitHub repos make up the{' '}
        <a href="/projects/" target="_blank" rel="noreferrer">/projects</a> page.
      </p>

      <LinksEditor token={token} run={run} />

      <div className="links-panel">
        <div className="match-head">
          <span>
            <strong>GitHub repos</strong> — listed automatically (non-fork, public)
          </span>
          <a href={`https://github.com/${GITHUB_USER}?tab=repositories`} target="_blank" rel="noreferrer">
            manage on GitHub ↗
          </a>
        </div>
        {failed && <p className="drop-hint">Couldn't reach GitHub.</p>}
        {!failed && !repos && <p className="drop-hint">Loading repos…</p>}
        {repos && (
          <table className="repo-table">
            <thead>
              <tr>
                <th>Repo</th>
                <th>Language</th>
                <th>Pages path</th>
                <th>Last push</th>
              </tr>
            </thead>
            <tbody>
              {repos.map((repo) => (
                <tr key={repo.id}>
                  <td>
                    <a href={repo.html_url} target="_blank" rel="noreferrer">{repo.name}</a>
                    {repo.description && <span className="repo-desc">{repo.description}</span>}
                  </td>
                  <td>{repo.language ?? '—'}</td>
                  <td>
                    {repo.has_pages ? (
                      <>
                        <a href={`/${repo.name}/`} target="_blank" rel="noreferrer">/{repo.name}/</a>
                        {RESERVED_PATHS.has(repo.name.toLowerCase()) && (
                          <span className="meta-warning inline" title="Shadows a page this site serves">!</span>
                        )}
                      </>
                    ) : (
                      <span className="muted">not published</span>
                    )}
                  </td>
                  <td>{new Date(repo.pushed_at).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
