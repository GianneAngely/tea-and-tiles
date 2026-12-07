// Desktop app test: start the Electron shell hidden + muted, let the AI play my seat until a hand result shows.
// usage: node tools/desktoptest.mjs <electronBinary> <outPng> [appMain]
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
const [bin, out, mainJs] = process.argv.slice(2);
const args = [...(mainJs ? [mainJs] : []), '--remote-debugging-port=9333', ...(process.env.EXTRA ? process.env.EXTRA.split(' ') : [])];
const proc = spawn(bin, args, { env: { ...process.env, TT_HIDDEN: '1', TT_QUERY: process.env.Q ?? '?screen=game&auto=1&speed=fast' }, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
proc.stdout.on('data', (d) => (log += d)); proc.stderr.on('data', (d) => (log += d));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let browser;
for (let i = 0; i < 60 && !browser; i++) { try { browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9333', defaultViewport: null }); } catch { await sleep(500); } }
const [page] = (await browser.pages()).filter((p) => p.url().startsWith('app://'));
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
const info = await page.evaluate(() => ({ url: location.href, ua: navigator.userAgent.match(/Electron\/[\d.]+/)?.[0], gl: !!document.querySelector('#table canvas') }));
const t0 = Date.now();
if (process.env.Q === '') { await sleep(3000); await page.screenshot({ path: out }); console.log(JSON.stringify({ ...info, errs })); proc.kill(); process.exit(0); }
await page.waitForSelector('#modal.open .panel.result', { timeout: 300000 });
const secs = Math.round((Date.now() - t0) / 1000);
await sleep(800);
await page.screenshot({ path: out });
console.log(JSON.stringify({ ...info, handSecs: secs, errs: errs.slice(0, 5) }));
await browser.close().catch(() => {});
proc.kill();
