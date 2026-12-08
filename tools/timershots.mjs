// Headless (muted): offline game, my turn: the turn timer on my badge (seconds + ring), at the start and in the last 5 s;
// also checks it stops while paused. usage: node tools/timershots.mjs <base> <outDir>
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [base, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--mute-audio', '--hide-scrollbars'] });
for (const [w, h, view] of [[1000, 450, 'seat'], [1280, 720, 'seat'], [390, 844, 'top']]) {
  const page = await browser.newPage();
  const mobile = Math.min(w, h) < 500;
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile });
  await page.evaluateOnNewDocument(() => localStorage.setItem('teaandtiles.v1', JSON.stringify({ seenIntro: true })));
  await page.goto(`${base}/?screen=game&view=${view}`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => window.__tt.ui.timer && document.querySelector('.badge.seat0 .tclock'), { timeout: 90000, polling: 100 });
  await sleep(1200);
  const a = await page.evaluate(() => ({ n: document.querySelector('.badge.seat0 .tclock').textContent, warn: document.querySelector('.badge.seat0').classList.contains('warn') }));
  await page.screenshot({ path: `${out}/timer_${w}x${h}_start.png` });
  // pause: the count must hold
  await page.evaluate(() => document.querySelector('.hb-menu').click());
  const p0 = await page.evaluate(() => window.__tt.ui.timer.left);
  await sleep(2500);
  const p1 = await page.evaluate(() => window.__tt.ui.timer.left);
  await page.evaluate(() => document.querySelector('#modal .resume').click());
  await page.waitForFunction(() => window.__tt.ui.timer && window.__tt.ui.timer.left < 4.4, { timeout: 30000, polling: 100 });
  const b = await page.evaluate(() => ({ n: document.querySelector('.badge.seat0 .tclock').textContent, warn: document.querySelector('.badge.seat0').classList.contains('warn') }));
  await page.screenshot({ path: `${out}/timer_${w}x${h}_last5.png` });
  console.log(`${w}x${h}: start ${a.n}s warn=${a.warn}; paused ${p0.toFixed(2)} -> ${p1.toFixed(2)}; last ${b.n}s warn=${b.warn}`);
  await page.close();
}
await browser.close();
