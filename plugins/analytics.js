/**
 * Adds Google Analytics (GA4) to every page Vite builds, except the admin.
 *
 * Off unless VITE_GA_MEASUREMENT_ID is set (a "G-..." ID; in CI it comes
 * from the GA_MEASUREMENT_ID repository variable). Visitors who send Global
 * Privacy Control or Do Not Track aren't tracked; the gtag library isn't
 * even loaded for them.
 */
const EXCLUDED = [/(^|\/)admin\.html$/];

function snippet(id) {
  return `<script>
      (function () {
        var n = navigator;
        if (n.globalPrivacyControl || n.doNotTrack === '1' || window.doNotTrack === '1') return;
        window.dataLayer = window.dataLayer || [];
        window.gtag = function () { dataLayer.push(arguments); };
        gtag('js', new Date());
        gtag('config', '${id}');
        var s = document.createElement('script');
        s.async = true;
        s.src = 'https://www.googletagmanager.com/gtag/js?id=${id}';
        document.head.appendChild(s);
      })();
    </script>`;
}

export default function analytics() {
  let id = '';
  return {
    name: 'analytics',
    configResolved(config) {
      id = (config.env.VITE_GA_MEASUREMENT_ID ?? '').trim();
      if (id && !/^G-[A-Z0-9]+$/.test(id)) {
        throw new Error(`VITE_GA_MEASUREMENT_ID should look like G-XXXXXXX, got "${id}"`);
      }
    },
    transformIndexHtml(html, ctx) {
      if (!id || EXCLUDED.some((re) => re.test(ctx.filename ?? ctx.path ?? ''))) return html;
      return html.replace('</head>', `    ${snippet(id)}\n  </head>`);
    }
  };
}
