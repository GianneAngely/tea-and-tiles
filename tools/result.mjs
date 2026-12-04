// Headless (muted): let the AI play the human seat until the first hand result shows, screenshot it per size.
// usage: node tools/result.mjs <baseUrl> <outDir> [query]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [base, outDir, query = ''] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new', args: ['--mute-audio', '--hide-scrollbars'],
});
for (const [w, h] of (process.env.SIZES ? JSON.parse(process.env.SIZES) : [[1280, 720], [844, 390], [390, 844]])) {
  const page = await browser.newPage();
  const mobile = w < h;
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto(`${base}/?screen=game&auto=1&speed=fast${query}`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#modal.open .panel.result', { timeout: 300000 });
  await new Promise((r) => setTimeout(r, 900));
  await page.screenshot({ path: `${outDir}/result_${w}x${h}.png` });
  console.log('shot', w, h);
  await page.close();
}
await browser.close();
