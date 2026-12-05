// Headless (muted): frames of the auto-table cycle (hub up, tiles in, hub down, shuffle, walls rise) in slow motion.
// usage: node tools/autotable.mjs <base> <outDir> [WxH] [theme] [dpr]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [base, out, size = '1280x720', theme = 'teahouse', dpr = '1'] = process.argv.slice(2);
const [w, h] = size.split('x').map(Number);
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--mute-audio', '--hide-scrollbars'] });
const page = await browser.newPage();
const mobile = w < h || h < 500;
await page.setViewport({ width: w, height: h, deviceScaleFactor: Number(dpr), isMobile: mobile, hasTouch: mobile });
// phones default to Light graphics (auto-table off there): force Rich so the cycle can be checked on phone sizes
await page.evaluateOnNewDocument(() => { try { const k = 'teaandtiles.v1'; const d = JSON.parse(localStorage.getItem(k) || '{}'); d.settings = { ...(d.settings || {}), quality: 'high', autoTable: true }; localStorage.setItem(k, JSON.stringify(d)); } catch { /* ignore */ } });
await page.goto(`${base}/?screen=game&auto=1&speed=fast&theme=${theme}`, { waitUntil: 'networkidle0' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// wait for the first hand result
for (let i = 0; i < 1500; i++) { if (await page.$('#modal.open .go')) break; await sleep(100); }
const SLOW = 0.2;
await page.evaluate((k) => { window.__tt.table.timeScale = k; }, SLOW);
await sleep(300);
const t0 = Date.now();
let i = 0;
await page.screenshot({ path: `${out}/f${String(i++).padStart(4, '0')}.png` });
await page.evaluate(() => document.querySelector('#modal.open .go').click());
// the whole cycle is ~2.7 s of game time; then a little of the deal
while (Date.now() - t0 < Number(process.env.SECS || 3.2) / SLOW * 1000) {
  const t = Date.now();
  await page.screenshot({ path: `${out}/f${String(i++).padStart(4, '0')}.png` });
  const left = 160 - (Date.now() - t);
  if (left > 0) await sleep(left);
}
// the walls must end exactly on their resting poses (no pop): compare settled tiles with their targets
const pop = await page.evaluate(() => { let m = 0; for (const o of window.__tt.table.order) if (!o.anim && !o.sw && o.pose && !o.pose.rig) m = Math.max(m, o.g.position.distanceTo(o.pose.p)); return m; });
console.log(JSON.stringify({ maxPop: +pop.toFixed(5), frames: i, secs: (Date.now() - t0) / 1000, effFps: (i / ((Date.now() - t0) / 1000) / SLOW).toFixed(1) }));
await browser.close();
