// Online room between a browser host (headless Chrome, muted) and an app guest (Electron or the Android WebView,
// reached over CDP). Checks: join by code, both seats filled, guest mic (real getUserMedia in the app), game starts on both.
// usage: node tools/roomtest.mjs <webBase> <guestCdpUrl> [guestShot.png]
import puppeteer from 'puppeteer-core';
const [base, guestUrl, shot] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = {};
const host = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
const hp = await host.newPage();
await hp.setViewport({ width: 900, height: 640 });
await hp.evaluateOnNewDocument(() => localStorage.setItem('teaandtiles.v1', JSON.stringify({ seenIntro: true })));
await hp.goto(`${base}/?gl=0`, { waitUntil: 'networkidle0' });
await hp.click('.b-friends'); await sleep(400);
await hp.type('#modal .in-name', 'Host');
await hp.click('#modal .b-create');
await hp.waitForSelector('#modal .panel.lobby', { timeout: 30000 });
const code = await hp.evaluate(() => [...document.querySelectorAll('.lobby .code b')].map((b) => b.textContent).join(''));
out.code = code;

const guest = await puppeteer.connect({ browserURL: guestUrl, defaultViewport: null });
const pages = await guest.pages();
const gp = pages.find((p) => /app:\/\/|localhost/.test(p.url())) ?? pages[0];
out.guestUrl = gp.url();
await gp.evaluate(() => document.querySelector('#modal [data-close]')?.click());
await sleep(300);
await gp.evaluate(() => document.querySelector('.b-friends').click()); await sleep(600);
await gp.evaluate((c) => {
  const n = document.querySelector('#modal .in-name'); n.value = 'App guest'; n.dispatchEvent(new Event('input'));
  const i = document.querySelector('#modal .in-code'); i.value = c; i.dispatchEvent(new Event('input'));
  document.querySelector('#modal .b-join').click();
}, code);
await gp.waitForSelector('#modal .panel.lobby', { timeout: 40000 });
await hp.waitForFunction(() => document.querySelectorAll('.lobby .seat:not(.open)').length >= 2, { timeout: 30000 });
out.seats = await hp.evaluate(() => [...document.querySelectorAll('.lobby .seat .nm')].map((n) => n.textContent.trim()));
// the guest taps the mic: the app asks the OS (Android: RECORD_AUDIO) and the WebView grants it
// (NOMIC=1 for the Mac app: a real mic request there would pop the macOS permission dialog)
if (!process.env.NOMIC) { await gp.evaluate(() => document.querySelector('#modal .b-mic').click()); await sleep(4000); }
out.guestMic = await gp.evaluate(() => document.querySelector('#modal .b-mic')?.classList.contains('on'));
out.hostSeesMic = await hp.evaluate(() => document.querySelectorAll('.lobby .mi.on').length);
if (shot) await gp.screenshot({ path: shot.replace('.png', '_lobby.png') });
console.log(JSON.stringify(out));
await hp.click('#modal .b-start');
await gp.waitForFunction(() => document.body.classList.contains('ingame'), { timeout: 60000 }).catch(async () => {
  out.guestStuck = await gp.evaluate(() => ({ modal: document.querySelector('#modal .panel')?.className, body: document.body.className }));
});
await sleep(6000);
out.guestInGame = await gp.evaluate(() => document.body.classList.contains('ingame') && document.querySelectorAll('.badge').length);
if (shot) await gp.screenshot({ path: shot });
console.log(JSON.stringify(out));
await host.close();
guest.disconnect();
