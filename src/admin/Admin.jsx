import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {API_BASE_URL, GOOGLE_CLIENT_ID} from '../config.js';
import {api} from './api.js';
import PhotosPanel from './PhotosPanel.jsx';
import ProjectsPanel from './ProjectsPanel.jsx';
import BlogPanel from './BlogPanel.jsx';
import MessagesPanel from './MessagesPanel.jsx';
import SitePanel from './SitePanel.jsx';

const TABS = [
  {key: 'photos', label: 'Photos'},
  {key: 'projects', label: 'Projects'},
  {key: 'blog', label: 'Blog'},
  {key: 'messages', label: 'Messages'},
  {key: 'site', label: 'Site'}
];

const TOKEN_KEY = 'admin-id-token';

function decodeJwtPayload(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(part));
  } catch {
    return null;
  }
}

function tokenIsFresh(token) {
  const payload = token && decodeJwtPayload(token);
  return Boolean(payload && payload.exp * 1000 > Date.now() + 60 * 1000);
}

// The active tab lives in the URL hash so it survives reloads and can be linked.
// What to tell Gino when the Worker rejects a sign-in.
const AUTH_MESSAGES = {
  expired: 'Your session expired — please sign in again.',
  'account-not-allowed': "That Google account isn't allowed to manage this site (ALLOWED_EMAILS on the Worker).",
  'wrong-client-id': "The Worker's GOOGLE_CLIENT_ID doesn't match this page's sign-in client.",
  'unknown-signing-key': "Google's signing keys couldn't be verified right now — try again in a minute."
};

function authMessage(reason) {
  return AUTH_MESSAGES[reason] ?? `Sign-in was rejected (${reason}). Please sign in again.`;
}

function tabFromHash() {
  const key = window.location.hash.slice(1);
  return TABS.some((t) => t.key === key) ? key : 'photos';
}

export default function Admin() {
  const [token, setToken] = useState(() => {
    const saved = sessionStorage.getItem(TOKEN_KEY);
    return tokenIsFresh(saved) ? saved : null;
  });
  const [tab, setTab] = useState(tabFromHash);
  const [photos, setPhotos] = useState(null);
  const [status, setStatus] = useState(null);
  const [error, setError] = useState(null);
  const signInRef = useRef(null);

  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const selectTab = (key) => {
    window.location.hash = key;
    setTab(key);
  };

  const signOut = useCallback(() => {
    sessionStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setPhotos(null);
  }, []);

  const run = useCallback(
    async (label, fn) => {
      setError(null);
      setStatus(label);
      try {
        // An action may return a string to leave as the final status message.
        const message = await fn();
        setStatus(typeof message === 'string' ? message : null);
      } catch (err) {
        setStatus(null);
        if (err instanceof api.AuthError) {
          signOut();
          setError(authMessage(err.reason));
        } else {
          setError(String(err.message ?? err));
        }
      }
    },
    [signOut]
  );

  // ---- Google Sign-In (OIDC) ----
  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || token) return;
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => {
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: ({credential}) => {
          sessionStorage.setItem(TOKEN_KEY, credential);
          setToken(credential);
        }
      });
      if (signInRef.current) {
        window.google.accounts.id.renderButton(signInRef.current, {
          theme: 'filled_black',
          size: 'large',
          text: 'signin_with'
        });
      }
    };
    document.head.appendChild(script);
    return () => script.remove();
  }, [token]);

  const refresh = useCallback(
    () =>
      run('Loading photos…', async () => {
        const {photos: list} = await api.listPhotos(token);
        setPhotos(list);
      }),
    [run, token]
  );

  useEffect(() => {
    if (token) refresh();
  }, [token, refresh]);

  // ---- render ----

  const profile = useMemo(() => (token ? decodeJwtPayload(token) : null), [token]);

  if (!API_BASE_URL || !GOOGLE_CLIENT_ID) {
    return (
      <div className="admin gate">
        <h1>Site Admin</h1>
        <p>This page needs two build-time settings before it can run:</p>
        <ul className="setup">
          <li><code>VITE_API_BASE_URL</code> — URL of the deployed Cloudflare Worker (see <code>worker/</code>)</li>
          <li><code>VITE_GOOGLE_CLIENT_ID</code> — Google OAuth client ID for sign-in</li>
        </ul>
        <p>See the README for full setup instructions.</p>
      </div>
    );
  }

  if (!token) {
    return (
      <div className="admin gate">
        <h1>Site Admin</h1>
        <p>Sign in with the Google account that owns this site.</p>
        {/* Light color-scheme so the browser doesn't paint an opaque white box
            behind Google's (light) button iframe on this dark page. */}
        <div ref={signInRef} className="signin-button" />
        {error && <p className="error">{error}</p>}
      </div>
    );
  }

  return (
    <div className="admin">
      <header className="admin-header">
        <div>
          <h1>Site Admin</h1>
          <p className="sub">
            <a href="/" target="_blank" rel="noreferrer">View site ↗</a>
          </p>
        </div>
        <div className="header-actions">
          <span className="who">{profile?.email}</span>
          <button onClick={signOut}>Sign out</button>
        </div>
      </header>

      <nav className="admin-tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            className={`admin-tab${tab === t.key ? ' active' : ''}`}
            onClick={() => selectTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {status && <p className="status">{status}</p>}
      {error && <p className="error">{error}</p>}

      {/* Panels stay mounted while hidden so filters, selections, and unsaved
          edits survive switching tabs. */}
      <section hidden={tab !== 'photos'}>
        <PhotosPanel
          token={token}
          run={run}
          setStatus={setStatus}
          photos={photos}
          setPhotos={setPhotos}
          refresh={refresh}
        />
      </section>
      <section hidden={tab !== 'projects'}>
        <ProjectsPanel token={token} run={run} />
      </section>
      <section hidden={tab !== 'blog'}>
        <BlogPanel token={token} run={run} />
      </section>
      <section hidden={tab !== 'messages'}>
        <MessagesPanel token={token} run={run} />
      </section>
      <section hidden={tab !== 'site'}>
        <SitePanel token={token} run={run} photos={photos} email={profile?.email} onOpenTab={selectTab} />
      </section>
    </div>
  );
}
