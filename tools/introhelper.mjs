// Headless (muted): the helper strip must stay empty during the walls-rising intro, until the hand is dealt.
// Samples .helper-text every 50 ms from load; fails if it shows text before the dice bubble appears.
// usage: node tools/introhelper.mjs <base> [sizes]
import puppeteer from 'puppeteer-core';
const [base, sz = '1000x450,844x390,740x360,1280x720,1920x1080,1366x768,1024x768,2560x1080'] = process.argv.slice(2);
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--mute-audio'] });
let bad = 0;
for (const [w, h] of sz.split(',').map((s) => s.split('x').map(Number))) {
  const page = await browser.newPage();
  const mobile = Math.min(w, h) < 500;
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('teaandtiles.v1', JSON.stringify({ seenIntro: true }));
    window.__log = []; let last = null; const t0 = performance.now();
    setInterval(() => {
      const el = document.querySelector('.helper-text'); const txt = el ? el.textContent.trim() : null;
      const bub = !!document.querySelector('.bubble');
      const key = `${txt}|${bub}`;
      if (key !== last) { last = key; window.__log.push({ ms: Math.round(performance.now() - t0), txt, bub }); }
    }, 50);
  });
  await page.goto(`${base}/?screen=game&view=seat`, { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 9000));
  const log = await page.evaluate(() => window.__log);
  const firstBub = log.find((e) => e.bub)?.ms ?? Infinity;
  const early = log.filter((e) => e.ms < firstBub && e.txt);
  if (early.length || firstBub === Infinity) bad++;
  console.log(`${w}x${h}: ${early.length ? 'TEXT BEFORE DEAL: ' + JSON.stringify(early[0].txt) : firstBub === Infinity ? 'no dice bubble seen' : 'ok'} | ${log.map((e) => `${e.ms}ms ${e.bub ? '[dice] ' : ''}"${(e.txt ?? '').slice(0, 30)}"`).join(' > ')}`);
  await page.close();
}
await browser.close();
process.exit(bad ? 1 : 0);
