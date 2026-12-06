// Headless (muted): play my seat by clicks until a claim comes up, open the claim popover on the discard,
// check it sits inside the view, screenshot. usage: node tools/claimprobe.mjs <base> <outDir>
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [base, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--mute-audio', '--hide-scrollbars'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const issues = [];
for (const [w, h] of [[844, 390], [915, 412], [1000, 450], [740, 360], [390, 844]]) for (const lang of ['en', 'id']) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await page.goto(`${base}/?screen=game&speed=fast&lang=${lang}`, { waitUntil: 'networkidle0' });
  await page.evaluate(async () => { window.__ai = await import('/src/engine/ai.ts'); });
  const tag = `claim_${lang}_${w}x${h}`;
  let ok = false;
  const t0 = Date.now();
  while (Date.now() - t0 < 240000) {
    const st = await page.evaluate(() => {
      const tt = window.__tt;
      if (document.querySelector('#modal.open .panel.result')) return { result: true };
      if (document.querySelector('.actionbar .act[data-a="pung"], .actionbar .act[data-a="chow"], .actionbar .act[data-a="kong"]') && tt.ui.claimId != null) return { claim: tt.ui.claimId };
      if (document.querySelector('.actionbar .act')) return { pass: true };
      if (tt.ui.drawId != null) return { at: tt.table.screenOf(tt.ui.drawId) };
      if (!tt.ui.canDiscard) return { wait: true };
      return { at: tt.table.screenOf(window.__ai.chooseDiscard(tt.game, 0, 'hard').id), twice: true };
    });
    if (st.result) break;
    if (st.claim != null) {
      const p = await page.evaluate((id) => window.__tt.table.screenOf(id), st.claim);
      if (p) await page.mouse.click(p[0], p[1]);
      await sleep(500);
      const bad = await page.evaluate(() => {
        const pop = document.querySelector('.claimpop');
        if (!pop) return ['no popover'];
        const r = pop.getBoundingClientRect(), res = [];
        if (r.top < 0 || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight) res.push('popover off-screen');
        for (const b of pop.querySelectorAll('.act')) { const q = b.getBoundingClientRect(); const hit = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2); if (hit && !b.contains(hit)) res.push('covered ' + b.dataset.a); }
        return res;
      });
      if (bad.length) issues.push(`${tag}: ${bad.join(' | ')}`);
      await page.screenshot({ path: `${out}/${tag}.png` });
      ok = true;
      break;
    }
    if (st.pass) { await page.click('.actionbar .act[data-a="pass"]').catch(() => {}); await sleep(200); continue; }
    if (st.wait || !st.at) { await sleep(150); continue; }
    await page.mouse.click(st.at[0], st.at[1]);
    if (st.twice) { await sleep(200); await page.mouse.click(st.at[0], st.at[1]); }
    await sleep(300);
  }
  if (!ok) issues.push(`${tag}: no claim this hand`);
  await page.close();
}
console.log(issues.join('\n') || 'no issues');
await browser.close();
