// Headless (muted) online-room test: host + guests in separate browser profiles, through the real PeerJS broker.
// Create, share link + join by typed code, voice links (synthetic mic tone), one full hand with a guest drawing and discarding
// by hand (turn timer ring), no hand leaks, a guest drops (bot takes over), host leaves.
// usage: node tools/online.mjs <base> [guests=2] [outDir=system temp]
import puppeteer from 'puppeteer-core';
import { tmpdir } from 'node:os';
const [base, nArg = '2', out = tmpdir()] = process.argv.slice(2);
const N = Number(nArg);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new',
  args: ['--mute-audio', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const fails = [];
const check = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) fails.push(what); };
async function player(q, url) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 900, height: 640 });
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  await page.evaluateOnNewDocument(() => { localStorage.setItem('teaandtiles.v1', JSON.stringify({ seenIntro: true })); });
  // macOS headless Chrome hangs on getUserMedia even with --use-fake-device-for-media-stream (OS mic permission),
  // so the test mic is a synthetic tone (an oscillator stream with a real audio track)
  await page.evaluateOnNewDocument(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ac = new AudioContext();
      const o = ac.createOscillator(), gn = ac.createGain(), d = ac.createMediaStreamDestination();
      o.frequency.value = 330; gn.gain.value = 0.6; o.connect(gn).connect(d); o.start();
      return d.stream;
    };
    // share button: no OS share sheet, the link lands in a fake clipboard the test can read
    Object.defineProperty(navigator, 'share', { value: undefined });
    navigator.clipboard.writeText = async (t) => { window.__copied = t; };
  });
  await page.goto(url ?? `${base}/?auto=1&speed=fast&gl=0${q}`, { waitUntil: 'networkidle0' });
  return { ctx, page };
}
const until = async (page, fn, ms = 20000, arg) => { await page.waitForFunction(fn, { timeout: ms, polling: 200 }, arg); };

// host creates
const host = await player('');
await host.page.evaluate(() => window.__tt.openFriends());
await host.page.type('.in-name', 'Mei');
await host.page.click('.b-create');
await until(host.page, () => window.__tt.room?.code && document.querySelector('.lobby'));
const code = await host.page.evaluate(() => window.__tt.room.code);
check(/^[A-Z2-9]{5,6}$/.test(code), `room code ${code}`);

// the share button gives a link with the code
await host.page.click('.lobby .b-share');
await sleep(300);
const link = (await host.page.evaluate(() => window.__copied || "")).match(/https?:\/\/\S+/)?.[0] ?? "";
check(link.includes(`room=${code}`), `share link ${link}`);
// guest 1 plays by hand in the 3D table and joins by typing the code; the others open the shared link
const guests = [];
for (let i = 0; i < N; i++) {
  const manual = i === 0;
  const u = new URL(link); u.searchParams.set('speed', 'fast');
  if (manual) u.searchParams.delete('room'); else { u.searchParams.set('auto', '1'); u.searchParams.set('gl', '0'); }
  const g = await player('', `${base}/${u.search}`);
  if (manual) {
    await g.page.evaluate(() => window.__tt.openFriends());
    await g.page.type('.in-code', code.toLowerCase());
  } else {
    const pre = await g.page.$eval('.in-code', (e) => e.value);
    check(pre === code, `guest ${i + 1} code prefilled from the shared link`);
  }
  await g.page.type('.in-name', `Friend${i + 1}`);
  await g.page.click('.b-join');
  await until(g.page, () => document.querySelector('.lobby') && window.__tt.room?.me > 0);
  guests.push(g);
}
await until(host.page, (n) => window.__tt.room.seats.filter((s) => s.peer).length === n + 1, 10000, N);
const lobbyNames = await guests[0].page.$$eval('.lobby .seat .nm', (els) => els.map((e) => e.textContent.trim()));
check(lobbyNames[0] === 'Mei' && lobbyNames.slice(1, N + 1).every((n, i) => n.startsWith(`Friend${i + 1}`)), `lobby shows names: ${lobbyNames.join(' | ')}`);

// voice: everyone turns the fake mic on
for (const p of [host, ...guests]) { await p.page.click('.lobby .b-mic'); await sleep(400); }
try {
  for (const p of [host, ...guests]) await until(p.page, (n) => window.__tt.room.remoteAudio >= n, 20000, N);
  check(true, `voice: each player receives ${N} remote audio streams`);
} catch {
  const got = await Promise.all([host, ...guests].map((p) => p.page.evaluate(() => window.__tt.room.remoteAudio)));
  check(false, `voice links ${got.join(',')}`);
}
try {
  await until(host.page, (n) => window.__tt.room.speaking.size >= n, 8000, N);
  check(true, 'speaking glow: host hears every guest talking');
} catch { check(false, 'speaking glow ' + (await host.page.evaluate(() => window.__tt.room.speaking.size))); }
const micShown = await host.page.$$eval('.lobby .mi.on', (e) => e.length);
check(micShown === N + 1, `mic indicators on in lobby (${micShown})`);
await host.page.screenshot({ path: `${out}/lobby_host.png` });

// start: empty seats become bots
await host.page.click('.b-start');
for (const [i, g] of guests.entries()) {
  try { await until(g.page, () => document.body.classList.contains('ingame') && window.__tt.game, 30000); }
  catch (e) { console.log('guest', i + 1, await g.page.evaluate(() => [document.body.className, document.querySelector('#modal.open')?.innerText?.slice(0, 200), !!window.__tt.game]), g.page.errors.slice(0, 3)); throw e; }
}

// privacy sampler on every guest: other hands and the wall must stay blank until the hand is revealed
const sample = () => {
  const g = window.__tt.game, ui = window.__tt.ui;
  if (!g || ui.reveal) return { ok: true, n: 0 };
  let bad = 0, n = 0;
  for (let i = 1; i < 4; i++) for (const tl of g.players[i].hand) { n++; if (tl.k !== 33) bad++; }
  for (const tl of g.wall) { n++; if (tl.k !== 33) bad++; }
  return { ok: bad === 0, n, bad };
};
let samples = 0, leaks = 0, idSame = 0, idTotal = 0;
const sampler = setInterval(async () => {
  for (const g of guests) {
    try {
      const r = await g.page.evaluate(sample);
      if (r.n) samples++;
      if (!r.ok) leaks++;
    } catch { /* page closed */ }
  }
}, 300);
// ids are shuffled per hand: guest's own tile ids must not equal the host's real ids
await sleep(4000);
{
  const seat = await guests[0].page.evaluate(() => window.__tt.room.me);
  const real = await host.page.evaluate((s) => window.__tt.game.players[s].hand.map((t) => t.id + ':' + t.k), seat);
  const mine = await guests[0].page.evaluate(() => window.__tt.game.players[0].hand.map((t) => t.id + ':' + t.k));
  const realK = real.map((x) => x.split(':')[1]).sort().join(), mineK = mine.map((x) => x.split(':')[1]).sort().join();
  check(realK === mineK, 'guest sees its own hand (same kinds as host truth)');
  idTotal = mine.length; idSame = mine.filter((x) => real.includes(x)).length;
  check(idSame < idTotal / 2, `tile ids are remapped (${idSame}/${idTotal} equal)`);
  // dice: the host rolls, every guest shows the same two values and the same dealer (seen from its own seat)
  const hd = await host.page.evaluate(() => ({ d: window.__tt.game.dice, dealer: window.__tt.game.dealer }));
  for (const [i, g] of guests.entries()) {
    const gd = await g.page.evaluate(() => ({ d: window.__tt.game.dice, dealer: window.__tt.game.dealer, me: window.__tt.room.me }));
    check(gd.d.join() === hd.d.join() && gd.dealer === (hd.dealer - gd.me + 4) % 4, `guest ${i + 1} dice ${gd.d.join('+')} and dealer match the host (${hd.d.join('+')})`);
  }
  const voiceBadge = await host.page.$$eval('.badge.mic', (e) => e.length);
  check(voiceBadge >= N + 1, `mic badges in game (${voiceBadge})`);
}

// guest 1 plays by hand: tap the glowing wall tile to draw, flick a tile to discard, pass on claims
const hand = { draws: 0, discards: 0, passes: 0, timer: 0, stop: false };
const manual = guests[0].page;
const handLoop = (async () => {
  while (!hand.stop) {
    let s;
    try { s = await manual.evaluate(() => { const u = window.__tt.ui, g = window.__tt.game; return g && { d: u.drawId, can: u.canDiscard, claim: u.claimId, timer: u.timer?.seat === 0 && !!document.querySelector('.badge.seat0 .tclock'), res: !!document.querySelector('#modal.open .result'), last: g.players[0].hand.at(-1)?.id }; }); } catch { break; }
    if (!s || s.res) { await sleep(200); continue; }
    if (s.timer && (s.d != null || s.can || s.claim != null)) hand.timer++;
    await sleep(350); // a human-ish pause, well inside the 20 s turn timer
    if (s.d != null) { await manual.evaluate((id) => window.__tt.table.onTileClick(id), s.d); hand.draws++; }
    else if (s.claim != null) { await manual.evaluate(() => document.querySelector('.actionbar .act.pass')?.click()); hand.passes++; }
    else if (s.can && s.last != null) { await manual.evaluate((id) => window.__tt.table.onFlick(id), s.last); hand.discards++; }
    await sleep(150);
  }
})();

// play the first hand to the end on every screen
const clickGo = async (p) => p.page.evaluate(() => { const b = document.querySelector('#modal.open .result .go'); if (b) { b.click(); return true; } return false; });
const waitResult = async (p, ms) => until(p.page, () => !!document.querySelector('#modal.open .result'), ms);
await Promise.all([host, ...guests].map((p) => waitResult(p, 240000)));
const scores = await Promise.all([host, ...guests].map((p) => p.page.evaluate(() => ({ me: window.__tt.room.me, s: window.__tt.game.players.map((x) => x.score) }))));
const truth = scores[0].s;
const same = scores.slice(1).every(({ me, s }) => s.every((v, i) => v === truth[(i + me) % 4]));
check(same, `hand 1 finished, scores agree on all screens (${truth.join('/')})`);
check(leaks === 0 && samples > 20, `no hand leaks (${samples} samples, ${leaks} leaks)`);
check(hand.draws >= 3 && hand.discards >= 3, `guest drew and discarded by hand (${hand.draws} draws, ${hand.discards} discards, ${hand.passes} passes)`);
check(hand.timer > 0, `turn timer ring + seconds shown on the guest's turn (${hand.timer} polls)`);
await guests[0].page.screenshot({ path: `${out}/guest_result.png` });

// a guest drops: their seat turns into a bot, the hand goes on
const leaver = guests.pop();
const leaverSeat = await leaver.page.evaluate(() => window.__tt.room.me);
await leaver.ctx.close();
await until(host.page, (s) => window.__tt.room.seats[s].bot === true, 15000, leaverSeat);
check(true, `guest seat ${leaverSeat} dropped and became a bot`);
for (const p of [host, ...guests]) await clickGo(p);
await Promise.all([host, ...guests].map((p) => waitResult(p, 240000)));
check(true, 'hand 2 finished with a bot in the dropped seat');
const nm = await guests[0].page.evaluate(() => window.__tt.ui.names);
check(nm.some((n) => /bot/.test(n)), `names show the bot: ${nm.join(' | ')}`);
clearInterval(sampler);
check(leaks === 0, `still no leaks (${samples} samples)`);

hand.stop = true; await handLoop;
// host leaves: guests get back to the title with a note
await host.ctx.close();
for (const g of guests) await until(g.page, () => document.querySelector('#screen.title') && !window.__tt.room, 15000);
check(true, 'host left: guests are back on the title screen');
const errs = guests.flatMap((g) => g.page.errors).concat(host.page.errors).filter((e) => !/Lost connection|Could not connect|ERR_|favicon/i.test(e));
check(errs.length === 0, `no page errors ${errs.slice(0, 3).join(' / ')}`);
await browser.close();
console.log(JSON.stringify({ fails }));
process.exit(fails.length ? 1 : 0);
