// Headless (muted) review recording v2: Seat view, a hand played with the hands (draw from the wall, drag to arrange,
// tap or flick to discard), a claim, the win, the auto-table cycle, the view switch and the customizer.
// The page runs in slow motion (timers, rAF, CSS animations all scaled by K) and is captured with a CDP screencast;
// frames keep their timestamps so tools/review_encode.sh can rebuild real-time, smooth video.
// usage: node tools/review2.mjs <base> <outDir> <desktop|phone> [K=0.3]
// phone: portrait, stops after a few hand-played turns (shows where the hand sits)
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [base, out, kind = 'desktop', kArg = '0.3'] = process.argv.slice(2);
const K = Number(kArg);
const phone = kind === 'phone';
const [w, h, dpr] = phone ? [390, 844, 2] : [1280, 720, 1];
fs.mkdirSync(`${out}/frames`, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--mute-audio', '--hide-scrollbars'] });
const page = await browser.newPage();
await page.setViewport({ width: w, height: h, deviceScaleFactor: dpr, isMobile: phone, hasTouch: phone });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
// settings: intro already seen; desktop on Rich graphics, phone keeps its default (Light)
await page.evaluateOnNewDocument((desk) => {
  try {
    const k = 'teaandtiles.v1';
    const d = JSON.parse(localStorage.getItem(k) || '{}');
    d.seenIntro = true;
    d.settings = { ...(d.settings || {}), speed: 'fast', autoTable: true, autoDraw: false, view: desk ? 'seat' : 'auto', ...(desk ? { quality: 'high' } : {}) };
    localStorage.setItem(k, JSON.stringify(d));
  } catch { /* ignore */ }
}, !phone);
// slow world: every clock the page sees runs at K
await page.evaluateOnNewDocument((K) => {
  const pn = performance.now.bind(performance), t0 = pn();
  performance.now = () => t0 + (pn() - t0) * K;
  const dn = Date.now, d0 = dn();
  Date.now = () => d0 + (dn() - d0) * K;
  const st = window.setTimeout, si = window.setInterval, raf = window.requestAnimationFrame.bind(window);
  window.setTimeout = (f, ms = 0, ...a) => st(f, ms / K, ...a);
  window.setInterval = (f, ms = 0, ...a) => si(f, ms / K, ...a);
  window.requestAnimationFrame = (cb) => raf(() => cb(performance.now()));
  // visible pointer: an arrow on desktop, a tap ring on phone
  addEventListener('DOMContentLoaded', () => {
    const s = document.createElement('style');
    s.textContent = `#__cur{position:fixed;left:0;top:0;width:26px;height:26px;z-index:2147483647;pointer-events:none;transform:translate(-100px,-100px);filter:drop-shadow(0 2px 3px rgba(0,0,0,.45))}
    .__rip{position:fixed;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:3px solid rgba(255,255,255,.95);background:rgba(255,255,255,.25);z-index:2147483646;pointer-events:none;animation:__rip .5s ease-out forwards}
    @keyframes __rip{from{transform:scale(.4);opacity:1}to{transform:scale(1.3);opacity:0}}`;
    document.head.appendChild(s);
    const c = document.createElement('div');
    c.id = '__cur';
    c.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 2l15 11-7 1 4 8-3 1.5-4-8-5 5z" fill="#fff" stroke="#222" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    if (!matchMedia('(pointer: coarse)').matches) document.body.appendChild(c);
    addEventListener('pointermove', (e) => { c.style.transform = `translate(${e.clientX - 4}px,${e.clientY - 2}px)`; }, true);
    addEventListener('pointerdown', (e) => {
      const r = document.createElement('div');
      r.className = '__rip';
      r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px';
      document.body.appendChild(r);
      setTimeout(() => r.remove(), 700);
    }, true);
  });
}, K);
const cdp = await page.createCDPSession();
const frames = [];
let n = 0;
cdp.on('Page.screencastFrame', async (f) => {
  const file = `f${String(n++).padStart(5, '0')}.jpg`;
  fs.writeFileSync(`${out}/frames/${file}`, Buffer.from(f.data, 'base64'));
  frames.push({ file, ts: f.metadata.timestamp });
  try { await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }); } catch { /* closed */ }
});
const sleepC = (ms) => new Promise((r) => setTimeout(r, ms / K)); // content-time sleep
const marks = [];
const mark = (m) => { marks.push({ m, ts: Date.now() / 1000 }); console.log(m); };
const slowCss = async () => { await cdp.send('Animation.enable'); await cdp.send('Animation.setPlaybackRate', { playbackRate: K }); };

let mx = w / 2, my = h * 0.8;
async function glide(x, y, ms = 420) {
  if (phone) { mx = x; my = y; return; }
  const steps = Math.max(6, Math.round(ms / 25));
  const sx = mx, sy = my;
  for (let i = 1; i <= steps; i++) {
    const u = i / steps, e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    await page.mouse.move(sx + (x - sx) * e, sy + (y - sy) * e);
    await sleepC(ms / steps);
  }
  mx = x; my = y;
}
async function tap(x, y) {
  await glide(x, y);
  if (phone) await page.touchscreen.tap(x, y);
  else { await page.mouse.down(); await sleepC(60); await page.mouse.up(); }
}
async function drag(x0, y0, x1, y1, ms = 380) {
  await glide(x0, y0);
  if (phone) {
    const pt = (x, y) => [{ x, y, id: 1, radiusX: 8, radiusY: 8, force: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(x0, y0) });
    for (let i = 1; i <= 12; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(x0 + (x1 - x0) * i / 12, y0 + (y1 - y0) * i / 12) }); await sleepC(ms / 12); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    return;
  }
  await page.mouse.down();
  await glide(x1, y1, ms);
  await page.mouse.up();
}
const pos = (id) => page.evaluate((id) => window.__tt.table.screenOf(id), id);
async function tapSel(sel) {
  const b = await page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, sel);
  if (!b) return false;
  await tap(b[0], b[1]);
  return true;
}

await page.goto(`${base}/`, { waitUntil: 'networkidle0' });
await slowCss();
await page.evaluate(async () => { window.__ai = await import('/src/engine/ai.ts'); });
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, everyNthFrame: 3 }); // ~65 fps of content time at K=0.3
mark('title');
await page.mouse.move(mx, my);
await sleepC(2600);
await tapSel('.b-play');
mark('play');
await slowCss();

// play one hand by real clicks: AI picks the discard, the script clicks it; claims and wins are clicked too
let claims = 0, discards = 0, draws = 0, arranged = -1;
const PHONE_TURNS = 5;
/** Plays my seat by hand until the hand ends (returns 'result') or stop() says so (returns 'stop'). */
async function play(stop = () => false) {
const tStart = Date.now();
while (Date.now() - tStart < 40 * 60 * 1000) {
  if (stop()) return 'stop';
  const st = await page.evaluate(() => {
    const tt = window.__tt;
    if (document.querySelector('#modal.open .panel.result')) return { result: true };
    const acts = [...document.querySelectorAll('.actionbar .act')].map((b) => b.dataset.a);
    if (acts.length) return { acts };
    if (tt.ui.drawId != null) return { draw: tt.ui.drawId };
    if (!tt.ui.canDiscard) return { wait: true };
    const tl = window.__ai.chooseDiscard(tt.game, 0, 'hard');
    return { id: tl.id, order: [...(tt.ui.order || [])], last: tt.game.players[0].hand.at(-1)?.id };
  });
  if (st.result) return 'result';
  if (phone && discards >= PHONE_TURNS) return 'stop';
  if (st.acts) {
    const pick = ['win', 'tsumo', 'pung', 'kong'].find((a) => st.acts.includes(a)) || (st.acts.includes('chow') && claims < 1 ? 'chow' : null) || (st.acts.includes('pass') ? 'pass' : null);
    if (!pick) { await sleepC(120); continue; }
    await sleepC(500);
    await tapSel(`.actionbar .act[data-a="${pick}"]`);
    if (pick !== 'pass') { claims++; mark('claim ' + pick); }
    await sleepC(300);
    continue;
  }
  if (st.wait) { await sleepC(100); continue; }
  if (st.draw != null) {
    // draw by hand: tap the glowing wall tile, or pull it towards the hand every third turn
    await sleepC(350);
    const p = await pos(st.draw);
    if (p) { if (draws % 3 === 2) await drag(p[0], p[1], p[0], p[1] + 110, 420); else await tap(p[0], p[1]); draws++; mark('draw'); }
    await sleepC(250);
    continue;
  }
  await sleepC(450);
  // arrange: every third turn drag a hand tile three places to the right
  if (discards % 3 === 1 && st.order.length > 6 && arranged < discards) {
    arranged = discards;
    const id = st.order[0], a = await pos(id), b = await pos(st.order[3]);
    if (a && b) { await drag(a[0], a[1], b[0] + 6, a[1] - 4, 520); mark('arrange'); await sleepC(400); }
  }
  // discard: tap twice (select, confirm), or flick the tile up every third time
  if (discards % 3 === 2) {
    const p = await pos(st.id);
    if (p) { await drag(p[0], p[1], p[0] + 4, p[1] - h * 0.3, 240); mark('flick'); }
    await sleepC(300);
    if (await page.evaluate((id) => !window.__tt.game.players[0].hand.some((t) => t.id === id), st.id)) { discards++; continue; }
  }
  for (let tries = 0; tries < 3; tries++) {
    const pt = await page.evaluate((id) => window.__tt.table.screenOf(id), st.id);
    if (!pt) break;
    await tap(pt[0], pt[1]);
    await sleepC(260);
    const gone = await page.evaluate((id) => !window.__tt.game.players[0].hand.some((t) => t.id === id), st.id);
    if (gone) { discards++; break; }
  }
  await sleepC(200);
}
return 'stop';
}
await play();
mark('result');
if (phone) { await sleepC(1500); await finish(); }
await sleepC(3800);
await tapSel('#modal.open .panel.result .go');
mark('next hand');
await slowCss();
// auto-table cycle, then the new deal settles
const tN = Date.now();
while (Date.now() - tN < 120000 / K) {
  const ok = await page.evaluate(() => window.__tt.ui.canDiscard || window.__tt.ui.drawId != null || document.querySelector('.actionbar .act'));
  if (ok) break;
  await sleepC(150);
}
mark('dealt');
await sleepC(1500);
// no claim in the first hand: keep playing this one until I claim a tile
if (!claims) { const c0 = claims; await play(() => claims > c0); await sleepC(1200); }
// view switch: Seat to Top and back
await tapSel('.hb-view');
mark('view top');
await sleepC(2600);
await tapSel('.hb-view');
mark('view seat');
await sleepC(2600);
// customizer from the pause menu: presets and table designs
await tapSel('.hb-menu');
await sleepC(700);
await slowCss();
await tapSel('#modal.open .cust');
await sleepC(900);
await slowCss();
mark('customizer');
for (const p of phone ? ['moongarden', 'bamboo'] : ['bamboo', 'teahouse', 'moongarden']) {
  await tapSel(`#modal.open .preset[data-p="${p}"]`);
  await sleepC(1600);
}
for (const c of phone ? ['blossom'] : ['blossom', 'waves']) {
  await page.evaluate((c) => document.querySelector(`#modal.open [data-cloth="${c}"]`)?.scrollIntoView({ block: 'center' }), c);
  await sleepC(400);
  await tapSel(`#modal.open [data-cloth="${c}"]`);
  await sleepC(1600);
}
// back to the table with the new look
await tapSel('#modal.open .x');
await sleepC(700);
await page.evaluate(() => { const r = document.querySelector('#modal.open .resume'); if (r) r.click(); });
await sleepC(2500);
await finish();
async function finish() {
  mark('end');
  await cdp.send('Page.stopScreencast');
  await new Promise((r) => setTimeout(r, 500));
  fs.writeFileSync(`${out}/frames.json`, JSON.stringify({ K, frames, marks, w, h, dpr }));
  console.log(JSON.stringify({ frames: frames.length, claims, discards, draws, errors }));
  await browser.close();
  process.exit(0);
}
