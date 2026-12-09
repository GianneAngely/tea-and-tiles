// Headless (muted): Seat view at several screen sizes and themes, screenshots after the deal (seated friends framing),
// zoom crops of each friend, and a box check: no badge on the hub, a tile, another badge or a friend's face; each friend's
// badge is the one nearest to them; my badge's score is not covered; no corner HUD button over a friend.
// usage: node tools/seatshots.mjs <base> <outDir> [themes=teahouse,moongarden,...]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [base, out, th = 'teahouse'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--mute-audio', '--hide-scrollbars'] });
const sizes = (process.env.SIZES || '1000x450,844x390,740x360,1280x720,1920x1080,1366x768,1024x768,2560x1080').split(',').map((s) => s.split('x').map(Number));
for (const theme of th.split(',')) for (const [w, h] of sizes) {
  const page = await browser.newPage();
  const mobile = Math.min(w, h) < 500;
  await page.setViewport({ width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
  await page.evaluateOnNewDocument(() => localStorage.setItem('teaandtiles.v1', JSON.stringify({ seenIntro: true })));
  await page.goto(`${base}/?screen=game&view=seat&speed=fast&theme=${theme}`, { waitUntil: 'networkidle0' });
  await sleep(+(process.env.WAIT || 7000));
  await page.screenshot({ path: `${out}/seat_${theme}_${w}x${h}.png` });
  const r = await page.evaluate(() => {
    const t = window.__tt.table, issues = [];
    const box = (el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
    const hit = (a, b, m = 0) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > m && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > m;
    const badges = [0, 1, 2, 3].map((s) => { const b = document.querySelector(`.badge.seat${s}`); const bb = box(b); const c = b.querySelector('.tclock'); if (c) { const cb = box(c); bb[1] = Math.min(bb[1], cb[1]); } return bb; });
    const hub = t.hubBox();
    const tiles = t.tileBoxes().map((b) => [b[0] + 3, b[1] + 3, b[2] - 3, b[3] - 3]);
    const faces = [1, 2, 3].map((s) => { const b = t.castBox(s); return [b[0], b[1], b[2], b[1] + (b[3] - b[1]) * 0.5]; });
    const names = ['you', 'Ollie', 'Suzu', 'Pon'];
    badges.forEach((b, s) => {
      if (hit(b, hub)) issues.push(`${names[s]} badge on the hub`);
      const nt = tiles.filter((x) => hit(b, x, 2)).length;
      if (nt) issues.push(`${names[s]} badge on ${nt} tiles`);
      faces.forEach((f, i) => { if (hit(b, f, 4)) issues.push(`${names[s]} badge on ${names[i + 1]}'s face`); });
      badges.forEach((o, k) => { if (k > s && hit(b, o, 1)) issues.push(`${names[s]} and ${names[k]} badges overlap`); });
      if (b[0] < 0 || b[1] < 0 || b[2] > innerWidth || b[3] > innerHeight) issues.push(`${names[s]} badge off screen`);
    });
    // each friend's badge is nearer to them than any other friend's badge
    [1, 2, 3].forEach((s, i) => {
      const f = t.castBox(s), fc = [(f[0] + f[2]) / 2, (f[1] + f[3]) / 2];
      const d = (b) => Math.hypot((b[0] + b[2]) / 2 - fc[0], (b[1] + b[3]) / 2 - fc[1]);
      if ([1, 2, 3].some((k) => k !== s && d(badges[k]) < d(badges[s]))) issues.push(`${names[s]}'s badge is not the nearest to them`);
    });
    // no badge (or its timer chip) over a helper-strip chip
    const chips = [...document.querySelectorAll('.helper-strip > *')].filter((e) => e.offsetWidth && getComputedStyle(e.parentElement).visibility !== 'hidden').map(box);
    badges.forEach((bb, s) => { if (chips.some((c) => hit(bb, c, 1))) issues.push(`${names[s]} badge on the helper strip ${JSON.stringify([bb.map(Math.round), chips.find((c) => hit(bb, c, 1)).map(Math.round)])}`); });
    // no corner HUD button over any friend
    const hudBtns = [...document.querySelectorAll('#hud .hb-menu, #hud .hb-right .ib')].filter((e) => e.offsetWidth).map(box);
    [1, 2, 3].forEach((s) => { const f = t.castBox(s); if (hudBtns.some((b) => hit(b, f, 0))) issues.push(`HUD button over ${names[s]}`); });
    // my score fully visible (not under the avatar / timer ring)
    const me = document.querySelector('.badge.seat0'), sc = me.querySelector('.sc'), av = me.querySelector('.av');
    if (hit(box(sc), box(av), 2)) issues.push('my score overlaps my avatar');
    return { issues, faces: [1, 2, 3].map((s) => t.castBox(s)) };
  });
  console.log(`${theme} ${w}x${h}: ${r.issues.length ? r.issues.join('; ') : 'ok'}`);
  // zoom crops of each friend (2x their box), to see the lower edge
  for (const [i, f] of r.faces.entries()) {
    const pw = (f[2] - f[0]) * 0.5, ph = (f[3] - f[1]) * 0.45;
    const x = Math.max(0, f[0] - pw), y = Math.max(0, f[1] - ph * 0.3), cw = Math.min(w - x, f[2] - f[0] + pw * 2), ch = Math.min(h - y, f[3] - f[1] + ph);
    if (cw > 4 && ch > 4) await page.screenshot({ path: `${out}/zoom_${['ollie', 'suzu', 'pon'][i]}_${theme}_${w}x${h}.png`, clip: { x, y, width: cw, height: ch } });
  }
  await page.close();
}
await browser.close();
