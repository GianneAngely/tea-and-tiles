// Headless (muted) capture of every menu screen in one browser. usage: node tools/screens.mjs <base> <outDir>
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [base, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--mute-audio', '--hide-scrollbars'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const views = [['land', 1280, 720, 1], ['port', 390, 844, 2], ['phl', 844, 390, 2]];
const screens = ['title', 'settings', 'custom', 'howto', 'stats', 'daily', 'pause'];
const issues = [];
for (const [vn, w, h, dpr] of views) for (const lang of ['en', 'id']) for (const sc of screens) {
  const page = await browser.newPage();
  const mobile = w < h;
  await page.setViewport({ width: w, height: h, deviceScaleFactor: dpr, isMobile: mobile, hasTouch: mobile });
  page.on('pageerror', (e) => issues.push(`${vn}/${lang}/${sc} PAGEERROR ${e.message}`));
  const q = sc === 'title' || sc === 'daily' ? '' : sc === 'pause' ? '&screen=game&auto=1&speed=fast' : `&screen=${sc}`;
  await page.goto(`${base}/?lang=${lang}${q}`, { waitUntil: 'networkidle0' });
  await sleep(900);
  if (sc === 'daily') { await page.click('.b-daily'); await sleep(600); }
  if (sc === 'pause') { await sleep(2500); await page.click('.hb-menu'); await sleep(600); }
  // overflow check: any element whose text is clipped horizontally
  const clipped = await page.evaluate(() => {
    const bad = [];
    for (const el of document.querySelectorAll('#screen *, #modal *, #hud *')) {
      const cs = getComputedStyle(el);
      if (el.children.length === 0 && el.textContent.trim() && el.scrollWidth > el.clientWidth + 1 && cs.overflow !== 'visible' && el.clientWidth > 0) bad.push(el.className + ':' + el.textContent.trim().slice(0, 30));
      const r = el.getBoundingClientRect();
      if (r.width && (r.right > innerWidth + 1 || r.left < -1) && !el.closest('.scroll') && !el.closest('.title-art') && !el.closest('.title-glints')) bad.push('OUT ' + el.className + ':' + el.textContent.trim().slice(0, 20));
    }
    return bad.slice(0, 8);
  });
  if (clipped.length) issues.push(`${vn}/${lang}/${sc}: ${clipped.join(' | ')}`);
  await page.screenshot({ path: `${out}/${sc}_${lang}_${vn}.png` });
  await page.close();
}
console.log(issues.join('\n') || 'no issues');
await browser.close();
