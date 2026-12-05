// Headless (muted): play as the human in the 3D table by clicking tiles on the canvas. usage: node tools/click3d.mjs <base> [WxH] [turns]
import puppeteer from 'puppeteer-core';
const [base, size = '1280x720', turns = '6'] = process.argv.slice(2);
const [w, h] = size.split('x').map(Number);
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--mute-audio', '--hide-scrollbars'] });
const page = await browser.newPage();
const mobile = w < h;
await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${base}/?screen=game&speed=fast`, { waitUntil: 'networkidle0' });
await page.evaluate(() => { window.__tt.data.settings.tapTwice = false; });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let done = 0;
const t0 = Date.now();
while (done < Number(turns) && Date.now() - t0 < 120000) {
  const st = await page.evaluate(() => {
    const tt = window.__tt;
    if (document.querySelector('#modal.open')) return { modal: true };
    const pass = document.querySelector('.act.pass');
    if (pass) { pass.click(); return { passed: true }; }
    if (!tt.ui.canDiscard) return { wait: true };
    const hand = tt.game.players[0].hand;
    const tl = hand[hand.length - 1];
    return { id: tl.id, n: hand.length, pt: tt.table.screenOf(tl.id) };
  });
  if (st.modal) break;
  if (st.id === undefined) { await sleep(150); continue; }
  await sleep(500); // let the draw animation land
  const pt = await page.evaluate((id) => window.__tt.table.screenOf(id), st.id);
  await page.mouse.move(pt[0], pt[1]);
  await sleep(150);
  await page.mouse.click(pt[0], pt[1]);
  await sleep(400);
  const gone = await page.evaluate((id) => !window.__tt.game.players[0].hand.some((t) => t.id === id), st.id);
  if (!gone) errors.push(`click on tile ${st.id} at ${pt.map(Math.round)} did not discard`);
  else done++;
}
console.log(JSON.stringify({ discardsByClick: done, errors }));
await browser.close();
