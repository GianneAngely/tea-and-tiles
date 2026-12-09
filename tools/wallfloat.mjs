// Headless (muted): a wall stack must empty from the top. Plays auto games and looks for a wall tile sitting on the
// upper layer with no tile under it (a "floating" tile, as after a draw from the back end of the wall: kong or flower).
// Saves a crop of the first one. usage: node tools/wallfloat.mjs <base> <outDir> [seconds=90] [theme=lagoon]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [base, out, secs = '90', theme = 'lagoon'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--mute-audio', '--hide-scrollbars'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 2 });
// flowers on (FLOWERS=0 for off): every flower is replaced from the back end of the wall
await page.evaluateOnNewDocument((fl) => localStorage.setItem('teaandtiles.v1', JSON.stringify({ seenIntro: true, settings: { rules: { flowers: fl, minFan: 0, length: 'east' } } })), process.env.FLOWERS !== '0');
await page.goto(`${base}/?screen=game&view=seat&auto=1&speed=fast&theme=${theme}`, { waitUntil: 'networkidle0' });
const t0 = Date.now();
let floats = 0, checks = 0, saved = false;
while (Date.now() - t0 < +secs * 1000) {
  await new Promise((r) => setTimeout(r, 250));
  const r = await page.evaluate(() => {
    const t = window.__tt.table, g = window.__tt.game;
    if (!g) return null;
    const inWall = new Set(g.wall.map((x) => x.id));
    const bySlot = new Map([...t.tiles.values()].map((o) => [o.slot, o]));
    const out = [];
    for (const o of t.tiles.values()) {
      if (o.slot % 2 || !inWall.has(o.id) || o.anim) continue; // settled upper-layer tiles still in the wall
      const under = bySlot.get(o.slot + 1);
      if (under && inWall.has(under.id)) continue;
      // nothing under it: where is it on screen?
      const v = o.g.position.clone().project(t.camera);
      out.push({ id: o.id, slot: o.slot, y: +o.g.position.y.toFixed(3), sx: (v.x + 1) / 2 * innerWidth, sy: (1 - v.y) / 2 * innerHeight });
    }
    return { n: g.wall.length, out };
  });
  if (!r) continue;
  checks++;
  if (r.out.length) {
    floats++;
    if (!saved) {
      saved = true;
      const f = r.out[0];
      console.log('float', JSON.stringify(f), 'wall', r.n);
      await page.screenshot({ path: `${out}/float_full.png` });
      const x = Math.max(0, f.sx - 120), y = Math.max(0, f.sy - 90);
      await page.screenshot({ path: `${out}/float_crop.png`, clip: { x, y, width: Math.min(240, 1280 - x), height: Math.min(180, 720 - y) } });
    }
  }
}
console.log(`checks ${checks}, samples with a floating wall tile ${floats}`);
await browser.close();
process.exit(floats ? 1 : 0);
