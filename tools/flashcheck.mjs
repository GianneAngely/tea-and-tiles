// Headless (muted): "nothing blinks". Pages through How to play, switches tabs, opens settings / customizer / pause
// sub-panels and flips the title language, sampling every frame for 0.6 s after each step: the panel (and the title
// logo) must stay fully opaque. Records the How to play paging as an MP4.
// usage: node tools/flashcheck.mjs <base> <outDir>
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const [base, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--mute-audio', '--hide-scrollbars'] });
const page = await browser.newPage();
await page.setViewport({ width: 1000, height: 450, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.evaluateOnNewDocument(() => localStorage.setItem('teaandtiles.v1', JSON.stringify({ seenIntro: true })));
await page.goto(base + '/', { waitUntil: 'networkidle0' });
await sleep(1500);
const results = [];
// click, then watch the panel / logo opacity frame by frame
async function step(name, sel, watch = '#modal .panel') {
  const min = await page.evaluate(async (sel, watch) => {
    document.querySelector(sel).click();
    let m = 1, frames = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < 600) {
      await new Promise((r) => requestAnimationFrame(r));
      const el = document.querySelector(watch);
      if (el) { let o = 1; for (let e = el; e && e !== document.body; e = e.parentElement) o *= +getComputedStyle(e).opacity; m = Math.min(m, o); frames++; }
    }
    return { m: +m.toFixed(3), frames };
  }, sel, watch);
  results.push({ step: name, minOpacity: min.m, frames: min.frames });
}
// MP4 of the How to play paging
const cdp = await page.createCDPSession();
const dir = `${out}/howto_frames`;
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
const ts = [];
cdp.on('Page.screencastFrame', async (f) => {
  fs.writeFileSync(`${dir}/${String(ts.length).padStart(4, '0')}.jpg`, Buffer.from(f.data, 'base64'));
  ts.push(f.metadata.timestamp);
  await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
});
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85 });
await step('open How to play', '.b-how');
for (let i = 1; i <= 4; i++) await step(`How to play: Next (page ${i + 1})`, '#modal .next');
for (let i = 1; i <= 2; i++) await step(`How to play: Prev`, '#modal .prev');
await step('tab: Tile guide', '#modal [data-tab="tiles"]');
await step('tab: Fan table', '#modal [data-tab="fan"]');
await step('tab: Rules', '#modal [data-tab="rules"]');
await cdp.send('Page.stopScreencast');
await sleep(200);
fs.writeFileSync(`${dir}/list.txt`, ts.map((t, i) => `file '${String(i).padStart(4, '0')}.jpg'\nduration ${Math.max(0.001, (ts[i + 1] ?? t + 0.033) - t).toFixed(4)}`).join('\n'));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', `${dir}/list.txt`, '-vf', 'fps=30,scale=1000:-2', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '23', `${out}/howto_paging.mp4`]);
fs.rmSync(dir, { recursive: true, force: true });
await page.evaluate(() => document.querySelector('#modal [data-close]').click());
await sleep(400);
await step('open Settings', '.b-set');
await step('Settings: change a toggle', '#modal .seg button:not(.on)');
await page.evaluate(() => document.querySelector('#modal [data-close]').click());
await sleep(400);
await step('open Customize', '.b-cust');
await step('Customize: pick a preset', '#modal .preset:not(.on):not(.locked)');
await page.evaluate(() => document.querySelector('#modal [data-close]').click());
await sleep(400);
await step('title: language ID', '.title-top .lang button:not(.on)', '.title-card .logo');
await step('title: language EN', '.title-top .lang button:not(.on)', '.title-card .menu-btns');
// in a game: pause menu and its sub-panels
await page.goto(base + '/?screen=game&speed=fast', { waitUntil: 'networkidle0' });
await sleep(5000);
await step('game: open pause', '.hb-menu');
await step('pause: How to play', '#modal .howto');
await step('How to play (from pause): Next', '#modal .next');
await step('How to play: Done/close back to pause', '#modal [data-close]');
await step('pause: Settings', '#modal .sett');
for (const r of results) console.log(`${r.minOpacity === 1 ? 'ok  ' : 'FAIL'} ${r.step}: min opacity ${r.minOpacity} over ${r.frames} frames`);
fs.writeFileSync(`${out}/flashcheck.json`, JSON.stringify(results, null, 1));
await browser.close();
process.exit(results.every((r) => r.minOpacity === 1) ? 0 : 1);
