// Headless (muted): drag hand tiles sideways with a mouse (desktop) and a finger (phone landscape), recorded with the
// CDP screencast; logs how far the dragged tile sits from the pointer each step (should stay ~constant = 1:1 follow).
// usage: node tools/dragtest.mjs <base> <outDir>
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const [base, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--mute-audio', '--hide-scrollbars'] });
for (const [name, w, h, touch] of [['desktop_mouse', 1280, 720, false], ['phone_touch', 1000, 450, true]]) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch });
  await page.evaluateOnNewDocument(() => localStorage.setItem('teaandtiles.v1', JSON.stringify({ seenIntro: true })));
  await page.goto(`${base}/?screen=game&view=seat`, { waitUntil: 'networkidle0' });
  await sleep(9000);
  const cdp = await page.createCDPSession();
  const dir = `${out}/${name}_frames`;
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir);
  const frames = [];
  cdp.on('Page.screencastFrame', async (f) => {
    const n = frames.length;
    frames.push(f.metadata.timestamp);
    fs.writeFileSync(`${dir}/${String(n).padStart(4, '0')}.jpg`, Buffer.from(f.data, 'base64'));
    await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, everyNthFrame: 1 });
  const ids = await page.evaluate(() => window.__tt.ui.order.length ? window.__tt.ui.order : window.__tt.game.players[0].hand.map((t) => t.id));
  const log = [];
  // three drags: tile 2 to the right end, tile 10 to the left, a short wiggle around one slot
  for (const [from, toFrac, dur] of [[2, 0.85, 1400], [10, 0.12, 1400], [5, null, 1600]]) {
    const id = await page.evaluate((i) => (window.__tt.ui.order.length ? window.__tt.ui.order : window.__tt.game.players[0].hand.map((t) => t.id))[i], from);
    const [x0, y0] = await page.evaluate((id) => window.__tt.table.screenOf(id), id);
    const steps = Math.round(dur / 16);
    const path = (i) => {
      const u = i / steps;
      if (toFrac === null) return [x0 + Math.sin(u * Math.PI * 3) * 70, y0 - 4];
      const x1 = w * toFrac;
      return [x0 + (x1 - x0) * (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2), y0 - 6];
    };
    if (touch) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
    else { await page.mouse.move(x0, y0); await page.mouse.down(); }
    for (let i = 1; i <= steps; i++) {
      const [x, y] = path(i);
      if (touch) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
      else await page.mouse.move(x, y);
      await sleep(16);
      if (i % 4 === 0) { const p = await page.evaluate((id) => window.__tt.table.screenOf(id), id); if (p) log.push(Math.round(p[0] - x)); }
    }
    if (touch) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    else await page.mouse.up();
    await sleep(700);
  }
  await cdp.send('Page.stopScreencast');
  await sleep(300);
  // mp4 from the frames at their real timestamps
  const list = frames.map((t, i) => `file '${String(i).padStart(4, '0')}.jpg'\nduration ${Math.max(0.001, (frames[i + 1] ?? t + 0.033) - t).toFixed(4)}`).join('\n');
  fs.writeFileSync(`${dir}/list.txt`, list);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', `${dir}/list.txt`, '-vf', 'fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '23', `${out}/drag_${name}.mp4`]);
  fs.rmSync(dir, { recursive: true, force: true });
  const spread = log.length ? Math.max(...log) - Math.min(...log) : -1;
  console.log(name, 'frames', frames.length, 'tile-minus-pointer px: min', Math.min(...log), 'max', Math.max(...log), 'spread', spread);
  await page.close();
}
await browser.close();
