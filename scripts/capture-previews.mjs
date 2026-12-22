// Captures static screenshots for project tiles and featured cards into
// public/previews/. Playwright isn't a dependency; run with:
//   npm i --no-save playwright && npx playwright install chromium
//   node scripts/capture-previews.mjs [slug ...]
import {chromium} from 'playwright';

const SHOTS = {
  diagrams: 'https://ginoclement.com/diagrams/',
  terrain: 'https://ginoclement.com/terrain/',
  homelab: process.env.HOMELAB_URL ?? 'https://ginoclement.com/homelab/',
  'seattle-graphs': 'https://seattle-graphs.vercel.app',
  cryptoviz: 'https://cryptoviz-ten.vercel.app/',
  'log-broker': 'https://log.broker',
  draft: 'https://draft.ginoclement.com/u/gino',
  'rat-city': {url: 'https://ratcityhomebrewers.org', colorScheme: 'dark'}
};

const only = process.argv.slice(2);
const browser = await chromium.launch();
for (const [slug, shot] of Object.entries(SHOTS)) {
  if (only.length && !only.includes(slug)) continue;
  // An entry is a URL, or {url, colorScheme} for sites with a dark theme.
  const {url, colorScheme = 'light'} = typeof shot === 'string' ? {url: shot} : shot;
  const page = await browser.newPage({viewport: {width: 1280, height: 800}, deviceScaleFactor: 1, colorScheme});
  try {
    await page.goto(url, {waitUntil: 'networkidle', timeout: 45000});
  } catch {
    // Live-updating pages never go idle; take what has rendered.
  }
  await page.waitForTimeout(3000);
  await page.screenshot({path: `public/previews/${slug}.jpg`, type: 'jpeg', quality: 72});
  await page.close();
  console.log('captured', slug, colorScheme);
}
await browser.close();
