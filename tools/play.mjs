// Headless (muted) scripted play-through as the human seat, clicking the real UI.
// usage: node tools/play.mjs <baseUrl> <outDir> <w>x<h> <hands> [query]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [base, outDir, size = '1280x720', handsArg = '2', query = ''] = process.argv.slice(2);
const [w, h] = size.split('x').map(Number);
fs.mkdirSync(outDir, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new', args: ['--mute-audio', '--hide-scrollbars'],
});
const page = await browser.newPage();
const mobile = w < h && w < 600;
await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(`${base}/?screen=game&speed=fast${query}`, { waitUntil: 'networkidle0' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shots = new Set();
const shot = async (name) => { if (shots.has(name)) return; shots.add(name); await sleep(450); await page.screenshot({ path: `${outDir}/${name}.png` }); console.log('shot', name); };
let hands = 0, claims = 0, discards = 0, results = [];
const target = Number(handsArg);
const t0 = Date.now();
while (Date.now() - t0 < 600000) {
  const st = await page.evaluate(() => {
    const bar = document.querySelector('.actionbar.show');
    const acts = bar ? [...bar.querySelectorAll('.act')].map((b) => b.dataset.a) : [];
    const mine = document.querySelectorAll('.tile.mine.can').length;
    const modal = document.querySelector('#modal.open .panel');
    return { acts, mine, modal: modal ? modal.className : null, title: modal?.querySelector('h2')?.textContent ?? '' };
  });
  if (st.modal && st.modal.includes('result')) {
    hands++;
    results.push(st.title);
    await shot(`result_${hands}`);
    if (hands >= target) break;
    await page.click('#modal .go');
    await sleep(300);
    continue;
  }
  if (st.modal && st.modal.includes('gameover')) { await shot('gameover'); break; }
  if (st.acts.length) {
    const kind = st.acts.includes('win') ? 'win' : st.acts.includes('tsumo') ? 'tsumo' : st.acts.find((a) => a !== 'pass') ?? 'pass';
    await shot(`prompt_${kind}`);
    if (st.acts.includes('chow') && st.acts.filter((a) => a === 'chow').length > 1) await shot('prompt_chow_choice');
    // take wins/kongs; take every other claim to exercise both paths
    let pick = 'pass';
    if (st.acts.includes('win')) pick = 'win';
    else if (st.acts.includes('tsumo')) pick = 'tsumo';
    else if (st.acts.some((a) => a !== 'pass' && a !== 'ck' && a !== 'ak')) pick = claims++ % 2 === 0 ? st.acts.find((a) => a !== 'pass') : 'pass';
    if (pick !== 'pass' || !st.mine) {
      await page.click(`.actionbar .act[data-a="${pick}"]`).catch(() => {});
      await sleep(250);
      continue;
    }
  }
  if (st.mine) {
    // ask for a hint, then discard the hinted tile
    await page.click('.hb-hint').catch(() => {});
    await sleep(120);
    if (discards === 3) await shot('your_turn_hint');
    const id = await page.evaluate(() => document.querySelector('.tile.hint')?.dataset.id ?? document.querySelector('.tile.mine.can')?.dataset.id);
    const box = await page.evaluate((i) => { const r = document.querySelector(`.tile[data-id="${i}"]`).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, id);
    await page.mouse.click(box.x, box.y);
    if (mobile) { await sleep(120); await page.mouse.click(box.x, box.y - 4); }
    discards++;
    if (discards === 8) await shot('midgame');
    await sleep(250);
    continue;
  }
  await sleep(150);
}
console.log(JSON.stringify({ hands, discards, results, errors }, null, 1));
await browser.close();
