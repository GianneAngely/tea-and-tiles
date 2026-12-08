// Headless (muted): WebGL context lost + restored mid-game at phone landscape; screenshots before / lost / restored,
// plus texture sizes. usage: [PURGE=1 | GPUCRASH=1] node tools/ctxloss.mjs <base> <outDir> [query]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [base, out, q = ''] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--mute-audio', '--hide-scrollbars', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
await page.setViewport({ width: 1000, height: 450, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.goto(`${base}/?screen=game&speed=fast${q}`, { waitUntil: 'networkidle0' });
await sleep(6000);
const info = await page.evaluate(() => {
  const t = window.__tt.table, r = t.renderer, gl = r.getContext();
  const maps = {};
  for (const k of ['feltMat', 'woodMat', 'faceMat', 'backDecalMat']) { const i = t[k]?.map?.image; maps[k] = i && `${i.width}x${i.height}`; }
  return { quality: t.quality, canvas: `${r.domElement.width}x${r.domElement.height}`, dpr: r.getPixelRatio(), maps, mem: r.info.memory, maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE) };
});
await page.screenshot({ path: `${out}/1_before.png` });
if (process.env.GPUCRASH) {
  // real GPU process crash (what Android Chrome does when it reclaims the GPU process): every context is lost and restored
  const p2 = await browser.newPage();
  await p2.goto('chrome://gpucrash').catch(() => {});
  await p2.close().catch(() => {});
  await page.bringToFront();
  await sleep(6000);
  await page.screenshot({ path: `${out}/3_restored.png` });
  info.after = await page.evaluate(() => ({ lost: window.__tt.table.renderer.getContext().isContextLost() }));
  console.log(JSON.stringify(info));
  await browser.close();
  process.exit(0);
}
await page.evaluate(() => { window.__lc = window.__tt.table.renderer.getContext().getExtension('WEBGL_lose_context'); window.__lc.loseContext(); });
await sleep(1500);
await page.screenshot({ path: `${out}/2_lost.png` });
// PURGE=1: the browser dropped the canvas pixels while the context was gone (iOS Safari under memory pressure)
if (process.env.PURGE) await page.evaluate(() => { const t = window.__tt.table; for (const k of ['feltMat', 'woodMat', 'faceMat', 'backDecalMat']) { const c = t[k].map.image; c.width = c.width; } const n = t.feltMat.normalMap.image; n.width = n.width; });
await page.evaluate(() => window.__lc.restoreContext());
await sleep(4000);
await page.screenshot({ path: `${out}/3_restored.png` });
info.after = await page.evaluate(() => ({ lost: window.__tt.table.renderer.getContext().isContextLost(), mem: window.__tt.table.renderer.info.memory }));
info.errs = errs.slice(0, 8);
console.log(JSON.stringify(info));
await browser.close();
