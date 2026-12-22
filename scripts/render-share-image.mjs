// Renders scripts/share-image.html to public/og-image.png. Needs Playwright:
//   npm i --no-save playwright && npx playwright install chromium
import {chromium} from 'playwright';
import {resolve} from 'node:path';

const browser = await chromium.launch();
const page = await browser.newPage({viewport: {width: 1200, height: 630}});
await page.goto(`file://${resolve('scripts/share-image.html')}`);
await page.screenshot({path: 'public/og-image.png'});
await browser.close();
console.log('wrote public/og-image.png');
