// Headless (muted): capture frames of an AI-only game for the gameplay GIF.
// usage: node tools/frames.mjs <baseUrl> <outDir> <WxH> <seconds> [query]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [base, outDir, size = '960x540', secs = '12', query = ''] = process.argv.slice(2);
const [w, h] = size.split('x').map(Number);
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new', args: ['--mute-audio', '--hide-scrollbars'],
});
const page = await browser.newPage();
await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
await page.goto(`${base}/?screen=game&auto=1${query}`, { waitUntil: 'networkidle0' });
const t0 = Date.now();
let i = 0;
const times = [];
let endAt = Infinity;
while (Date.now() - t0 < Number(secs) * 1000 && Date.now() < endAt) {
  if (endAt === Infinity && await page.$('#modal.open .panel.result')) endAt = Date.now() + 2500; // stop shortly after the hand result
  const t = Date.now();
  await page.screenshot({ path: `${outDir}/f${String(i).padStart(4, '0')}.png` });
  times.push(t - t0);
  i++;
  const left = 200 - (Date.now() - t);
  if (left > 0) await new Promise((r) => setTimeout(r, left));
}
console.log(JSON.stringify({ frames: i, fps: (i / Number(secs)).toFixed(1) }));
await browser.close();
