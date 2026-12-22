// Sends a GA4 event when analytics is loaded (see plugins/analytics.js);
// a no-op otherwise, including for visitors who opted out.
export function track(name, params = {}) {
  window.gtag?.('event', name, params);
}
