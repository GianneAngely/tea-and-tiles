// Headless: stage opponents with exposed/concealed kongs and pungs to check meld rows. usage: node tools/melds.mjs <base> <outDir>
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [base, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--mute-audio', '--hide-scrollbars'] });
for (const [w, h] of [[1280, 720], [844, 390], [390, 844]]) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: w < h, hasTouch: w < h });
  await page.goto(`${base}/?screen=game&speed=fast`, { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 5000));
  await page.evaluate(() => {
    const t = window.__tt, g = t.game;
    for (const s of [1, 2, 3]) {
      const p = g.players[s];
      p.hand.sort((a, b) => a.k - b.k);
      const take = (n) => p.hand.splice(0, n);
      p.melds = [
        { type: 'kong', k: 0, tiles: take(4), concealed: false, from: 0 },
        { type: 'pung', k: 0, tiles: take(3), concealed: false, from: 0 },
        { type: 'kong', k: 0, tiles: take(4), concealed: true, from: s },
      ];
      p.hand.push(...g.wall.splice(0, 6));
    }
    t.draw();
  });
  await new Promise((r) => setTimeout(r, 1200));
  await page.screenshot({ path: `${out}/melds_${w}x${h}.png` });
  await page.close();
}
await browser.close();
