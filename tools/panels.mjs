// Headless (muted) audit of every panel at phone sizes, EN + ID. Checks that the panel fits the view,
// footer buttons sit inside it and nothing covers them. usage: node tools/panels.mjs <base> <outDir> [onlyPanel]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [base, out, only] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--mute-audio', '--hide-scrollbars'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sizes = process.env.SIZES ? JSON.parse(process.env.SIZES) : [[844, 390], [915, 412], [1000, 450], [740, 360], [390, 844]];
const click = (sel) => async (p) => { await p.click(sel); await sleep(700); };
const howPage = (n) => ['?screen=howto', async (p) => { for (let i = 0; i < n; i++) { await p.click('#modal .next'); await sleep(250); } await sleep(500); }];
const panels = {
  how1: howPage(0), how2: howPage(1), how3: howPage(2), how4: howPage(3), how5: howPage(4),
  tiles: ['?screen=howto', click('[data-tab=tiles]')],
  fan: ['?screen=howto', click('[data-tab=fan]')],
  result: ['?screen=result', async (p) => { await p.waitForSelector('#modal .panel.result', { timeout: 15000 }); await sleep(900); }],
  gameover: ['?screen=gameover', async () => sleep(900)],
  settings: ['?screen=settings', async () => sleep(500)],
  credits: ['?screen=settings', click('#modal .credits')],
  custom: ['?screen=custom', async () => sleep(700)],
  stats: ['?screen=stats', async () => sleep(500)],
  daily: ['', click('.b-daily')],
  friends: ['', click('.b-friends')],
  lobby: ['', async (p) => { await p.click('.b-friends'); await sleep(500); await p.click('#modal .b-create'); await p.waitForSelector('#modal .panel.lobby', { timeout: 20000 }); await sleep(700); }],
  pause: ['?screen=game', async (p) => { await sleep(2500); await p.click('.hb-menu'); await sleep(700); }],
};
const issues = [];
for (const [w, h] of sizes) for (const lang of ['en', 'id']) for (const [name, [q, act]] of Object.entries(panels)) {
  if (only && !only.split(',').includes(name)) continue;
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => issues.push(`${w}x${h}/${lang}/${name} PAGEERROR ${e.message}`));
  const tag = `${name}_${lang}_${w}x${h}`;
  try {
    await page.goto(`${base}/${q || '?'}${q ? '&' : ''}lang=${lang}`, { waitUntil: 'networkidle0' });
    await sleep(700);
    await act(page);
    const bad = await page.evaluate(() => {
      const res = [];
      const p = document.querySelector('#modal.open .panel') || document.querySelector('.claimpop');
      if (!p) return ['no panel'];
      const pr = p.getBoundingClientRect();
      if (pr.top < -0.5 || pr.bottom > innerHeight + 0.5 || pr.left < -0.5 || pr.right > innerWidth + 0.5) res.push(`panel off-screen ${Math.round(pr.top)}..${Math.round(pr.bottom)} of ${innerHeight}`);
      for (const b of p.querySelectorAll('.btnrow .btn, .dots, .tabs button, .x')) {
        const r = b.getBoundingClientRect();
        if (!r.width) continue;
        if (b.closest('.scroll')) continue; // in a scrolling body, reachable by scrolling
        if (r.top < pr.top - 0.5 || r.bottom > pr.bottom + 0.5) res.push(`clipped ${b.className || b.tagName}`);
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (hit && !b.contains(hit) && !hit.contains(b)) res.push(`covered ${b.className || b.tagName} by ${hit.className || hit.tagName}`);
      }
      // equal outer padding: panel content box vs its first/last children
      return res;
    });
    if (bad.length) issues.push(`${tag}: ${bad.join(' | ')}`);
    await page.screenshot({ path: `${out}/${tag}.png` });
  } catch (e) { issues.push(`${tag}: FAIL ${e.message.split('\n')[0]}`); }
  await page.close();
}
console.log(issues.join('\n') || 'no issues');
await browser.close();
