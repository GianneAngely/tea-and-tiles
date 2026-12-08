// Headless (muted): record the start of a hand (walls rise, dice roll in the centre dome, "Dice n: ... start" caption, deal)
// as an MP4, plus a close-up still of the settled dice. usage: node tools/dicerec.mjs <base> <outDir> [WxH] [view]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const [base, out, size = '1000x450', view = 'seat'] = process.argv.slice(2);
const [w, h] = size.split('x').map(Number);
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--mute-audio', '--hide-scrollbars'] });
const page = await browser.newPage();
const mobile = Math.min(w, h) < 500;
await page.setViewport({ width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
await page.evaluateOnNewDocument(() => localStorage.setItem('teaandtiles.v1', JSON.stringify({ seenIntro: true })));
await page.goto(`${base}/`, { waitUntil: 'networkidle0' });
const cdp = await page.createCDPSession();
const dir = `${out}/dice_frames_${size}`;
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
const ts = [];
cdp.on('Page.screencastFrame', async (f) => {
  fs.writeFileSync(`${dir}/${String(ts.length).padStart(4, '0')}.jpg`, Buffer.from(f.data, 'base64'));
  ts.push(f.metadata.timestamp);
  await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
});
await page.evaluate((v) => { window.__tt.data.settings.view = v; }, view);
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88 });
await page.evaluate(() => window.__tt.newGame());
let caption = '';
for (let i = 0; i < 40 && !caption; i++) { await sleep(200); caption = await page.evaluate(() => document.querySelector('.bubble span')?.textContent ?? ''); }
await sleep(3500);
await cdp.send('Page.stopScreencast');
await sleep(200);
const info = await page.evaluate(() => ({ dice: window.__tt.game.dice, dealer: window.__tt.game.dealer }));
await page.screenshot({ path: `${out}/dice_${size}_settled.png` });
fs.writeFileSync(`${dir}/list.txt`, ts.map((t, i) => `file '${String(i).padStart(4, '0')}.jpg'\nduration ${Math.max(0.001, (ts[i + 1] ?? t + 0.033) - t).toFixed(4)}`).join('\n'));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', `${dir}/list.txt`, '-vf', 'fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '22', `${out}/dice_roll_${size}.mp4`]);
fs.rmSync(dir, { recursive: true, force: true });
console.log(JSON.stringify({ size, frames: ts.length, caption, ...info }));
await browser.close();
