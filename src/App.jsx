import {Component, useEffect, useMemo, useState} from 'react';
import bundledImages from './images.json';
import {API_BASE_URL, imageUrl} from './config.js';
import {hueSortKey} from './lib/color.js';
import ImageBox from './ImageBox.jsx';
import ColorSpace from './views/ColorSpace.jsx';
import Wall from './views/Wall.jsx';
import Threads from './views/Threads.jsx';
import Timeline from './views/Timeline.jsx';
import Folders from './views/Folders.jsx';
import Stats from './views/Stats.jsx';
import Mosaic from './views/Mosaic.jsx';
import ProjectsPortfolio from './views/ProjectsPortfolio.jsx';
import Home from './Home.jsx';
import {track} from './lib/analytics.js';
import './App.css';

// Each page is its own built HTML file (index.html, photography/index.html,
// projects/index.html) that mounts this app; the path picks the page.
function pageFromPath() {
  const path = window.location.pathname;
  if (/^\/photography\/?$/.test(path)) return 'photography';
  if (/^\/projects\/?$/.test(path)) return 'projects';
  return 'home';
}

const PAGE = pageFromPath();

// Injected by plugins/blog.js: published (non-draft) post count.
const SHOW_BLOG = __BLOG_POST_COUNT__ > 0;

function hasWebGL() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Falls back to the plain grid if the 3D view throws while rendering. */
class WebGLBoundary extends Component {
  state = {failed: false};
  static getDerivedStateFromError() {
    return {failed: true};
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

// Photo views, shown as tabs on the Photography page.
const VIEWS = [
  {key: 'wall', label: 'Photos'},
  {key: 'colors', label: 'Colors'},
  {key: 'threads', label: 'Threads'},
  {key: 'timeline', label: 'Timeline'},
  {key: 'folders', label: 'Collections'},
  {key: 'stats', label: 'Stats'},
  {key: 'mosaic', label: 'Mosaic'}
];

const HINTS = {
  colors: 'photography in color space — drag to orbit, click a dot to view',
  wall: 'every photo, arranged by color',
  threads: 'the gallery as one woven ribbon of color',
  timeline: 'a color diary in capture order',
  folders: 'collections and their color signatures',
  stats: 'shooting habits, from EXIF',
  mosaic: 'photos made of photos'
};

export default function App() {
  // With an API configured, the published gallery is the source of truth
  // (null = still loading); the bundled snapshot is only a fallback for when
  // the API can't be reached, or for API-less builds.
  const [images, setImages] = useState(API_BASE_URL ? null : bundledImages.data);
  // Land on real photos; the color-space view is one tab away.
  const [view, setView] = useState('wall');
  const [webgl, setWebgl] = useState(hasWebGL);
  const [selected, setSelected] = useState(null);
  const [simTarget, setSimTarget] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [settings, setSettings] = useState(null);

  useEffect(() => {
    if (!API_BASE_URL || PAGE === 'projects') return;
    fetch(`${API_BASE_URL}/api/gallery`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
      .then((json) => setImages(json.data ?? []))
      .catch(() => setImages(bundledImages.data));
    fetch(`${API_BASE_URL}/api/settings`)
      .then((r) => (r.ok ? r.json() : {views: {}}))
      .then((json) => setSettings(json.views ?? {}))
      .catch(() => setSettings({}));
  }, []);

  // Views hidden in the admin's site settings drop out of the nav.
  const visibleViews = useMemo(
    () => VIEWS.filter((v) => settings?.[v.key] !== false),
    [settings]
  );
  const showProjects = settings?.projects !== false;

  useEffect(() => {
    if (visibleViews.length && !visibleViews.some((v) => v.key === view)) {
      setView(visibleViews[0].key);
    }
  }, [visibleViews, view]);

  const list = images ?? [];

  // Slideshow: walk the gallery in hue order so colors drift smoothly.
  const playOrder = useMemo(
    () => [...list].sort((a, b) => hueSortKey(a.color) - hueSortKey(b.color)),
    [list]
  );

  useEffect(() => {
    if (!playing || !playOrder.length) return;
    const advance = () => {
      setSelected((current) => {
        const idx = current ? playOrder.findIndex((p) => p.name === current.name) : -1;
        const next = playOrder[(idx + 1) % playOrder.length];
        // Warm the cache for the photo after next.
        const after = playOrder[(idx + 2) % playOrder.length];
        if (after) new Image().src = imageUrl(after.name, {v: after.v});
        return next;
      });
    };
    const id = setInterval(advance, 4000);
    return () => clearInterval(id);
  }, [playing, playOrder]);

  const closeLightbox = () => {
    setSelected(null);
    setPlaying(false);
  };

  const gridFallback = (
    <main className="view-scroll">
      <Wall
        images={list}
        onSelect={setSelected}
        caption="Every photo, arranged by color. (The 3D color-space view needs WebGL, which isn't available here.)"
      />
    </main>
  );

  return (
    <div className={`page-${PAGE}`}>
      <header className="site-header">
        <div className="brand">
          {/* The homepage's About heading already carries the name. */}
          {PAGE !== 'home' && (
            <a className="brand-name" href="/">Gino Clement</a>
          )}
          {PAGE === 'photography' && <p>{HINTS[view]}</p>}
        </div>
        <nav aria-label="Site">
          <div className="site-nav">
            <a className={`nav-btn${PAGE === 'photography' ? ' active' : ''}`} href="/photography/">
              Photography
            </a>
            {showProjects && (
              <a className={`nav-btn${PAGE === 'projects' ? ' active' : ''}`} href="/projects/">
                Projects
              </a>
            )}
            {SHOW_BLOG && (
              <a className="nav-btn" href="/blog/">
                Blog
              </a>
            )}
            <a
              className="nav-btn"
              href="https://github.com/ginoclement"
              target="_blank"
              rel="noreferrer"
            >
              GitHub
            </a>
          </div>
          {PAGE === 'photography' && (
            <div className="view-nav" aria-label="Photo views">
              {visibleViews.map((v) => (
                <button
                  key={v.key}
                  className={`nav-btn sub${view === v.key ? ' active' : ''}`}
                  onClick={() => {
                    setView(v.key);
                    track('photo_view', {view: v.key});
                  }}
                >
                  {v.label}
                </button>
              ))}
            </div>
          )}
        </nav>
      </header>
      {PAGE === 'home' && <Home images={images} showBlog={SHOW_BLOG} />}
      {PAGE === 'projects' && (
        <main className="view-scroll">
          <ProjectsPortfolio />
        </main>
      )}
      {PAGE === 'photography' && images === null && (
        <p className="status-msg">Loading photos…</p>
      )}
      {PAGE === 'photography' && images?.length === 0 && (
        <p className="status-msg">No photos published yet — check back soon.</p>
      )}
      <ImageBox
        image={selected}
        onClose={closeLightbox}
        playing={playing}
        onTogglePlay={() => setPlaying((p) => !p)}
        onFindSimilar={
          PAGE === 'photography' && view === 'colors' && webgl
            ? (img) => {
                setSimTarget(img);
                setSelected(null);
                setPlaying(false);
              }
            : undefined
        }
      />
      {PAGE === 'photography' && view === 'colors' && (webgl ? (
        <WebGLBoundary fallback={gridFallback}>
          <ColorSpace
            images={list}
            onSelect={setSelected}
            simTarget={simTarget}
            onClearSim={() => setSimTarget(null)}
            onWebGLError={() => setWebgl(false)}
          />
        </WebGLBoundary>
      ) : (
        gridFallback
      ))}
      {PAGE === 'photography' && view !== 'colors' && (
        <main className="view-scroll">
          {view === 'wall' && <Wall images={list} onSelect={setSelected} />}
          {view === 'threads' && <Threads images={list} onSelect={setSelected} />}
          {view === 'timeline' && <Timeline images={list} onSelect={setSelected} />}
          {view === 'folders' && <Folders images={list} onSelect={setSelected} />}
          {view === 'stats' && <Stats images={list} onSelect={setSelected} />}
          {view === 'mosaic' && <Mosaic images={list} />}
        </main>
      )}
    </div>
  );
}
