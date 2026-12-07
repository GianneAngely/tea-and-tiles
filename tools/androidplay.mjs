// Drives the app's WebView (debug build) over CDP: plays one hand (AI on my seat), checks Back = pause and keep-screen-on.
// usage: node tools/androidplay.mjs <outDir>   (needs tools/androidtest.sh first: devtools on :9444)
import puppeteer from 'puppeteer-core';
import { execSync } from 'node:child_process';
const out = process.argv[2];
const ADB = `${process.env.HOME}/Library/Android/sdk/platform-tools/adb`;
const adb = (c) => execSync(`${ADB} ${c}`).toString();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const res = {};
const b = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9444', defaultViewport: null });
const p = (await b.pages())[0];
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.evaluate((u) => { location.href = u; }, 'https://localhost/?screen=game&auto=1&speed=fast'); await sleep(3000);
await sleep(9000);
res.keepScreenOn = /KEEP_SCREEN_ON/.test(adb('shell dumpsys window windows | grep -i "mAttrs\\|fl=" | grep -i teaandtiles -A2 || true') + adb('shell dumpsys window | grep -o "KEEP_SCREEN_ON" | head -1 || true'));
res.view = await p.evaluate(() => ({ w: innerWidth, h: innerHeight, native: document.body.classList.contains('native'), gl: !!document.querySelector('#table canvas') }));
adb(`exec-out screencap -p > ${out}/android_landscape_game.png`);
const t0 = Date.now();
await p.waitForSelector('#modal.open .panel.result', { timeout: 300000 });
res.handSecs = Math.round((Date.now() - t0) / 1000);
await sleep(6000); // the emulator's software GPU shows frames late
adb(`exec-out screencap -p > ${out}/android_landscape_result.png`);
// Back: in a game with no panel it opens the pause menu
await p.evaluate((u) => { location.href = u; }, 'https://localhost/?screen=game'); await sleep(3000);
await sleep(5000);
await p.evaluate(() => document.querySelector('#modal [data-close], #modal .x')?.click());
await sleep(500);
adb('shell input keyevent KEYCODE_BACK');
await sleep(1200);
res.backOpensPause = await p.evaluate(() => !!document.querySelector('#modal.open .panel.menu'));
await sleep(5000);
adb(`exec-out screencap -p > ${out}/android_landscape_pause.png`);
adb('shell input keyevent KEYCODE_BACK');
await sleep(1000);
res.backResumes = await p.evaluate(() => !document.querySelector('#modal.open'));
res.errs = errs;
console.log(JSON.stringify(res));
b.disconnect();
