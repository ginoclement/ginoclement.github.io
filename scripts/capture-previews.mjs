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
  draft: 'https://draft.ginoclement.com',
  'rat-city': 'https://ratcityhomebrewers.org'
};

const only = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({viewport: {width: 1280, height: 800}, deviceScaleFactor: 1});
for (const [slug, url] of Object.entries(SHOTS)) {
  if (only.length && !only.includes(slug)) continue;
  try {
    await page.goto(url, {waitUntil: 'networkidle', timeout: 45000});
  } catch {
    // Live-updating pages never go idle; take what has rendered.
  }
  await page.waitForTimeout(3000);
  await page.screenshot({path: `public/previews/${slug}.jpg`, type: 'jpeg', quality: 72});
  console.log('captured', slug);
}
await browser.close();
