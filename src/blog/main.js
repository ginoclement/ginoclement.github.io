import './blog.css';
import {mermaidTheme} from './mermaidTheme.js';

const article = document.querySelector('article.post');
const accentHue = Number(getComputedStyle(article ?? document.body).getPropertyValue('--h')) || 218;

// The page's glow and header dot follow the post's accent.
document.body.style.setProperty('--h', accentHue);

// Reading progress across the article.
if (article) {
  const bar = document.createElement('div');
  bar.className = 'progress';
  bar.setAttribute('aria-hidden', 'true');
  bar.style.setProperty('--h', accentHue);
  document.body.prepend(bar);
  const update = () => {
    const rect = article.getBoundingClientRect();
    const total = rect.height - window.innerHeight;
    const done = total > 0 ? Math.min(1, Math.max(0, -rect.top / total)) : 1;
    bar.style.transform = `scaleX(${done})`;
  };
  update();
  window.addEventListener('scroll', update, {passive: true});
  window.addEventListener('resize', update);
}

// Copy buttons on code blocks.
for (const pre of document.querySelectorAll('.post pre:not(.mermaid)')) {
  const code = pre.querySelector('code');
  if (!code || !navigator.clipboard) continue;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'copy-code';
  button.textContent = 'copy';
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code.textContent);
      button.textContent = 'copied';
    } catch {
      button.textContent = 'failed';
    }
    setTimeout(() => (button.textContent = 'copy'), 1500);
  });
  pre.append(button);
}

// Mermaid is large, so it only loads on pages that actually have a diagram.
const diagrams = document.querySelectorAll('pre.mermaid');
if (diagrams.length) {
  import('mermaid').then(({default: mermaid}) => {
    mermaid.initialize({
      startOnLoad: false,
      theme: 'base',
      themeVariables: mermaidTheme(accentHue)
    });
    mermaid.run({nodes: diagrams});
  });
}
