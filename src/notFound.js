// GitHub Pages serves 404.html for any path without a file. Before showing
// "not found", look the path up in the short URLs configured in the admin's
// Site tab: redirects forward on, placeholders render a coming-soon page.
import {API_BASE_URL} from './config.js';
import './notFound.css';

const root = document.getElementById('root');
const path = decodeURIComponent(window.location.pathname)
  .toLowerCase()
  .replace(/^\/+|\/+$/g, '')
  .replace(/\/index\.html$/, '');

function render({title, description, target}) {
  document.title = `${title} — Gino Clement`;
  root.innerHTML = '';
  const h1 = document.createElement('h1');
  h1.textContent = title;
  root.append(h1);
  if (description) {
    const p = document.createElement('p');
    p.textContent = description;
    root.append(p);
  }
  const actions = document.createElement('div');
  actions.className = 'actions';
  if (target) {
    const visit = document.createElement('a');
    visit.href = target;
    visit.textContent = 'Visit →';
    actions.append(visit);
  }
  const home = document.createElement('a');
  home.href = '/';
  home.textContent = '← Home';
  actions.append(home);
  root.append(actions);
}

function notFound() {
  render({title: 'Not found', description: `Nothing lives at /${path} (yet).`});
}

async function resolve() {
  if (!API_BASE_URL || !path) return notFound();
  try {
    const res = await fetch(`${API_BASE_URL}/api/paths`);
    const {paths = []} = res.ok ? await res.json() : {};
    const match = paths.find((p) => p.path === path);
    if (!match) return notFound();
    if (match.type === 'redirect') {
      window.location.replace(match.target);
      return;
    }
    render({
      title: match.title || path,
      description: match.description || 'Landing here soon.',
      target: match.target
    });
  } catch {
    notFound();
  }
}

resolve();
