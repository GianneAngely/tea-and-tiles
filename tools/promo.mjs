// Headless: render the itch page graphics from src/dev/promo.html into itch/ (2x, transparent where the page is).
// usage: node tools/promo.mjs <baseUrl> <outDir> [names...]
import puppeteer from 'puppeteer-core';
const [base, outDir, ...names] = process.argv.slice(2);
const list = names.length ? names : ['cover', 'banner', 'cards1', 'cards2', 'bg'];
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new', args: ['--mute-audio', '--hide-scrollbars'],
});
const page = await browser.newPage();
for (const n of list) {
  const dpr = n === 'bg' ? 1 : 2;
  await page.setViewport({ width: n === 'bg' ? 1920 : 1000, height: 1100, deviceScaleFactor: dpr });
  await page.goto(`${base}/src/dev/promo.html?a=${n}`, { waitUntil: 'networkidle0' });
  await page.evaluate(() => document.fonts.ready);
  await new Promise((r) => setTimeout(r, 400));
  const el = await page.$('#app > div');
  await el.screenshot({ path: `${outDir}/${n}.png`, omitBackground: true });
  console.log('ok', n);
}
await browser.close();
