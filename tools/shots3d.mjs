// Headless (muted): itch page screenshots of the 3D table. usage: node tools/shots3d.mjs <base> <outDir>
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [base, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--mute-audio', '--hide-scrollbars'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(w, h, dpr, q) {
  const page = await browser.newPage();
  const mobile = w < h || h < 500;
  await page.setViewport({ width: w, height: h, deviceScaleFactor: dpr, isMobile: mobile, hasTouch: mobile });
  await page.goto(`${base}/?${q}`, { waitUntil: 'networkidle0' });
  return page;
}
// wait until the human has a few discards and a claim or two on the table
async function midGame(page, minDiscards = 18) {
  for (let i = 0; i < 400; i++) {
    const n = await page.evaluate(() => { const g = window.__tt.game; if (document.querySelector('#modal.open')) { document.querySelector('#modal.open .go')?.click(); return 0; } return g ? g.players.reduce((a, p) => a + p.discards.length, 0) : 0; });
    if (n >= minDiscards) return;
    await sleep(100);
  }
}
const jobs = [
  ['shot_table', 1280, 720, 1.5, 'screen=game&auto=1&speed=fast&theme=teahouse', 26],
  ['theme_moongarden', 1280, 720, 1, 'screen=game&auto=1&speed=fast&theme=moongarden', 22],
  ['theme_sakura', 1280, 720, 1, 'screen=game&auto=1&speed=fast&theme=sakura', 22],
  ['theme_midnight', 1280, 720, 1, 'screen=game&auto=1&speed=fast&theme=midnight', 22],
  ['phone_port', 390, 844, 3, 'screen=game&auto=1&speed=fast&theme=lagoon', 20],
  ['phone_land', 844, 390, 3, 'screen=game&auto=1&speed=fast&theme=bamboo', 20],
];
for (const [name, w, h, dpr, q, n] of jobs) {
  const page = await open(w, h, dpr, q);
  await midGame(page, n);
  await page.evaluate(() => window.__tt.openPause && null);
  await sleep(250);
  await page.screenshot({ path: `${out}/${name}.png` });
  await page.close();
  console.log('ok', name);
}
// win moment: hands flipped, petals, just before the result panel
{
  const page = await open(1280, 720, 1.5, 'screen=game&auto=1&speed=normal&theme=teahouse');
  for (let i = 0; i < 3000; i++) {
    const st = await page.evaluate(() => ({ w: window.__tt.ui.winner, open: !!document.querySelector('#modal.open') }));
    if (st.w !== null && st.w !== undefined && !st.open) { await sleep(650); break; }
    if (st.open) await page.evaluate(() => document.querySelector('#modal.open .go')?.click());
    await sleep(60);
  }
  await page.screenshot({ path: `${out}/shot_win.png` });
  await page.close();
  console.log('ok shot_win');
}
// customizer over a running table
{
  const page = await open(1280, 720, 1.5, 'screen=game&auto=1&speed=fast&theme=moongarden');
  await midGame(page, 14);
  await page.evaluate(() => { window.__tt.openPause(); window.__tt.openCustomizer(); });
  await sleep(900);
  await page.screenshot({ path: `${out}/shot_custom.png` });
  await page.close();
  console.log('ok shot_custom');
}
await browser.close();
