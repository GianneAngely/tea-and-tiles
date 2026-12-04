// Headless (muted) screenshot helper. usage: node tools/snap.mjs <url> <out.png> <w>x<h> [waitMs] [dpr] [js-to-run-after-wait]
import puppeteer from 'puppeteer-core';
const [url, out, size = '1280x720', waitMs = '1500', dpr = '1', js = ''] = process.argv.slice(2);
const [w, h] = size.split('x').map(Number);
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new', args: ['--mute-audio', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage();
const mobile = w < h && w < 600;
await page.setViewport({ width: w, height: h, deviceScaleFactor: Number(dpr), isMobile: mobile, hasTouch: mobile });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
await page.goto(url, { waitUntil: 'networkidle0' });
await new Promise((r) => setTimeout(r, Number(waitMs)));
if (js) { await page.evaluate(js); await new Promise((r) => setTimeout(r, 700)); }
await page.screenshot({ path: out });
await browser.close();
