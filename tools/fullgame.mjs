// Headless (muted): AI plays every seat through a whole game, clicking past each result; screenshots the podium.
// usage: node tools/fullgame.mjs <baseUrl> <out.png> [WxH] [query]
import puppeteer from 'puppeteer-core';
const [base, out, size = '1280x720', query = ''] = process.argv.slice(2);
const [w, h] = size.split('x').map(Number);
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new', args: ['--mute-audio', '--hide-scrollbars'],
});
const page = await browser.newPage();
await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: w < h, hasTouch: w < h });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(`${base}/?screen=game&auto=1&speed=fast${query}`, { waitUntil: 'networkidle0' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let hands = 0;
const t0 = Date.now();
while (Date.now() - t0 < 900000) {
  const st = await page.evaluate(() => ({
    over: !!document.querySelector('#modal.open .panel.gameover'),
    res: !!document.querySelector('#modal.open .panel.result .go'),
  }));
  if (st.over) break;
  if (st.res) {
    hands++;
    const sum = await page.evaluate(() => window.__tt.game.players.reduce((a, p) => a + p.score, 0));
    if (sum !== 8000) errors.push(`score sum ${sum} after hand ${hands}`);
    await sleep(300);
    await page.click('#modal.open .panel.result .go');
  }
  await sleep(250);
}
await sleep(1200);
await page.screenshot({ path: out });
console.log(JSON.stringify({ hands, secs: Math.round((Date.now() - t0) / 1000), errors }));
await browser.close();
