import './blog.css';

// Mermaid is large, so it only loads on pages that actually have a diagram.
const diagrams = document.querySelectorAll('pre.mermaid');
if (diagrams.length) {
  import('mermaid').then(({default: mermaid}) => {
    const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    mermaid.initialize({startOnLoad: false, theme: dark ? 'dark' : 'neutral'});
    mermaid.run({nodes: diagrams});
  });
}
