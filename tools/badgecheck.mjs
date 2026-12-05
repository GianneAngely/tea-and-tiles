// Headless (muted): plays fast auto games at several aspects and checks that no seat badge covers a tile
// and that the win banner never covers the winner's hand. usage: node tools/badgecheck.mjs <base> [secs]
import puppeteer from 'puppeteer-core';
const [base, secs = '40'] = process.argv.slice(2);
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--mute-audio', '--hide-scrollbars'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sizes = (process.env.SIZES || '1280x720,1920x1080,844x390,390x844,768x1024').split(',').map((s) => s.split('x').map(Number));
let bad = 0;
for (const [w, h] of sizes) {
  const page = await browser.newPage();
  const mobile = w < h || h < 500;
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  await page.goto(`${base}/?screen=game&auto=1&speed=${process.env.SPEED || "fast"}`, { waitUntil: 'networkidle0' });
  let samples = 0, hits = 0, worst = '', bannerHits = 0, banners = 0;
  const end = Date.now() + Number(secs) * 1000;
  while (Date.now() < end) {
    const r = await page.evaluate(() => {
      const t = window.__tt.table, g = window.__tt.game, ui = window.__tt.ui;
      if (document.querySelector('#modal.open')) { document.querySelector('#modal.open .go')?.click(); return null; }
      if (!g || t.order.some((o) => o.anim)) return null; // only check settled frames
      const boxes = t.tileBoxes();
      const ids = t.order.map((o) => o.id);
      const tr = t.root.getBoundingClientRect();
      const out = { hit: [], banner: null };
      document.querySelectorAll('.badge').forEach((b, s) => {
        const r = b.getBoundingClientRect();
        const x0 = r.left - tr.left + 6, y0 = r.top - tr.top + 6, x1 = r.right - tr.left - 6, y1 = r.bottom - tr.top - 6;
        boxes.forEach((a, i) => { if (Math.min(x1, a[2]) - Math.max(x0, a[0]) > 0 && Math.min(y1, a[3]) - Math.max(y0, a[1]) > 0) out.hit.push(`seat${s}:tile${ids[i]} badge[${[x0, y0, x1, y1].map(Math.round)}] tile[${a.map(Math.round)}] rig=${t.order[i].pose.rig}`); });
      });
      const big = document.querySelector('.bubble.big');
      if (big && ui.winner !== null) {
        const r = big.getBoundingClientRect();
        const hand = new Set(g.players[ui.winner].hand.map((x) => x.id));
        let n = 0;
        boxes.forEach((a, i) => { if (hand.has(ids[i]) && Math.min(r.right - tr.left, a[2]) - Math.max(r.left - tr.left, a[0]) > 6 && Math.min(r.bottom - tr.top, a[3]) - Math.max(r.top - tr.top, a[1]) > 6) n++; });
        out.banner = n;
      }
      return out;
    });
    if (r) {
      samples++;
      if (r.hit.length) { hits++; worst = r.hit.slice(0, 3).join(' '); if (hits === 1) await page.screenshot({ path: `${process.env.SHOT || '/tmp'}/hit_${w}x${h}.png` }); }
      if (r.banner !== null) { banners++; if (r.banner) bannerHits++; }
    }
    await sleep(150);
  }
  console.log(JSON.stringify({ size: `${w}x${h}`, samples, badgeOverlapSamples: hits, example: worst, bannerSamples: banners, bannerOverHand: bannerHits }));
  if (hits || bannerHits) bad++;
  await page.close();
}
await browser.close();
process.exit(bad ? 1 : 0);
