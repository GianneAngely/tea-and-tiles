// Headless (muted): close-up 3D table shot (no HUD) for the itch Run-game background. usage: node tools/embed3d.mjs <base> <out.png> [theme]
import puppeteer from 'puppeteer-core';
const [base, out, theme = 'teahouse'] = process.argv.slice(2);
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--mute-audio', '--hide-scrollbars'] });
const page = await browser.newPage();
await page.setViewport({ width: 960, height: 540, deviceScaleFactor: 2 });
await page.goto(`${base}/?screen=game&auto=1&speed=fast&theme=${theme}`, { waitUntil: 'networkidle0' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 400; i++) {
  const n = await page.evaluate(() => window.__tt.game.players.reduce((a, p) => a + p.discards.length, 0));
  if (n >= 24) break;
  await sleep(100);
}
await page.evaluate(() => {
  window.__tt.setSpeed('slow');
  document.querySelector('#hud').style.display = 'none';
  document.querySelectorAll('.badge, .lbls, .bubble').forEach((e) => (e.style.display = 'none'));
  const t = window.__tt.table;
  // lower, closer camera over the south-east corner
  t.camBase.pos.set(9, 11, 17);
  t.camBase.look.set(0, 0, -1.5);
  t.camCur.pos.copy(t.camBase.pos);
  t.camCur.look.copy(t.camBase.look);
  window.__tt.openPause(); // freeze the game
  document.querySelector('#modal').style.display = 'none';
});
await sleep(1500);
await page.screenshot({ path: out });
await browser.close();
