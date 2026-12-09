// Headless (muted): no seated friend may be drawn over the table (rail, walls, hands, props) in Seat view.
// Renders the same frame with and without the friends; any pixel where the table is drawn and the friends change it
// is a friend in front of the table. Idle and happy poses, every size and preset. Writes a red-marked image per fail.
// usage: node tools/castocclusion.mjs <base> <outDir> [presets]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [base, out, th = 'teahouse,moongarden,bamboo,sakura,midnight,persimmon,lagoon,plum'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const sizes = (process.env.SIZES || '1000x450,844x390,740x360,1280x720,1920x1080,1366x768,1024x768,2560x1080').split(',').map((s) => s.split('x').map(Number));
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--mute-audio', '--hide-scrollbars'] });
let fails = 0;
for (const theme of th.split(',')) for (const [w, h] of sizes) {
  const page = await browser.newPage();
  const mobile = Math.min(w, h) < 500;
  await page.setViewport({ width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
  await page.evaluateOnNewDocument(() => localStorage.setItem('teaandtiles.v1', JSON.stringify({ seenIntro: true })));
  await page.goto(`${base}/?screen=game&view=seat&speed=fast&theme=${theme}`, { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, +(process.env.WAIT || 7000)));
  const res = [];
  for (const pose of ['idle', 'happy']) {
    const r = await page.evaluate(async (pose) => {
      const t = window.__tt.table;
      if (pose === 'happy') { for (const s of [1, 2, 3]) t.react(s, true); await new Promise((r) => setTimeout(r, 900)); }
      const cv = t.renderer.domElement, W = cv.width, H = cv.height;
      const grab = () => { t.renderer.render(t.scene, t.camera); const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.drawImage(cv, 0, 0); return x.getImageData(0, 0, W, H).data; };
      const sprites = [...t.cast.values()].map((c) => c.sp);
      const vis = sprites.map((s) => s.visible);
      sprites.forEach((s) => { s.visible = false; });
      const A = grab();
      sprites.forEach((s, i) => { s.visible = vis[i]; });
      const B = grab();
      // mark: table pixel (opaque without friends) that the friends change
      const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
      x.drawImage(cv, 0, 0);
      const img = x.getImageData(0, 0, W, H), d = img.data;
      let n = 0;
      for (let i = 0; i < A.length; i += 4) {
        if (A[i + 3] < 250) continue;
        const diff = Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]);
        if (diff > 24) { n++; d[i] = 255; d[i + 1] = 0; d[i + 2] = 0; d[i + 3] = 255; }
      }
      x.putImageData(img, 0, 0);
      return { n, png: n ? c.toDataURL('image/png') : null };
    }, pose);
    res.push(`${pose} ${r.n}`);
    if (r.n > 0) { fails++; fs.writeFileSync(`${out}/over_${theme}_${w}x${h}_${pose}.png`, Buffer.from(r.png.split(',')[1], 'base64')); }
  }
  console.log(`${theme} ${w}x${h}: ${res.join(', ')} px over the table`);
  await page.close();
}
await browser.close();
process.exit(fails ? 1 : 0);
