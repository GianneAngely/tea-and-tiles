// Headless (muted): Seat view at several screen sizes and themes, screenshots after the deal (seated friends framing).
// usage: node tools/seatshots.mjs <base> <outDir> [themes=teahouse,moongarden,...]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [base, out, th = 'teahouse'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--mute-audio', '--hide-scrollbars'] });
const sizes = (process.env.SIZES || '1000x450,844x390,740x360,1280x720,1920x1080,1366x768,1024x768,2560x1080').split(',').map((s) => s.split('x').map(Number));
for (const theme of th.split(',')) for (const [w, h] of sizes) {
  const page = await browser.newPage();
  const mobile = Math.min(w, h) < 500;
  await page.setViewport({ width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
  await page.evaluateOnNewDocument(() => localStorage.setItem('teaandtiles.v1', JSON.stringify({ seenIntro: true })));
  await page.goto(`${base}/?screen=game&view=seat&speed=fast&theme=${theme}`, { waitUntil: 'networkidle0' });
  await sleep(+(process.env.WAIT || 7000));
  await page.screenshot({ path: `${out}/seat_${theme}_${w}x${h}.png` });
  await page.close();
}
await browser.close();
