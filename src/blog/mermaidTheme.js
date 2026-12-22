// Shared by the blog pages (main.js) and the admin's post preview.
/** Dark diagram colors keyed to the post's accent hue. */
export function mermaidTheme(h) {
  return {
    darkMode: true,
    background: 'transparent',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    primaryColor: `hsl(${h}, 35%, 20%)`,
    primaryBorderColor: `hsl(${h}, 60%, 55%)`,
    primaryTextColor: '#e7e9f0',
    secondaryColor: '#141821',
    tertiaryColor: '#141821',
    lineColor: `hsl(${h}, 40%, 62%)`,
    textColor: '#cfd3de',
    edgeLabelBackground: '#0c0e13',
    actorBkg: `hsl(${h}, 35%, 20%)`,
    actorBorder: `hsl(${h}, 60%, 55%)`,
    actorTextColor: '#e7e9f0',
    actorLineColor: '#3a4152',
    signalColor: '#cfd3de',
    signalTextColor: '#cfd3de',
    noteBkgColor: '#1d2230',
    noteTextColor: '#e7e9f0',
    noteBorderColor: '#3a4152',
    sequenceNumberColor: '#0c0e13'
  };
}
