import '@fontsource/fraunces/latin-600.css';
import '@fontsource/fraunces/latin-800.css';
import '@fontsource/nunito/latin-500.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import './style.css';

import { chooseDiscard, makeAI } from './engine/ai';
import { Game, type ClaimChoice, type ClaimOptions, type HandResult, type SelfAction, type SelfOptions } from './engine/game';
import { shanten, waits } from './engine/hand';
import { playHand, type Agent, type GameEvent } from './engine/loop';
import { hashString, toCounts, type Tile } from './engine/tiles';
import { backSwatchSVG, clothSwatch } from './render/tableTex';
import { BACK_PATTERNS, spriteMarkup } from './render/tileArt';
import { playMusic, rumble, setBackground, setVolumes, sfx, unlockAudio } from './ui/audio';
import { $, $$, esc, h, mini, wait } from './ui/dom';
import { getLang, setLang, t, type Key } from './ui/i18n';
import { AWARD_TILE, AWARDS, load, reset, save, todayKey, type AwardId, type Data, type SavedGame } from './ui/store';
import { STRIP_H, Table, type UIState } from './ui/table';
import { Table3D, webglAvailable, type View as CamView } from './ui/table3d';
import { moveTile, sortedOrder, syncOrder } from './ui/handOrder';
import { cleanCode, Room } from './net/room';
import { applyView, eventFor, IdMap, resultFor, viewFor, type View } from './net/view';
import { exitApp, initNative, isAndroid, registerSW, setAwake } from './native';
import { applyTheme, BACK_SWATCHES, CLOTH_PATTERNS, FACE_SWATCHES, FELT_SWATCHES, PRESETS, SCENES, type Theme } from './ui/theme';

// ---------------------------------------------------------------- state
const Q = new URLSearchParams(location.search);
let data: Data = load();
setLang(data.settings.lang);
const use3D = webglAvailable() && Q.get('gl') !== '0';
const table: Table | Table3D = use3D ? new Table3D($('#table')) : new Table($('#table'));
table.setQuality(data.settings.quality);
const hud = $('#hud');
const screen = $('#screen');
const modal = $('#modal');

const AVATARS = ['art/av_you.webp', 'art/av_ollie.webp', 'art/av_suzu.webp', 'art/av_pon.webp'];
const botNames = () => [t('you'), t('ai1'), t('ai2'), t('ai3')];
/** online: one room at a time; names per local seat (0 = me) */
let room: Room | null = null;
let onlineSeats: number[] = [0, 1, 2, 3]; // local seat -> real seat
const names = () => {
  if (!room) return botNames();
  return onlineSeats.map((real, i) => {
    const s = room!.seats[real];
    if (i === 0) return t('you');
    if (s?.peer) return esc(s.name);
    return botNames()[real] + (s?.bot ? ` · ${t('botTag')}` : '');
  });
};

const ui: UIState = {
  selected: null, canDiscard: false, glow: new Set(), hintId: null, reveal: false, winner: null, winTileId: null,
  labels: data.settings.labels, turn: null, names: names(), avatars: AVATARS, dealerSeat: 0,
  order: [], drawId: null, claimId: null, timer: null,
};

let game: Game | null = null;
let session = 0;
let paused = false;
let resumeWaiters: (() => void)[] = [];
class Abort extends Error {}
let daily: { key: string; goal: DailyGoal; hands: number; done: boolean } | null = null;
let pendingHuman: { reject: (e: Error) => void } | null = null;

type DailyGoal = 'win' | 'tsumo' | 'fan3' | 'dragon' | 'concealed';
const DAILY_GOALS: DailyGoal[] = ['win', 'tsumo', 'fan3', 'dragon', 'concealed'];

const speed = () => ({ slow: 1.4, normal: 1, fast: 0.6 })[data.settings.speed];
const persist = () => save(data);

// ---------------------------------------------------------------- boot
function injectSprite() {
  document.getElementById('tile-sprite')?.remove();
  const el = h(spriteMarkup(data.theme.pattern));
  el.id = 'tile-sprite';
  document.body.prepend(el);
}

function applyLook() {
  applyTheme(data.theme);
  injectSprite();
  const sc = $('#scene');
  sc.dataset.scene = data.theme.scene;
  table.applyTheme(data.theme);
  document.body.classList.toggle('labels', data.settings.labels);
}

/** Camera for the 3D table: the player's choice, or Seat view in landscape and Top view in portrait. */
function wantView(): CamView {
  const v = data.settings.view ?? 'auto';
  if (v === 'seat' || v === 'top') return v;
  return innerWidth / innerHeight > 1.12 ? 'seat' : 'top';
}

function layout() {
  const W = window.innerWidth, H = window.innerHeight;
  if (table instanceof Table3D) table.view = wantView();
  table.resize(W, H);
  document.documentElement.style.setProperty('--vh', `${H}px`);
  if (game) table.render(game, ui);
}

window.addEventListener('resize', () => { layout(); positionHud(); });
document.addEventListener('pointerdown', () => unlockAudio(), { once: true });
document.addEventListener('keydown', () => unlockAudio(), { once: true });

// ---------------------------------------------------------------- helpers
// toasts show one at a time so they never pile up over a panel
const toastQueue: string[] = [];
function toast(html: string, cls = '') {
  toastQueue.push(`<div class="toast ${cls}">${html}</div>`);
  if (toastQueue.length === 1) nextToast();
}
function nextToast() {
  if (!toastQueue.length) return;
  // short screens: a result panel fills the view, so hold toasts until it closes
  if (innerHeight < 520 && document.querySelector('#modal.open .panel.result, #modal.open .panel.gameover')) { setTimeout(nextToast, 400); return; }
  const el = h(toastQueue[0]);
  $('#toasts').appendChild(el);
  setTimeout(() => el.classList.add('out'), 2400);
  setTimeout(() => { el.remove(); toastQueue.shift(); nextToast(); }, 2900);
}

function bubble(seat: number, text: string, cls = '', ms = 1100) {
  // the win banner goes over the table centre so it never hides the winner's flipped hand
  const [x, y] = cls === 'big' ? table.centerPoint() : table.seatPoint(seat);
  const el = h(`<div class="bubble ${cls}" style="left:${x}px;top:${y}px"><i class="bav" style="background-image:url(${AVATARS[seat]})"></i><span>${esc(text)}</span></div>`);
  $('#table').appendChild(el);
  setTimeout(() => el.classList.add('out'), ms * speed());
  setTimeout(() => el.remove(), (ms + 400) * speed());
}

function award(id: AwardId) {
  if (data.awards.includes(id)) return;
  data.awards.push(id);
  persist();
  sfx('award');
  toast(`${mini(AWARD_TILE[id])}<div><small>${t('awardUnlocked')}</small><b>${t(`a_${id}` as Key)}</b></div>`, 'award');
  const p = PRESETS.find((x) => x.unlock === id);
  if (p) setTimeout(() => toast(`<div><small>${t('themeUnlocked')}</small><b>${t(`t_${p.id}` as Key)}</b></div>`, 'award'), 900);
}

function tileName(k: number): string {
  const en = getLang() === 'en';
  if (k < 27) {
    const n = (k % 9) + 1;
    const suit = en ? ['Char', 'Dot', 'Bam'][Math.floor(k / 9)] : ['Kar', 'Bul', 'Bam'][Math.floor(k / 9)];
    return `${n} ${suit}`;
  }
  const hn = en ? ['East', 'South', 'West', 'North', 'Red', 'Green', 'White'] : ['Timur', 'Selatan', 'Barat', 'Utara', 'Merah', 'Hijau', 'Putih'];
  if (k < 34) return hn[k - 27];
  return (en ? 'Flower ' : 'Bunga ') + (k - 33);
}
function tileShort(k: number): string {
  if (k < 27) return `${(k % 9) + 1}${(getLang() === 'en' ? ['C', 'D', 'B'] : ['K', 'B', 'Bb'])[Math.floor(k / 9)]}`;
  if (k < 34) return (getLang() === 'en' ? ['E', 'S', 'W', 'N', 'Red', 'Grn', 'Wht'] : ['T', 'S', 'B', 'U', 'Mrh', 'Hjau', 'Pth'])[k - 27];
  return 'F';
}

function updateLabels() {
  const big = table.L.HW >= 44;
  for (const tl of game?.players[0].hand ?? []) {
    const lbl = table.labelEl(tl.id);
    if (lbl) lbl.textContent = big ? tileName(tl.k) : tileShort(tl.k);
  }
}

// ---------------------------------------------------------------- HUD
function renderHud() {
  if (!game) { hud.innerHTML = ''; return; }
  hud.innerHTML = `
    <button class="ib hb-menu" aria-label="Menu"><svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
    <div class="hb-right">
      ${use3D ? `<button class="ib hb-view" aria-label="${t('viewToggle')}" title="${t((table as Table3D).view === 'seat' ? 'viewTop' : 'viewSeat')}"><svg viewBox="0 0 24 24">${(table as Table3D).view === 'seat' ? '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M4 12h16M12 4v16"/>' : '<path d="M3 17l5-7 4 4 3-3 6 6"/><circle cx="7" cy="7" r="2"/>'}</svg></button>` : ''}
      ${room ? `<button class="ib hb-mic${room.mic ? ' on' : ''}" aria-label="${t('mic')}" aria-pressed="${!!room.mic}">${micSVG(!!room.mic)}</button>` : ''}
      <button class="ib hb-full" aria-label="${t('fullscreen')}"><svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button>
    </div>
    <div class="helper-strip">
      <button class="chip hb-hint" aria-label="${t('hintBtn')}"><svg viewBox="0 0 24 24"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/></svg><span>${t('hintBtn')}</span></button>
      <button class="chip hb-sort" aria-label="${t('sortBtn')}">${SORT_SVG}<span>${t('sortBtn')}</span></button>
      <div class="helper-text"></div>
      <button class="chip hb-helper ${data.settings.helper ? 'on' : ''}" aria-label="${t('helper')}"><svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg><span>${t('helper')}</span></button>
    </div>
    ${daily ? `<div class="daily-pill">${t('daily')} · ${goalText(daily.goal)}</div>` : ''}
    <div class="actionbar"></div>`;
  $('.hb-menu', hud).onclick = () => { sfx('click'); openPause(); };
  $('.hb-full', hud).onclick = () => toggleFullscreen();
  const vb = hud.querySelector<HTMLElement>('.hb-view');
  if (vb) vb.onclick = () => {
    const tb = table as Table3D;
    const next: CamView = tb.view === 'seat' ? 'top' : 'seat';
    data.settings.view = next;
    persist();
    sfx('click');
    tb.setView(next);
    renderHud();
    draw();
  };
  const mic = hud.querySelector<HTMLElement>('.hb-mic');
  if (mic) mic.onclick = () => void toggleMic();
  $('.hb-hint', hud).onclick = () => showHint();
  $('.hb-sort', hud).onclick = () => sortHand();
  $('.hb-helper', hud).onclick = () => {
    data.settings.helper = !data.settings.helper;
    persist();
    $('.hb-helper', hud).classList.toggle('on', data.settings.helper);
    sfx('click');
    updateHelper();
  };
  positionHud();
  updateHelper();
}

function positionHud() {
  if (!game) return;
  const L = table.L;
  const strip = $('.helper-strip', hud);
  if (strip) strip.style.top = `${L.stripY}px`;
  const bar = $('.actionbar', hud);
  const short = L.land && L.H < 500; // phone landscape: bar sits over the helper strip so ponds and center stay visible
  if (bar) bar.style.top = `${short ? L.stripY + 2 : L.land ? L.stripY - STRIP_H - 4 : L.center.b - 66}px`; // portrait: clear the corner badges
  const pill = $('.daily-pill', hud);
  if (pill) pill.style.top = `${L.center.t + (L.land ? 4 : 64)}px`;
}

function toggleFullscreen() {
  sfx('click');
  const d = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
  if (document.fullscreenElement || d.webkitFullscreenElement) (document.exitFullscreen?.() ?? d.webkitExitFullscreen?.());
  else (el.requestFullscreen?.() ?? el.webkitRequestFullscreen?.());
}

function helperFor13(kinds: number[], melds: number): string {
  const c = toCounts(kinds);
  const s = shanten(c, melds);
  if (s === 0) {
    const ws = waits(c, melds);
    const vis = game!.visibleCounts(0);
    return `<span class="ok">${t('waitingFor')}</span>` + ws.map((k) => `<span class="wt">${mini(k)}<i>${Math.max(0, 4 - vis[k])}</i></span>`).join('');
  }
  return `<span>${t('tilesToReady', { n: s })}</span>`;
}

/** true from the start of a deal until the hands are dealt (helper strip stays empty meanwhile) */
let dealing = false;

function updateHelper() {
  const el = $('.helper-text', hud);
  if (!el || !game) return;
  if (dealing) { el.innerHTML = ''; return; }
  $('.hb-hint', hud)?.classList.toggle('dim', !ui.canDiscard);
  const pl = game.players[0];
  if (ui.drawId != null) { el.innerHTML = `<span>${t('drawHint')}</span>`; return; }
  if (!data.settings.helper) {
    el.innerHTML = ui.canDiscard ? `<span>${!data.settings.tapOnce ? t('discardHintConfirm') : t('discardHint')}</span>` : '';
    return;
  }
  const kinds = pl.hand.map((x) => x.k);
  if (pl.hand.length % 3 === 2) {
    const id = ui.selected;
    if (id !== null) {
      const tl = pl.hand.find((x) => x.id === id);
      if (tl) {
        const rest = kinds.slice();
        rest.splice(rest.indexOf(tl.k), 1);
        el.innerHTML = helperFor13(rest, pl.melds.length);
        return;
      }
    }
    el.innerHTML = ui.canDiscard ? `<span>${!data.settings.tapOnce ? t('discardHintConfirm') : t('discardHint')}</span>` : '';
  } else {
    el.innerHTML = helperFor13(kinds, pl.melds.length);
  }
}

function showHint() {
  if (!game || !ui.canDiscard) return;
  sfx('select');
  const tl = chooseDiscard(game, 0, 'hard');
  ui.hintId = tl.id;
  ui.selected = tl.id;
  draw();
}

function voiceState() {
  if (!room) { ui.talk = undefined; return; }
  ui.talk = onlineSeats.map((real) => (room!.speaking.has(real) ? 2 : room!.seats[real]?.mic ? 1 : 0));
}

/** Keep my own arrangement of the hand; Auto sort keeps it sorted (the drawn tile waits at the right end). */
function syncHandOrder() {
  const pl = game!.players[0];
  const drawn = pl.lastDraw && pl.hand.length % 3 === 2 ? pl.lastDraw.id : null;
  const base = data.settings.autoSort ? sortedOrder(pl.hand.filter((x) => x.id !== drawn)) : ui.order ?? [];
  ui.order = syncOrder(base, pl.hand, drawn);
}

table.onReorder = (id, to) => {
  if (!game) return;
  ui.order = moveTile(ui.order ?? [], id, to);
  sfx('settle');
  draw();
};

function sortHand() {
  if (!game) return;
  sfx('click');
  ui.order = sortedOrder(game.players[0].hand);
  draw();
}

function draw() {
  if (!game) return;
  voiceState();
  syncHandOrder();
  table.render(game, ui);
  document.body.classList.toggle('reveal', ui.reveal);
  updateLabels();
  updateHelper();
}

// ---------------------------------------------------------------- flow control
async function gate(my: number) {
  while (paused) await new Promise<void>((r) => resumeWaiters.push(r));
  if (my !== session) throw new Abort();
}
async function pause(ms: number, my: number) {
  await wait(ms * speed());
  await gate(my);
}

function setPaused(v: boolean) {
  paused = v;
  if (!v) { const w = resumeWaiters; resumeWaiters = []; w.forEach((f) => f()); }
}

function actionBar(html: string) {
  const bar = $('.actionbar', hud);
  if (!bar) return;
  bar.innerHTML = html;
  bar.classList.toggle('show', !!html);
  hud.classList.toggle('claiming', !!html);
}

/** Seconds a player gets for a turn (and for a claim) before their bot plays for them, offline and online. */
const TURN_S = 20, CLAIM_S = 10;

/** Counts down on my badge (ring + seconds); on timeout runs `fire`. Offline it stops while the game is paused. */
function turnTimer(secs: number, fire: () => void): () => void {
  const tm = { seat: 0, secs, left: secs };
  ui.timer = tm;
  let last = performance.now();
  const iv = setInterval(() => {
    const now = performance.now(), dt = (now - last) / 1000;
    last = now;
    if (paused && !room) return;
    const before = Math.ceil(tm.left);
    tm.left = Math.max(0, tm.left - dt);
    const n = Math.ceil(tm.left);
    // a soft tick each second for the last five
    if (n !== before && n >= 1 && n <= 5) sfx('tick', n === 1 ? 1.25 : 1);
    if (tm.left <= 0) { clearInterval(iv); if (ui.timer === tm) ui.timer = null; fire(); return; }
    // only the badge changes: ring, number and the warm colour
    const b = document.querySelector<HTMLElement>('.badge.seat0');
    if (b && ui.timer === tm) {
      b.style.setProperty('--tleft', (tm.left / secs).toFixed(3));
      b.classList.toggle('warn', n <= 5);
      const c = b.querySelector('.tclock');
      if (c && c.textContent !== String(n)) c.textContent = String(n);
    }
  }, 100);
  return () => { clearInterval(iv); if (ui.timer === tm) { ui.timer = null; draw(); } };
}

const SORT_SVG = '<svg viewBox="0 0 24 24"><path d="M4 7h9M4 12h6M4 17h3M17 5v14M14 16l3 3 3-3"/></svg>';

function humanAgent(my: number): Agent {
  const bot = () => makeAI(data.settings.difficulty);
  return {
    /** Draw by hand: the next wall tile (or the back end after a kong) glows and lifts; tap or pull it. */
    draw(g: Game, _p: number, back: boolean): Promise<void> | void {
      if (data.settings.autoDraw || !use3D || Q.get('auto')) return;
      const next = back ? g.wall[g.wall.length - 1] : g.wall[0];
      if (!next) return;
      return new Promise<void>((resolve, reject) => {
        pendingHuman = { reject };
        ui.drawId = next.id;
        const done = () => {
          stop();
          ui.drawId = null;
          table.onTileClick = () => {};
          actionBar('');
          pendingHuman = null;
          resolve();
        };
        const stop = turnTimer(TURN_S, done);
        table.onTileClick = (id) => {
          if (my !== session || paused || id !== next.id) return;
          done();
        };
        draw();
      });
    },
    self(g: Game, p: number, opts: SelfOptions): Promise<SelfAction> {
      return new Promise<SelfAction>((resolve, reject) => {
        pendingHuman = { reject };
        ui.canDiscard = true;
        ui.selected = null;
        ui.hintId = null;
        ui.glow.clear();
        if (data.settings.autoHints && opts.tsumo) ui.glow.add(g.players[0].lastDraw!.id);
        const done = (a: SelfAction) => {
          stop();
          ui.canDiscard = false;
          ui.selected = null;
          ui.hintId = null;
          ui.glow.clear();
          table.onTileClick = () => {};
          table.onFlick = () => {};
          actionBar('');
          pendingHuman = null;
          resolve(a);
        };
        const stop = turnTimer(TURN_S, () => void Promise.resolve(bot().self(g, p, opts)).then(done));
        const canAct = () => my === session && !paused;
        const inHand = (id: number) => g.players[0].hand.some((x) => x.id === id);
        // buttons: win / kongs, plus Discard once a tile is picked up
        const bar = () => {
          let btns = '';
          if (opts.tsumo) btns += `<button class="act win" data-a="tsumo">${t('tsumo')}</button>`;
          for (const k of opts.concealedKongs) btns += `<button class="act" data-a="ck" data-k="${k}">${t('kong')} ${mini(k)}</button>`;
          for (const k of opts.addedKongs) btns += `<button class="act" data-a="ak" data-k="${k}">${t('kong')} ${mini(k)}</button>`;
          if (ui.selected !== null && inHand(ui.selected)) btns += `<button class="act discard" data-a="discard">${t('discardBtn')} ${mini(g.players[0].hand.find((x) => x.id === ui.selected)!.k)}</button>`;
          actionBar(btns ? `<div class="acts">${btns}</div>` : '');
          $$('.act', hud).forEach((b) => (b.onclick = () => {
            if (!canAct()) return;
            sfx('confirm');
            const a = b.dataset.a!;
            if (a === 'tsumo') done({ type: 'tsumo' });
            else if (a === 'discard') { if (ui.selected !== null && inHand(ui.selected)) done({ type: 'discard', id: ui.selected }); }
            else done({ type: 'kong', k: Number(b.dataset.k), added: a === 'ak' });
          }));
        };
        bar();
        table.onTileClick = (id) => {
          if (!canAct() || !inHand(id)) return;
          // default: the first tap lifts the tile, a second tap on it discards ("Tap once to discard" skips that)
          if (!data.settings.tapOnce && ui.selected !== id) {
            ui.selected = id;
            ui.hintId = null;
            sfx('select');
            bar();
            draw();
            return;
          }
          done({ type: 'discard', id });
        };
        table.onFlick = (id) => { if (canAct() && inHand(id)) done({ type: 'discard', id }); };
        table.onTileHover = (id) => {
          if (!ui.canDiscard || !data.settings.tapOnce) return;
          if (ui.selected === id) return;
          ui.selected = id;
          draw();
        };
        draw();
      });
    },
    claim(g: Game, p: number, tile: Tile, from: number, opts: ClaimOptions): Promise<ClaimChoice> {
      return new Promise<ClaimChoice>((resolve, reject) => {
        pendingHuman = { reject };
        // the claimable discard always glows; tapping it opens the choices beside it
        ui.glow = new Set([tile.id]);
        ui.claimId = tile.id;
        const done = (c: ClaimChoice) => {
          stop();
          actionBar('');
          hud.querySelector('.claimpop')?.remove();
          ui.glow.clear();
          ui.claimId = null;
          table.onTileClick = () => {};
          pendingHuman = null;
          resolve(c);
          draw();
        };
        const stop = turnTimer(CLAIM_S, () => void Promise.resolve(bot().claim(g, p, tile, from, opts)).then(done));
        let btns = '';
        if (opts.win) btns += `<button class="act win" data-a="win">${t('win')}</button>`;
        if (opts.kong) btns += `<button class="act" data-a="kong">${t('kong')}</button>`;
        if (opts.pung) btns += `<button class="act" data-a="pung">${t('pung')}</button>`;
        if (opts.chows.length === 1) btns += `<button class="act" data-a="chow" data-c="${opts.chows[0]}">${t('chow')}</button>`;
        else if (opts.chows.length > 1)
          for (const c of opts.chows) btns += `<button class="act chowopt" data-a="chow" data-c="${c}">${[c, c + 1, c + 2].map((k) => mini(k, k === tile.k ? 'hl' : '')).join('')}</button>`;
        btns += `<button class="act pass" data-a="pass">${t('pass')}</button>`;
        const wire = (root: ParentNode) => $$('.act', root as HTMLElement).forEach((b) => (b.onclick = () => {
          if (my !== session || paused) return;
          const a = b.dataset.a!;
          sfx(a === 'pass' ? 'back' : 'confirm');
          if (a === 'chow') done({ type: 'chow', chow: Number(b.dataset.c) });
          else done({ type: a } as ClaimChoice);
        }));
        actionBar(`<div class="claimtile">${mini(tile.k)}</div><div class="acts">${btns}</div>`);
        wire(hud);
        table.onTileClick = (id) => {
          if (id !== tile.id || my !== session || paused) return;
          const old = hud.querySelector('.claimpop');
          if (old) { old.remove(); return; }
          const at = 'screenOf' in table ? table.screenOf(id) : null;
          if (!at) return;
          sfx('select');
          const pop = document.createElement('div');
          pop.className = 'claimpop';
          pop.innerHTML = `<div class="acts">${btns}</div>`;
          hud.appendChild(pop);
          const w = pop.offsetWidth, h = pop.offsetHeight, L = table.L;
          pop.style.left = `${Math.max(8, Math.min(L.W - w - 8, at[0] - w / 2))}px`;
          pop.style.top = `${Math.max(8, at[1] - h - 28)}px`;
          wire(pop);
        };
        draw();
      });
    },
  };
}

function aiAgent(diff: Parameters<typeof makeAI>[0], my: number): Agent {
  const ai = makeAI(diff);
  return {
    async self(g, p, opts) {
      await pause(520, my);
      return ai.self(g, p, opts);
    },
    async claim(g, p, tile, from, opts) {
      await gate(my);
      return ai.claim(g, p, tile, from, opts);
    },
  };
}

let handsShown = 0; // hands dealt on this table since the game started (the first has nothing to sweep)
/** Walls rising out of the table: on by default, off on Light graphics or with reduced motion. */
function autoTableOn() {
  return data.settings.autoTable && !matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function makeHook(my: number) {
  return async (e: GameEvent) => {
    await gate(my);
    const g = game!;
    ui.turn = g.turn;
    switch (e.t) {
      case 'deal': {
        // auto-table: last hand's tiles slide into the middle, then the walls rise out of the felt
        const auto = autoTableOn();
        dealing = true;
        // fixed length (not scaled by game speed): the deal must not start before the walls are up
        if (auto && handsShown > 0) { sfx('clack'); await wait(table.sweep()); await gate(my); }
        ui.reveal = false; ui.winner = null; ui.winTileId = null; ui.glow.clear(); ui.selected = null; ui.order = []; ui.drawId = null; ui.claimId = null;
        const all: { id: number; k: number }[] = [];
        for (const pl of g.players) all.push(...pl.hand, ...pl.flowers);
        all.push(...g.wall);
        table.reset(all);
        handsShown++;
        renderHud();
        sfx('shuffle');
        // the last hand of the game gets the calmer late-round tune
        playMusic(g.dealerships % 4 === 3 && g.roundWind === (g.rules.length === 'full' ? 1 : 0) ? 'late' : 'game');
        // no draw() yet: the hands are already dealt in the model, the tiles must stay in the rising walls
        if (auto) { rumble(); await wait(table.rise()); await gate(my); }
        // dice in the centre dome decide who starts (the host rolls; guests get the same values)
        {
          const dice = e.dice ?? g.dice;
          g.dice = dice; // guests: the host's roll
          if (table instanceof Table3D) {
            [0, 260, 620].forEach((ms, i) => setTimeout(() => sfx('settle', 1.5 - i * 0.08), ms));
            await wait(table.rollDice(dice));
            await gate(my);
          }
          const n = dice[0] + dice[1];
          bubble(g.dealer, g.dealer === 0 ? t('diceYou', { n }) : t('diceThem', { n }), '', 1700);
        }
        await wait(60);
        // stagger the deal
        const order: number[] = [];
        for (let r = 0; r < 13; r++) for (let s = 0; s < 4; s++) { const tl = g.players[s].hand[r]; if (tl) order.push(tl.id); }
        table.stagger(order, (use3D ? 22 : 9) * speed());
        dealing = false;
        draw();
        await pause(use3D ? 1500 : 900, my);
        sfx('deal');
        break;
      }
      case 'flower':
        bubble(e.p, getLang() === 'en' ? 'Flower!' : 'Bunga!', 'small');
        draw();
        await pause(380, my);
        break;
      case 'draw':
        if (e.p === 0) sfx('draw');
        draw();
        await pause(e.p === 0 ? 220 : 260, my);
        break;
      case 'discard':
        sfx('clack');
        draw();
        await pause(e.p === 0 ? 260 : 340, my);
        break;
      case 'claim':
      case 'kong': {
        const word = e.t === 'kong' || e.type === 'kong' ? t('kong') : e.t === 'claim' && e.type === 'pung' ? t('pung') : t('chow');
        bubble(e.p, word + '!');
        if (table instanceof Table3D) table.react(e.p);
        // stingers: chow light and quick, pung fuller, kong lowest with a second clack of the fourth tile
        const kind = e.t === 'kong' || e.type === 'kong' ? 'kong' : e.t === 'claim' && e.type === 'pung' ? 'pung' : 'chow';
        sfx('claim', kind === 'chow' ? 1.08 : kind === 'pung' ? 0.94 : 0.82);
        sfx('meld', kind === 'kong' ? 0.85 : 1);
        if (kind === 'kong') setTimeout(() => sfx('clack', 0.9), 160);
        draw();
        if (e.p === 0 && (e.t === 'kong' || e.type === 'kong')) award('kong');
        await pause(700, my);
        break;
      }
      case 'win': {
        const r = e.result;
        ui.reveal = true;
        ui.winner = r.winner;
        ui.winTileId = r.winTile?.id ?? null;
        ui.turn = null;
        if (!r.selfDrawn && r.winTile) {
          // the winning discard joins the winner's hand
          const from = g.players[r.from!];
          const i = from.discards.findIndex((x) => x.id === r.winTile!.id);
          if (i >= 0) from.discards.splice(i, 1);
          g.players[r.winner!].hand.push(r.winTile);
          g.players[r.winner!].hand.sort((a, b) => a.k - b.k);
          g.players[r.winner!].lastDraw = null;
        }
        bubble(r.winner!, r.selfDrawn ? t('tsumo') : t('win'), 'big');
        if (table instanceof Table3D && r.winner != null) table.react(r.winner);
        sfx(r.winner === 0 ? 'win' : 'claim');
        draw();
        await pause(1500, my);
        break;
      }
      case 'exhausted':
        ui.reveal = true;
        ui.turn = null;
        sfx('drawgame');
        draw();
        await pause(1100, my);
        break;
    }
  };
}

// ---------------------------------------------------------------- game sessions
function goalText(gl: DailyGoal) {
  return t(`g_${gl}` as Key);
}

function newGame(opts: { saved?: SavedGame; daily?: boolean; online?: boolean } = {}) {
  if (!opts.online) leaveRoom();
  session++;
  const my = session;
  setPaused(false);
  closeModal();
  screen.innerHTML = '';
  screen.className = '';
  document.body.classList.add('ingame');
  setAwake(true);
  playMusic('game');
  handsShown = 0;
  const s = data.settings;
  if (opts.daily) {
    const key = todayKey();
    const seed = hashString('tea-and-tiles/' + key);
    daily = { key, goal: DAILY_GOALS[seed % DAILY_GOALS.length], hands: 0, done: false };
    game = new Game({ flowers: false, minFan: 0, length: 'east' }, seed);
  } else {
    daily = null;
    const sv = opts.saved;
    game = new Game(sv ? sv.rules : { ...s.rules }, Date.now());
    if (sv) {
      game.players.forEach((p, i) => (p.score = sv.scores[i]));
      game.dealer = sv.dealer; game.roundWind = sv.roundWind; game.dealerships = sv.dealerships; game.handNo = sv.handNo;
    }
  }
  const diff = opts.daily ? 'normal' : opts.saved?.difficulty ?? s.difficulty;
  const auto = Q.get('auto');
  const agents: Agent[] = [auto ? aiAgent('hard', my) : humanAgent(my), aiAgent(diff, my), aiAgent(diff, my), aiAgent(diff, my)];
  if (opts.online && room) {
    onlineSeats = [0, 1, 2, 3];
    for (const s of [1, 2, 3]) if (room.seats[s].peer) agents[s] = remoteAgent(s, my, diff);
    room.started = true;
    room.lobby();
    for (const s of [1, 2, 3]) room.send({ t: 'start', rules: game.rules }, s);
  }
  ui.names = names();
  layout();
  renderHud();
  void runGame(my, agents, diff);
}

async function runGame(my: number, agents: Agent[], diff: string) {
  const g = game!;
  const local = makeHook(my);
  const hook = !room?.host ? local : async (e: GameEvent) => {
    if (e.t === 'deal') hostIds.shuffle();
    const reveal = e.t === 'win' || e.t === 'exhausted';
    for (const s of [1, 2, 3]) if (room?.connected(s)) room.send({ t: 'ev', e: eventFor(e, s, hostIds), v: viewFor(g, s, hostIds, reveal) }, s);
    await local(e);
  };
  try {
    while (!g.over) {
      const r = await playHand(g, agents, hook);
      g.settle(r);
      recordHand(r);
      if (daily) {
        daily.hands++;
        if (!daily.done && r.winner === 0 && meetsGoal(daily.goal, r)) { daily.done = true; completeDaily(); }
      } else if (!room) {
        data.saved = g.over ? null : { scores: g.players.map((p) => p.score), dealer: g.dealer, roundWind: g.roundWind, dealerships: g.dealerships, handNo: g.handNo, rules: g.rules, difficulty: diff as SavedGame['difficulty'] };
        persist();
      }
      const last = g.over || (daily && (daily.done || daily.hands >= 4));
      if (room?.host) for (const s of [1, 2, 3]) room.send({ t: 'result', r: resultFor(r, s, hostIds), last: !!last, sc: [0, 1, 2, 3].map((i) => g.players[(i + s) % 4].score) }, s);
      await showHandResult(r, !!last, my);
      if (last) break;
    }
    if (room?.host) for (const s of [1, 2, 3]) room.send({ t: 'over' }, s);
    finishGame(diff);
  } catch (e) {
    if (!(e instanceof Abort)) { console.error(e); toTitle(); }
  }
}

function meetsGoal(gl: DailyGoal, r: HandResult) {
  const keys = r.score?.items.map((i) => i.key) ?? [];
  switch (gl) {
    case 'win': return true;
    case 'tsumo': return r.selfDrawn;
    case 'fan3': return (r.score?.fan ?? 0) >= 3;
    case 'dragon': return keys.includes('dragonPung') || keys.includes('bigDragons');
    case 'concealed': return keys.includes('concealed') || keys.includes('sevenPairs') || keys.includes('thirteenOrphans');
  }
}

function completeDaily() {
  const st = data.stats;
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (st.lastDaily === todayKey()) return;
  st.dailyStreak = st.lastDaily === todayKey(y) ? st.dailyStreak + 1 : 1;
  st.lastDaily = todayKey();
  st.bestDailyStreak = Math.max(st.bestDailyStreak, st.dailyStreak);
  persist();
  award('daily1');
  if (st.dailyStreak >= 3) award('daily3');
  toast(`<div><b>${t('dailyDone')}</b><small>${t('dailyStreak', { n: st.dailyStreak })}</small></div>`, 'award');
}

function recordHand(r: HandResult) {
  const st = data.stats;
  st.hands++;
  if (r.winner === 0 && r.score) {
    st.wins++;
    if (r.selfDrawn) st.selfDraws++;
    st.bestFan = Math.max(st.bestFan, r.score.fan);
    const keys = r.score.items.map((i) => i.key);
    award('win1');
    if (st.wins >= 5) award('win5');
    if (st.wins >= 25) award('win25');
    if (r.selfDrawn) award('tsumo');
    if (r.score.fan >= 5) award('fan5');
    if (keys.includes('halfFlush') || keys.includes('fullFlush')) award('flush');
    if (keys.includes('sevenPairs')) award('pairs');
    if (r.score.limit) award('limit');
    if (keys.includes('dragonPung') || keys.includes('bigDragons')) award('dragons');
  }
  persist();
}

function finishGame(diff: string) {
  const g = game!;
  const st = data.stats;
  st.games++;
  const order = [0, 1, 2, 3].sort((a, b) => g.players[b].score - g.players[a].score);
  if (order[0] === 0) { st.firsts++; award('first'); if (diff === 'hard') award('hard'); }
  if (st.games >= 3) award('games3');
  if (!daily && !room) data.saved = null;
  persist();
  showGameOver(order);
}

// ---------------------------------------------------------------- result screens
function handTilesRow(r: HandResult): string {
  const pl = game!.players[r.winner!];
  const conc = pl.hand.map((x) => mini(x.k, x.id === r.winTile?.id ? 'hl' : '')).join('');
  const melds = pl.melds.map((m) => `<span class="mg">${m.tiles.map((x, i) => mini(m.concealed && (i === 0 || i === 3) ? -1 : x.k)).join('')}</span>`).join('');
  return `<div class="handrow"><span class="mg">${conc}</span>${melds}</div>`;
}

function showHandResult(r: HandResult, last: boolean, my: number): Promise<void> {
  return new Promise((resolve) => {
    const g = game!;
    const nm = names();
    let head: string;
    if (r.winner === null) head = `<h2>${t('drawGame')}</h2><p class="sub">${t('exhausted')}</p>`;
    else {
      head = `<div class="res-av" style="background-image:url(${AVATARS[r.winner]})"></div>` +
        `<h2>${r.winner === 0 ? t('youWon') : t('handWon', { name: nm[r.winner] })}</h2>` +
        `<p class="sub">${r.selfDrawn ? t('selfDrawn') : (r.from === 0 ? t('fromYourDiscard') : t('fromDiscard', { name: nm[r.from!] }))}</p>` + handTilesRow(r);
    }
    let fans = '';
    if (r.score) {
      fans = `<div class="fanlist">` + r.score.items.map((i) => `<div class="fi"><span>${t(`f_${i.key}` as Key)}${i.count && i.count > 1 ? ` ×${i.count}` : ''}</span><b>${i.fan}</b></div>`).join('') +
        `<div class="fi total"><span>${r.score.limit ? t('limitHand') : t('totalFan')}</span><b>${r.score.fan} ${t('fan')}</b></div></div>`;
    }
    const scores = `<div class="scoretbl">` + [0, 1, 2, 3].map((s) => {
      const d = r.deltas[s];
      return `<div class="sr${s === r.winner ? ' w' : ''}"><span class="av" style="background-image:url(${AVATARS[s]})"></span><span class="n">${nm[s]}</span><span class="d ${d > 0 ? 'pos' : d < 0 ? 'neg' : ''}">${d > 0 ? '+' : ''}${d || '·'}</span><span class="s">${g.players[s].score.toLocaleString()}</span></div>`;
    }).join('') + `</div>`;
    const btn = last ? t('seeResults') : t('nextHand');
    openModal(`<div class="panel result"><div class="res-l">${head}${fans}</div><div class="res-r">${scores}<div class="btnrow"><button class="btn primary go">${btn}</button></div></div></div>`, false);
    if (r.winner === 0) confetti();
    $('.go', modal).onclick = () => {
      if (my !== session) return;
      sfx('click');
      closeModal();
      resolve();
    };
  });
}

function showGameOver(order: number[]) {
  const g = game!;
  const nm = names();
  sfx(order[0] === 0 ? 'fanfare' : 'drawgame');
  if (order[0] === 0) confetti();
  const places = order.map((s, i) => `<div class="pl p${i + 1}${s === 0 ? ' me' : ''}"><span class="rk">${t(`place${i + 1}` as Key)}</span><span class="av" style="background-image:url(${AVATARS[s]})"></span><span class="n">${nm[s]}</span><span class="s">${g.players[s].score.toLocaleString()}</span></div>`).join('');
  const dl = daily ? `<p class="sub">${daily.done ? t('dailyDone') : goalText(daily.goal)}</p>` : '';
  openModal(`<div class="panel gameover"><h2>${t('gameOver')}</h2>${dl}<div class="podium">${places}</div><div class="btnrow"><button class="btn ghost totitle">${t('quit')}</button>${room ? '' : `<button class="btn primary again">${t('playAgain')}</button>`}</div></div>`, false);
  const again = modal.querySelector<HTMLElement>('.again');
  if (again) again.onclick = () => { sfx('click'); newGame(); };
  $('.totitle', modal).onclick = () => { sfx('back'); toTitle(); };
}

function confetti() {
  const box = h(`<div class="petals"></div>`);
  for (let i = 0; i < 36; i++) {
    const p = document.createElement('i');
    p.style.left = `${Math.random() * 100}%`;
    p.style.animationDelay = `${Math.random() * 1.2}s`;
    p.style.animationDuration = `${2.6 + Math.random() * 1.8}s`;
    p.style.setProperty('--r', `${Math.random() * 720 - 360}deg`);
    p.style.setProperty('--x', `${Math.random() * 160 - 80}px`);
    p.className = ['a', 'b', 'c'][i % 3];
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 5200);
}

// ---------------------------------------------------------------- modal plumbing
function openModal(html: string, dismissable = true, onClose?: () => void) {
  // already open (next page, a tab, a sub-panel): swap the content in place, no entrance replay
  const swap = modal.classList.contains('open') || performance.now() - modalClosedAt < 80;
  modal.innerHTML = `<div class="scrim"></div>${html}`;
  modal.className = swap ? 'open swap' : 'open';
  const p = modal.querySelector<HTMLElement>('.panel');
  if (p && !p.matches('.result, .custom')) framePanel(p);
  if (dismissable) {
    $('.scrim', modal).onclick = () => { sfx('back'); closeModal(); onClose?.(); };
  }
  $$('[data-close]', modal).forEach((b) => (b.onclick = () => { sfx('back'); closeModal(); onClose?.(); }));
}
/** Header (close, title, tabs) and footer (dots, buttons) stay put; everything between scrolls. */
function framePanel(p: HTMLElement) {
  const kids = [...p.children] as HTMLElement[];
  let a = 0;
  while (a < kids.length && kids[a].matches('.x, h2, .tabs')) a++;
  let b = kids.length;
  while (b > a && kids[b - 1].matches('.btnrow, .dots')) b--;
  const mid = kids.slice(a, b);
  if (!mid.length) return;
  if (mid.length === 1 && mid[0].classList.contains('scroll')) { mid[0].classList.add('pbody'); return; }
  const body = document.createElement('div');
  body.className = 'scroll pbody stack';
  p.insertBefore(body, mid[0]);
  body.append(...mid);
}
let modalClosedAt = -1e9;
function closeModal() {
  if (modal.classList.contains('open')) modalClosedAt = performance.now();
  modal.className = '';
  modal.innerHTML = '';
}

/** Android Back: closes the open panel, pauses a game, and leaves the app only from the title. */
function onBack() {
  if (modal.classList.contains('open')) {
    const close = modal.querySelector<HTMLElement>('[data-close]');
    const scrim = modal.querySelector<HTMLElement>('.scrim');
    if (close) close.click();
    else if (scrim?.onclick) scrim.click();
    return; // hand result / game over: wait for their own buttons
  }
  if (game) openPause();
  else exitApp();
}
initNative(onBack, setBackground);
registerSW();

function openPause() {
  if (!game) return;
  setPaused(true);
  const resume = () => { setPaused(false); };
  openModal(`<div class="panel menu"><h2>${t('paused')}</h2>
    <button class="btn primary resume">${t('resume')}</button>
    <button class="btn howto">${t('howTo')}</button>
    <button class="btn cust">${t('customize')}</button>
    <button class="btn sett">${t('settings')}</button>
    <button class="btn ghost quit">${t('quit')}</button></div>`, true, resume);
  $('.resume', modal).onclick = () => { sfx('click'); closeModal(); resume(); };
  $('.howto', modal).onclick = () => { sfx('click'); openHowTo(() => openPause()); };
  $('.cust', modal).onclick = () => { sfx('click'); openCustomizer(() => openPause()); };
  $('.sett', modal).onclick = () => { sfx('click'); openSettings(() => openPause()); };
  $('.quit', modal).onclick = () => { sfx('back'); toTitle(); };
}

// ---------------------------------------------------------------- title
function toTitle() {
  leaveRoom();
  session++;
  pendingHuman?.reject(new Abort());
  pendingHuman = null;
  setPaused(false);
  game = null;
  daily = null;
  closeModal();
  document.body.classList.remove('ingame');
  setAwake(false);
  table.reset([]);
  layout();
  hud.innerHTML = '';
  playMusic('title');
  const dailyDone = data.stats.lastDaily === todayKey();
  // already on the title (language switch, a setting): redraw in place without replaying the entrance
  screen.className = screen.classList.contains('title') ? 'title still' : 'title';
  screen.innerHTML = `
    <div class="title-art"></div>
    <div class="title-top">
      <div class="seg lang"><button data-l="en" class="${getLang() === 'en' ? 'on' : ''}">EN</button><button data-l="id" class="${getLang() === 'id' ? 'on' : ''}">ID</button></div>
      <button class="ib t-full" aria-label="${t('fullscreen')}"><svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button>
    </div>
    <div class="title-card">
      <div class="logo"><span class="l1">Tea</span><span class="amp">&amp;</span><span class="l2">Tiles</span></div>
      <div class="logo-sub">${t('subtitle')}</div>
      <div class="menu-btns">
        ${data.saved ? `<button class="btn primary b-cont">${t('continue')}</button><button class="btn b-play">${t('newGame')}</button>` : `<button class="btn primary b-play">${t('play')}</button>`}
        <button class="btn b-daily${dailyDone ? ' done' : ''}">${t('daily')}${dailyDone ? ' ✓' : ''}</button>
        <button class="btn b-friends">${friendsSVG}${t('friends')}</button>
        <div class="row2">
          <button class="btn sm b-how">${t('howTo')}</button>
          <button class="btn sm b-cust">${t('customize')}</button>
        </div>
        <div class="row2">
          <button class="btn sm b-stats">${t('stats')}</button>
          <button class="btn sm b-set">${t('settings')}</button>
        </div>
      </div>
    </div>
    <div class="title-tiles">${[31, 27, 9, 22, 32].map((k) => mini(k)).join('')}</div>
    <div class="title-glints">${Array.from({ length: 14 }, (_, i) => `<i style="left:${(i * 37) % 100}%;animation-duration:${9 + (i % 5) * 2}s;animation-delay:${-i * 1.3}s;--dx:${(i % 3) * 30 - 30}px"></i>`).join('')}</div>`;
  screen.onpointermove = (e) => {
    screen.style.setProperty('--px', ((e.clientX / innerWidth) * 2 - 1).toFixed(3));
    screen.style.setProperty('--py', ((e.clientY / innerHeight) * 2 - 1).toFixed(3));
  };
  $$('.lang button', screen).forEach((b) => (b.onclick = () => { setLangAndSave(b.dataset.l as 'en' | 'id'); toTitle(); }));
  $('.t-full', screen).onclick = () => toggleFullscreen();
  $('.b-play', screen).onclick = () => { sfx('confirm'); if (!data.seenIntro) { data.seenIntro = true; persist(); openHowTo(() => newGame(), true); } else newGame(); };
  const cont = $('.b-cont', screen);
  if (cont) cont.onclick = () => { sfx('confirm'); newGame({ saved: data.saved! }); };
  $('.b-daily', screen).onclick = () => {
    sfx('click');
    const seed = hashString('tea-and-tiles/' + todayKey());
    const gl = DAILY_GOALS[seed % DAILY_GOALS.length];
    openModal(`<div class="panel daily"><button class="x" data-close aria-label="${t('close')}">×</button><h2>${t('daily')}</h2>
      <div class="daily-goal">${t('dailyGoal', { goal: goalText(gl) })}</div>
      <p class="sub">${t('dailyStreak', { n: data.stats.dailyStreak })}</p>
      ${dailyDone ? `<p class="note">${t('dailyAlready')}</p>` : ''}
      <div class="btnrow"><button class="btn primary go">${t('play')}</button></div></div>`);
    $('.go', modal).onclick = () => { sfx('confirm'); newGame({ daily: true }); };
  };
  $('.b-friends', screen).onclick = () => { sfx('click'); openFriends(); };
  $('.b-how', screen).onclick = () => { sfx('click'); openHowTo(); };
  $('.b-cust', screen).onclick = () => { sfx('click'); openCustomizer(); };
  $('.b-stats', screen).onclick = () => { sfx('click'); openStats(); };
  $('.b-set', screen).onclick = () => { sfx('click'); openSettings(); };
}

function setLangAndSave(l: 'en' | 'id') {
  data.settings.lang = l;
  setLang(l);
  ui.names = names();
  persist();
  sfx('click');
}

// ---------------------------------------------------------------- settings
function seg(name: string, opts: [string, string][], cur: string) {
  return `<div class="seg" data-s="${name}">${opts.map(([v, l]) => `<button data-v="${v}" class="${v === cur ? 'on' : ''}">${l}</button>`).join('')}</div>`;
}
function toggle(name: string, on: boolean) {
  return `<button class="tgl${on ? ' on' : ''}" data-t="${name}" role="switch" aria-checked="${on}"><i></i></button>`;
}

function openSettings(back?: () => void) {
  const s = data.settings;
  const row = (label: string, ctl: string) => `<div class="srow"><span class="sl">${label}</span>${ctl}</div>`;
  openModal(`<div class="panel settings"><button class="x" data-close aria-label="${t('close')}">×</button><h2>${t('settings')}</h2><div class="scroll">
    ${row(t('language'), seg('lang', [['en', 'English'], ['id', 'Indonesia']], s.lang))}
    ${row(t('music'), `<input type="range" min="0" max="100" value="${Math.round(s.music * 100)}" data-r="music">`)}
    ${row(t('sfx'), `<input type="range" min="0" max="100" value="${Math.round(s.sfx * 100)}" data-r="sfx">`)}
    ${row(t('speed'), seg('speed', [['slow', t('slow')], ['normal', t('normal')], ['fast', t('fast')]], s.speed))}
    ${use3D ? row(t('quality'), seg('quality', [['low', t('qLow')], ['high', t('qHigh')]], s.quality)) : ''}
    ${use3D ? row(t('view'), seg('view', [['auto', t('viewAuto')], ['seat', t('viewSeat')], ['top', t('viewTop')]], s.view ?? 'auto')) : ''}
    ${row(t('autoTable'), toggle('autoTable', s.autoTable))}
    <h3>${t('hints')}</h3>
    ${row(t('labels'), toggle('labels', s.labels))}
    ${row(t('autoHints'), toggle('autoHints', s.autoHints))}
    ${row(t('helper'), toggle('helper', s.helper))}
    ${row(t('tapOnce'), toggle('tapOnce', s.tapOnce))}
    ${use3D ? row(t('autoDraw'), toggle('autoDraw', s.autoDraw)) : ''}
    ${row(t('autoSort'), toggle('autoSort', s.autoSort))}
    <h3>${t('rulesTab')}</h3>
    ${row(t('difficulty'), seg('difficulty', [['easy', t('easy')], ['normal', t('normal')], ['hard', t('hard')]], s.difficulty))}
    ${row(t('gameLength'), seg('length', [['east', t('eastOnly')], ['full', t('fullGame')]], s.rules.length))}
    ${row(t('flowers'), toggle('flowers', s.rules.flowers))}
    ${row(t('minFan'), seg('minFan', [['0', '0'], ['1', '1'], ['3', '3']], String(s.rules.minFan)))}
    <p class="note">${t('rulesNote')}</p>
    <div class="btnrow"><button class="btn ghost sm credits">${t('credits')}</button><button class="btn ghost sm danger reset">${t('resetData')}</button></div>
  </div></div>`, true, back);
  $$('.seg', modal).forEach((sg) => $$('button', sg).forEach((b) => (b.onclick = () => {
    const v = b.dataset.v!;
    const k = sg.dataset.s!;
    if (k === 'lang') { setLangAndSave(v as 'en' | 'id'); if (!game) toTitle(); else renderHud(); openSettings(back); return; }
    if (k === 'speed') s.speed = v as typeof s.speed;
    if (k === 'quality') { s.quality = v as typeof s.quality; table.setQuality(s.quality); }
    if (k === 'view' && table instanceof Table3D) { s.view = v as typeof s.view; table.setView(wantView()); if (game) { renderHud(); draw(); } }
    if (k === 'difficulty') s.difficulty = v as typeof s.difficulty;
    if (k === 'length') s.rules.length = v as 'east' | 'full';
    if (k === 'minFan') s.rules.minFan = Number(v);
    $$('button', sg).forEach((x) => x.classList.toggle('on', x === b));
    sfx('click');
    persist();
  })));
  $$('.tgl', modal).forEach((b) => (b.onclick = () => {
    const k = b.dataset.t!;
    const on = !b.classList.contains('on');
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', String(on));
    if (k === 'flowers') s.rules.flowers = on;
    else (s as unknown as Record<string, boolean>)[k] = on;
    ui.labels = s.labels;
    document.body.classList.toggle('labels', s.labels);
    sfx('click');
    persist();
    if (game) { renderHud(); draw(); }
  }));
  $$('input[type=range]', modal).forEach((r) => (r.oninput = () => {
    const v = Number((r as HTMLInputElement).value) / 100;
    if (r.dataset.r === 'music') s.music = v; else s.sfx = v;
    setVolumes(s.sfx, s.music);
    persist();
  }));
  $$('input[type=range]', modal).forEach((r) => (r.onchange = () => { if (r.dataset.r === 'sfx') sfx('clack'); }));
  $('.reset', modal).onclick = () => {
    if (!confirm(t('resetConfirm'))) return;
    data = reset();
    setLang(data.settings.lang);
    applyLook();
    setVolumes(data.settings.sfx, data.settings.music);
    toTitle();
  };
  $('.credits', modal).onclick = () => { sfx('click'); openCredits(() => openSettings(back)); };
}

function openCredits(back: () => void) {
  openModal(`<div class="panel credits"><button class="x" data-close aria-label="${t('close')}">×</button><h2>${t('credits')}</h2><div class="scroll">
    <p><b>Tea &amp; Tiles</b> by Gianne Angely.</p>
    <p>Illustrations made with Google Flow.</p>
    <p>Tile characters: Noto Serif TC (SIL Open Font License). UI fonts: Fraunces, Nunito (SIL OFL).</p>
    <p>3D table and props made in code with three.js (MIT License).</p>
    <p>Sound effects: Kenney (kenney.nl), CC0: Casino Audio, Interface Sounds, Music Jingles.</p>
    <p>Music (CC0, OpenGameArt.org): “Hot Spring Town” by kistol, “Cozy Puzzle Title” by mintodog, “Chill lofi inspired” by omfgdude (loop edit by qubodup), “Asianoriental1” by tozan.</p>
  </div></div>`, true, back);
}

// ---------------------------------------------------------------- how to play
function openHowTo(back?: () => void, firstTime = false) {
  let tab: 'rules' | 'tiles' | 'fan' = 'rules';
  let page = 0;
  const pages: [Key, Key, string][] = [
    ['tut1h', 'tut1', `<div class="demo"><span class="mg">${[0, 1, 2].map((k) => mini(k)).join('')}</span><span class="mg">${[13, 13, 13].map((k) => mini(k)).join('')}</span><span class="mg">${[24, 25, 26].map((k) => mini(k)).join('')}</span><span class="mg">${[31, 31, 31].map((k) => mini(k)).join('')}</span><span class="mg">${[28, 28].map((k) => mini(k)).join('')}</span></div>`],
    ['tut2h', 'tut2', `<div class="demo">${[2, 3, 10, 11, 12, 19, 19, 30].map((k, i) => mini(k, i === 7 ? 'lift' : '')).join('')}</div>`],
    ['tut3h', 'tut3', `<div class="demo"><span class="callchip">${t('pung')}</span><span class="mg">${[22, 22, 22].map((k) => mini(k)).join('')}</span><span class="callchip">${t('chow')}</span><span class="mg">${[4, 5, 6].map((k) => mini(k)).join('')}</span></div>`],
    ['tut4h', 'tut4', `<div class="demo"><span class="mg">${[9, 9, 11, 11, 15, 15, 18, 18, 22, 22, 27, 27, 33, 33].map((k) => mini(k)).join('')}</span></div>`],
    ['tut5h', 'tut5', `<div class="demo"><span class="ok">${t('waitingFor')}</span>${[12, 15].map((k) => mini(k, 'hl')).join('')}</div>`],
  ];
  const render = () => {
    let body = '';
    if (tab === 'rules') {
      const [hk, bk, demo] = pages[page];
      body = `<div class="tut"><div class="tut-host"><div class="host-art"></div></div><div class="tut-body"><h3>${t(hk)}</h3><p>${t(bk)}</p>${demo}</div></div>
        <div class="dots">${pages.map((_, i) => `<i class="${i === page ? 'on' : ''}"></i>`).join('')}</div>
        <div class="btnrow"><button class="btn ghost prev" ${page === 0 ? 'disabled' : ''}>${t('prev')}</button>${page < pages.length - 1 ? `<button class="btn primary next">${t('next')}</button>` : `<button class="btn primary fin">${firstTime ? t('play') : t('done')}</button>`}</div>`;
    } else if (tab === 'tiles') {
      const grp = (label: Key, ks: number[]) => `<div class="tg"><h4>${t(label)}</h4><div class="tgr">${ks.map((k) => `<figure>${mini(k)}<figcaption>${tileName(k)}</figcaption></figure>`).join('')}</div></div>`;
      const r = (a: number, n: number) => Array.from({ length: n }, (_, i) => a + i);
      body = `<div class="scroll guide">${grp('suitChars', r(0, 9))}${grp('suitDots', r(9, 9))}${grp('suitBamboo', r(18, 9))}${grp('honorWinds', r(27, 4))}${grp('honorDragons', r(31, 3))}${grp('flowerTiles', r(34, 8))}</div>`;
    } else {
      const rows: [Key, string][] = [
        ['f_chicken', '0'], ['f_selfDrawn', '1'], ['f_concealed', '1'], ['f_allChows', '1'], ['f_dragonPung', '1'], ['f_seatWind', '1'], ['f_roundWind', '1'],
        ['f_lastTile', '1'], ['f_kongReplacement', '1'], ['f_robbingKong', '1'], ['f_allPungs', '3'], ['f_halfFlush', '3'], ['f_littleDragons', '+3'],
        ['f_sevenPairs', '4'], ['f_fullFlush', '7'], ['f_bigDragons', '8'], ['f_allHonors', '10'], ['f_littleWinds', '10'],
        ['f_bigWinds', '13'], ['f_fourConcealedPungs', '13'], ['f_thirteenOrphans', '13'], ['f_heavenly', '13'],
      ];
      body = `<div class="scroll fantbl">${rows.map(([k, v]) => `<div class="fi"><span>${t(k)}</span><b>${v}</b></div>`).join('')}
        <p class="note">${getLang() === 'en' ? 'Points: self-draw, each opponent pays the base; on a discard, the discarder pays double. Base: 0 fan = 4, doubling up to 10+ fan = 512.' : 'Poin: tarik sendiri, setiap lawan membayar dasar; dari buangan, pembuang membayar dua kali. Dasar: 0 fan = 4, berlipat sampai 10+ fan = 512.'}</p></div>`;
    }
    openModal(`<div class="panel howto"><button class="x" data-close aria-label="${t('close')}">×</button><h2>${t('tutTitle')}</h2>
      <div class="tabs"><button data-tab="rules" class="${tab === 'rules' ? 'on' : ''}">${t('rulesTab')}</button><button data-tab="tiles" class="${tab === 'tiles' ? 'on' : ''}">${t('tileGuide')}</button><button data-tab="fan" class="${tab === 'fan' ? 'on' : ''}">${t('fanTable')}</button></div>
      ${body}</div>`, true, back);
    $$('.tabs button', modal).forEach((b) => (b.onclick = () => { tab = b.dataset.tab as typeof tab; sfx('click'); render(); }));
    const nx = $('.next', modal), pv = $('.prev', modal), fn = $('.fin', modal);
    if (nx) nx.onclick = () => { page++; sfx('click'); render(); };
    if (pv) pv.onclick = () => { if (page > 0) { page--; sfx('click'); render(); } };
    if (fn) fn.onclick = () => { sfx('confirm'); closeModal(); back?.(); };
  };
  render();
}

// ---------------------------------------------------------------- stats
function openStats() {
  const st = data.stats;
  const rate = st.hands ? Math.round((st.wins / st.hands) * 100) : 0;
  const cell = (k: Key, v: string | number) => `<div class="stat"><b>${v}</b><span>${t(k)}</span></div>`;
  const awards = AWARDS.map((a) => {
    const got = data.awards.includes(a);
    return `<div class="aw${got ? ' got' : ''}"><div class="medal">${mini(AWARD_TILE[a])}</div><div><b>${t(`a_${a}` as Key)}</b><small>${t(`a_${a}_d` as Key)}</small></div></div>`;
  }).join('');
  openModal(`<div class="panel stats"><button class="x" data-close aria-label="${t('close')}">×</button><h2>${t('stats')}</h2><div class="scroll">
    <div class="statgrid">${cell('gamesPlayed', st.games)}${cell('handsWon', st.wins)}${cell('winRate', rate + '%')}${cell('bestFan', st.bestFan + ' ' + t('fan'))}${cell('selfDraws', st.selfDraws)}${cell('firstPlaces', st.firsts)}${cell('handsPlayed', st.hands)}${cell('bestStreak', st.bestDailyStreak)}</div>
    <h3>${t('awards')} <small>${data.awards.length}/${AWARDS.length}</small></h3><div class="awgrid">${awards}</div></div></div>`);
}

// ---------------------------------------------------------------- customizer
function openCustomizer(back?: () => void) {
  const th = data.theme;
  const unlocked = (p: (typeof PRESETS)[number]) => !p.unlock || data.awards.includes(p.unlock);
  const sw = (key: 'felt' | 'face' | 'back', list: string[]) =>
    `<div class="swatches" data-key="${key}">${list.map((c) => `<button class="sw${th[key] === c ? ' on' : ''}" data-c="${c}" style="--c:${c}" aria-label="${c}"></button>`).join('')}<label class="sw pick" style="--c:${th[key]}"><input type="color" value="${th[key]}"><span>+</span></label></div>`;
  const presetCard = (p: (typeof PRESETS)[number]) => {
    const u = unlocked(p);
    return `<button class="preset${data.themeId === p.id ? ' on' : ''}${u ? '' : ' locked'}" data-p="${p.id}" style="--pf:${p.theme.felt};--pb:${p.theme.back};--pc:${p.theme.face}">
      <span class="pv"><i class="f"></i><i class="b"></i></span><span class="pn">${t(`t_${p.id}` as Key)}</span>${u ? '' : `<span class="lk"><svg viewBox="0 0 24 24" width="18" height="18"><rect x="5" y="11" width="14" height="10" rx="2.5" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.4"/></svg></span>`}</button>`;
  };
  const render = () => {
    openModal(`<div class="panel custom"><button class="x" data-close aria-label="${t('close')}">×</button><h2>${t('customize')}</h2>
      <div class="cust-wrap">
        <div class="cust-preview" data-scene="${th.scene}"><div class="cp-felt"><div class="cp-tiles">${[0, 13, 22, 27, 31, 32].map((k) => mini(k)).join('')}</div><div class="cp-tiles backs">${[-1, -1, -1, -1].map((k) => mini(k)).join('')}</div></div></div>
        <div class="cust-ctl scroll">
          <h3>${t('presets')}</h3><div class="presets">${PRESETS.map(presetCard).join('')}</div>
          <h3>${t('felt')}</h3>${sw('felt', FELT_SWATCHES)}
          <h3>${t('tileFace')}</h3>${sw('face', FACE_SWATCHES)}
          <h3>${t('tileBack')}</h3>${sw('back', BACK_SWATCHES)}
          <h3>${t('tablePattern')}</h3><div class="pats">${CLOTH_PATTERNS.map((p) => `<button class="pat${th.cloth === p ? ' on' : ''}" data-cloth="${p}" title="${t(`c_${p}` as Key)}" aria-label="${t(`c_${p}` as Key)}" aria-pressed="${th.cloth === p}"><i class="pv cloth" style="background-image:url(${clothSwatch(th, p)})"></i><span>${t(`c_${p}` as Key)}</span></button>`).join('')}</div>
          <h3>${t('pattern')}</h3><div class="pats">${BACK_PATTERNS.map((p) => `<button class="pat${th.pattern === p ? ' on' : ''}" data-pat="${p}" title="${t(`p_${p}` as Key)}" aria-label="${t(`p_${p}` as Key)}" aria-pressed="${th.pattern === p}"><i class="pv back">${backSwatchSVG(th, p)}</i><span>${t(`p_${p}` as Key)}</span></button>`).join('')}</div>
          <h3>${t('scene')}</h3><div class="scenes">${SCENES.map((s) => `<button class="scn${th.scene === s ? ' on' : ''}" data-scn="${s}" data-scene="${s}"><span>${t(`s_${s}` as Key)}</span></button>`).join('')}</div>
        </div>
      </div></div>`, true, back);
    $$('.preset', modal).forEach((b) => (b.onclick = () => {
      const p = PRESETS.find((x) => x.id === b.dataset.p)!;
      if (!unlocked(p)) { sfx('back'); toast(`<div><small>${t('t_' + p.id as Key)}</small><b>${t('unlockBy', { a: t(`a_${p.unlock}` as Key) })}</b></div>`); return; }
      data.theme = { ...p.theme };
      data.themeId = p.id;
      commit();
    }));
    $$('.swatches', modal).forEach((g) => {
      const key = g.dataset.key as 'felt' | 'face' | 'back';
      $$('button.sw', g).forEach((b) => (b.onclick = () => { data.theme[key] = b.dataset.c!; custom(); }));
      const inp = $('input', g) as HTMLInputElement;
      inp.oninput = () => { data.theme[key] = inp.value; applyLook(); (inp.parentElement as HTMLElement).style.setProperty('--c', inp.value); };
      inp.onchange = () => { data.theme[key] = inp.value; custom(); };
    });
    $$('[data-pat]', modal).forEach((b) => (b.onclick = () => { data.theme.pattern = b.dataset.pat as Theme['pattern']; custom(); }));
    $$('[data-cloth]', modal).forEach((b) => (b.onclick = () => { data.theme.cloth = b.dataset.cloth as Theme['cloth']; custom(); }));
    if (table instanceof Table3D) {
      const f = $('.cp-felt', modal) as HTMLElement;
      f.style.background = `url(${table.feltPreview(th, 512)}) center / cover no-repeat`;
      f.style.boxShadow = `inset 0 0 0 7px ${th.wood}, inset 0 0 0 9px rgba(0,0,0,.35), 0 10px 24px rgba(0,0,0,.3)`;
    }
    $$('[data-scn]', modal).forEach((b) => (b.onclick = () => { data.theme.scene = b.dataset.scn as Theme['scene']; custom(); }));
  };
  const custom = () => { data.themeId = 'custom'; award('custom'); commit(); };
  const commit = () => {
    sfx('select');
    applyLook();
    persist();
    const sc = (modal.querySelector('.cust-ctl') as HTMLElement)?.scrollTop ?? 0;
    render();
    const ctl = modal.querySelector('.cust-ctl') as HTMLElement;
    if (ctl) ctl.scrollTop = sc;
    if (game) draw();
  };
  render();
}

// ---------------------------------------------------------------- online rooms (play with friends)
const hostIds = new IdMap();
let askId = 0;
const asking = new Map<number, { seat: number; done: (a: unknown) => void }>();
const micSVG = (on: boolean) => `<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4"/>${on ? '' : '<path d="M4 4l16 16"/>'}</svg>`;
const friendsSVG = `<svg class="bi" viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.2"/><circle cx="17" cy="9" r="2.6"/><path d="M3 19c.6-3.4 3-5 6-5s5.4 1.6 6 5M14.5 14.6c2.8-.6 5.6.8 6.5 4.4"/></svg>`;

addEventListener('pagehide', () => leaveRoom());

function leaveRoom() {
  if (!room) return;
  const r = room;
  room = null;
  onlineSeats = [0, 1, 2, 3];
  for (const w of asking.values()) w.done(null);
  asking.clear();
  r.onLeave = () => {};
  r.close();
  ui.talk = undefined;
  ui.names = names();
}

async function toggleMic() {
  if (!room) return;
  try {
    if (room.mic) room.micOff();
    else await room.micOn();
    sfx('click');
  } catch {
    toast(`<div><b>${t('micBlocked')}</b></div>`);
  }
  if (game) { renderHud(); draw(); } else if (modal.querySelector('.lobby')) openLobby();
}

/** Host side: a friend's seat. Their answer comes over the data link; if they leave, a bot takes over. */
function remoteAgent(seat: number, my: number, diff: string): Agent {
  const bot = aiAgent(diff as Parameters<typeof makeAI>[0], my);
  const ask = (m: Record<string, unknown>) => new Promise<unknown>((done) => {
    if (!room?.connected(seat)) { done(null); return; }
    const id = ++askId;
    asking.set(id, { seat, done });
    room.send({ ...m, t: m.t as string, rid: id }, seat);
  });
  return {
    async draw(_g, _p, back) {
      await gate(my);
      await ask({ t: 'draw', back });
    },
    async self(g, p, opts) {
      await gate(my);
      const a = (await ask({ t: 'self', o: opts })) as SelfAction | null;
      await gate(my);
      if (a?.type === 'discard') {
        const id = hostIds.back(a.id);
        if (g.players[p].hand.some((x) => x.id === id)) return { type: 'discard', id };
      } else if (a?.type === 'tsumo' && opts.tsumo) return a;
      else if (a?.type === 'kong' && (a.added ? opts.addedKongs : opts.concealedKongs).includes(a.k)) return a;
      return bot.self(g, p, opts);
    },
    async claim(g, p, tile, from, opts) {
      await gate(my);
      const c = (await ask({ t: 'claim', tile: { id: hostIds.out(tile.id), k: tile.k }, from: (from - seat + 4) % 4, o: opts })) as ClaimChoice | null;
      await gate(my);
      if (c) {
        if (c.type === 'pass' || (c.type === 'win' && opts.win) || (c.type === 'pung' && opts.pung) || (c.type === 'kong' && opts.kong) || (c.type === 'chow' && c.chow !== undefined && opts.chows.includes(c.chow))) return c;
      }
      return bot.claim(g, p, tile, from, opts);
    },
  };
}

function hostMsg(m: { t: string; rid?: number; a?: unknown }, seat: number) {
  if (m.t !== 'act' || m.rid === undefined) return;
  const w = asking.get(m.rid);
  if (w && w.seat === seat) { asking.delete(m.rid); w.done(m.a ?? null); }
}

/** Title: "Play with friends" — create a room or join one by code. */
function openFriends(code = '') {
  leaveRoom();
  playMusic('lobby');
  const nm = esc(data.settings.name || '');
  openModal(`<div class="panel friends"><button class="x" data-close aria-label="${t('close')}">×</button>
    <h2>${t('friends')}</h2>
    <p class="sub">${t('friendsSub')}</p>
    <label class="fld"><span>${t('yourName')}</span><input class="in-name" maxlength="16" autocomplete="nickname" value="${nm}" placeholder="${t('you')}"></label>
    <button class="btn primary b-create">${t('createRoom')}</button>
    <div class="or"><span>${t('orJoin')}</span></div>
    <div class="joinrow"><input class="in-code" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="${t('roomCode')}" aria-label="${t('roomCode')}" value="${esc(code)}"><button class="btn b-join">${t('join')}</button></div>
    <p class="note status" role="status"></p></div>`, true, () => playMusic('title'));
  const nameIn = $('.in-name', modal) as HTMLInputElement;
  const codeIn = $('.in-code', modal) as HTMLInputElement;
  const status = $('.status', modal);
  const busy = (v: boolean) => $$('.b-create, .b-join', modal).forEach((b) => ((b as HTMLButtonElement).disabled = v));
  const myName = () => {
    const n = nameIn.value.trim().slice(0, 16);
    data.settings.name = n;
    persist();
    return n || (getLang() === 'en' ? 'Guest' : 'Tamu');
  };
  codeIn.oninput = () => { codeIn.value = cleanCode(codeIn.value); };
  $('.b-create', modal).onclick = async () => {
    sfx('confirm');
    busy(true);
    status.textContent = t('connecting');
    const r = new Room(true);
    try {
      await r.create(myName());
      room = r;
      wireRoom(r);
      openLobby();
    } catch {
      r.close();
      busy(false);
      status.textContent = t('netFail');
    }
  };
  const join = async () => {
    const c = cleanCode(codeIn.value);
    if (c.length < 5) { codeIn.focus(); status.textContent = t('codeShort'); return; }
    sfx('confirm');
    busy(true);
    status.textContent = t('connecting');
    const r = new Room(false);
    try {
      room = r;
      wireRoom(r);
      await r.join(c, myName());
      openLobby();
    } catch (e) {
      if (room === r) room = null;
      r.close();
      busy(false);
      const why = (e as Error).message;
      status.textContent = why === 'full' ? t('roomFull') : why === 'started' ? t('roomStarted') : why === 'noroom' ? t('noRoom') : why === 'timeout' ? t('netBlocked') : t('netFail');
    }
  };
  $('.b-join', modal).onclick = join;
  codeIn.onkeydown = (e) => { if (e.key === 'Enter') void join(); };
  if (code) codeIn.focus();
}

function wireRoom(r: Room) {
  r.onLobby = () => {
    if (room !== r) return;
    if (game) { ui.names = names(); draw(); }
    else if (modal.querySelector('.lobby')) openLobby();
  };
  r.onSpeak = () => {
    if (room !== r) return;
    if (game) draw();
    else $$('.lobby .seat', modal).forEach((el) => el.classList.toggle('speaking', r.speaking.has(Number(el.dataset.s))));
  };
  r.onError = () => {};
  if (r.host) {
    r.onMsg = hostMsg;
    r.onLeave = (seat) => {
      for (const [id, w] of asking) if (w.seat === seat) { asking.delete(id); w.done(null); }
      if (game) toast(`<div><b>${t('leftBot', { name: esc(r.seats[seat].name) })}</b></div>`);
    };
  } else {
    r.onMsg = (m) => {
      if (m.t === 'start') startGuest(r, m.rules);
    };
    r.onLeave = () => {
      if (room !== r) return;
      toTitle();
      toast(`<div><b>${t('hostLeft')}</b></div>`);
    };
  }
}

function shareLink(code: string) {
  // the apps (app://, https://localhost) have no public address: point friends at the itch page, the code is in the text
  if (isAndroid || location.protocol === 'app:') return 'https://gianneangely.itch.io/tea-and-tiles';
  const u = new URL(location.href);
  u.search = `?room=${code}`;
  u.hash = '';
  return u.toString();
}

async function copyText(s: string) {
  try { await navigator.clipboard.writeText(s); return true; } catch { /* iframe without clipboard permission */ }
  const ta = document.createElement('textarea');
  ta.value = s;
  ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* ignore */ }
  ta.remove();
  return ok;
}

/** Lobby: code + share, four seats, mic, and Start for the host. */
function openLobby() {
  const r = room;
  if (!r) return;
  const seatRow = (s: number) => {
    const st = r.seats[s];
    const me = s === r.me;
    const who = st?.peer ? `${esc(st.name)}${me ? ` <small>(${t('you')})</small>` : ''}` : `<span class="empty">${t('seatOpen')}</span>`;
    const tag = s === 0 ? `<span class="tag">${t('roomHost')}</span>` : st?.peer ? '' : `<span class="tag soft">${t('botTag')}</span>`;
    const mic = st?.peer ? `<span class="mi${st.mic ? ' on' : ''}" title="${st.mic ? t('micOn') : t('micOff')}">${micSVG(st.mic)}</span>` : '';
    return `<div class="seat${st?.peer ? '' : ' open'}${r.speaking.has(s) ? ' speaking' : ''}" data-s="${s}"><span class="av" style="background-image:url(${AVATARS[s]})"></span><span class="nm">${who}</span>${tag}${mic}</div>`;
  };
  const full = r.seats.filter((s) => s.peer).length;
  openModal(`<div class="panel lobby"><button class="x" data-close aria-label="${t('leave')}">×</button>
    <h2>${t('room')}</h2>
    <div class="codebox"><span class="code" aria-label="${t('roomCode')}">${r.code.split('').map((c) => `<b>${c}</b>`).join('')}</span>
      <button class="ib b-copy" aria-label="${t('copyCode')}" title="${t('copyCode')}"><svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg></button>
      <button class="ib b-share" aria-label="${t('shareLink')}" title="${t('shareLink')}"><svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg></button></div>
    <p class="sub">${t('lobbySub')}</p>
    <div class="seats">${[0, 1, 2, 3].map(seatRow).join('')}</div>
    <div class="btnrow">
      <button class="btn b-mic${r.mic ? ' on' : ''}" aria-pressed="${!!r.mic}">${micSVG(!!r.mic)}<span>${r.mic ? t('micOn') : t('micOff')}</span></button>
      ${r.host ? `<button class="btn primary b-start">${full > 1 ? t('startGame') : t('startBots')}</button>` : `<span class="wait">${t('waitHost')}</span>`}
    </div></div>`, false);
  $('[data-close]', modal).onclick = () => { sfx('back'); leaveRoom(); closeModal(); if (!game) playMusic('title'); };
  $('.b-copy', modal).onclick = async () => { sfx('click'); toast(`<div><b>${(await copyText(r.code)) ? t('copied') : r.code}</b></div>`); };
  $('.b-share', modal).onclick = async () => {
    sfx('click');
    const url = shareLink(r.code);
    const text = t('shareText', { code: r.code });
    if (navigator.share) { try { await navigator.share({ title: 'Tea & Tiles', text, url }); return; } catch { /* closed or blocked: copy instead */ } }
    toast(`<div><b>${(await copyText(`${text} ${url}`)) ? t('linkCopied') : esc(url)}</b></div>`);
  };
  $('.b-mic', modal).onclick = () => void toggleMic();
  const st = modal.querySelector<HTMLElement>('.b-start');
  if (st) st.onclick = () => { sfx('confirm'); newGame({ online: true }); };
}

/** Guest: mirror the host's table. Events arrive in order; answers go back with the request id. */
function startGuest(r: Room, rules: Game['rules']) {
  session++;
  const my = session;
  setPaused(false);
  closeModal();
  screen.innerHTML = '';
  screen.className = '';
  document.body.classList.add('ingame');
  setAwake(true);
  playMusic('game');
  handsShown = 0;
  daily = null;
  game = new Game(rules, 1);
  onlineSeats = [0, 1, 2, 3].map((i) => (i + r.me) % 4);
  ui.names = names();
  layout();
  renderHud();
  const hook = makeHook(my);
  const agent = Q.get('auto') ? aiAgent('hard', my) : humanAgent(my);
  const known = new Map<number, number>();
  let chain = Promise.resolve();
  const handle = async (m: { t: string; [k: string]: unknown }) => {
    if (my !== session) return;
    const g = game!;
    if (m.t === 'ev') {
      const e = m.e as GameEvent;
      if (e.t === 'deal') { known.clear(); if (modal.querySelector('.result')) closeModal(); }
      const changed = applyView(g, m.v as View, known);
      if (e.t !== 'deal') for (const [id, k] of changed) table.setKind(id, k);
      await hook(e);
    } else if (m.t === 'draw') {
      // the host waits for this guest to draw by hand; the guest picks the tile its own view says is next
      await agent.draw?.(g, 0, !!m.back);
      r.send({ t: 'act', rid: m.rid, a: null });
    } else if (m.t === 'self') {
      const a = await agent.self(g, 0, m.o as SelfOptions);
      r.send({ t: 'act', rid: m.rid, a });
    } else if (m.t === 'claim') {
      const tl = m.tile as Tile;
      const tile = g.lastDiscard?.tile.id === tl.id ? g.lastDiscard.tile : tl;
      const c = await agent.claim(g, 0, tile, m.from as number, m.o as ClaimOptions);
      r.send({ t: 'act', rid: m.rid, a: c });
    } else if (m.t === 'result') {
      const res = m.r as HandResult;
      (m.sc as number[]).forEach((v, i) => (g.players[i].score = v));
      recordHand(res);
      await showHandResult(res, !!m.last, my);
    } else if (m.t === 'over') {
      g.over = true;
      finishGame('normal');
    }
  };
  r.onMsg = (m) => {
    chain = chain.then(() => handle(m)).catch((e) => { if (!(e instanceof Abort)) console.error(e); });
  };
}

// ---------------------------------------------------------------- dev / test hooks
declare global { interface Window { __tt: unknown } }
window.__tt = {
  get game() { return game; },
  get room() { return room; },
  openFriends,
  ui, data, table, newGame, toTitle, draw, openSettings, openCustomizer, openHowTo, openStats, openPause, award,
  setSpeed: (v: 'slow' | 'normal' | 'fast') => { data.settings.speed = v; },
  showHandResult: (r: HandResult) => showHandResult(r, false, session),
};

// ---------------------------------------------------------------- go
applyLook();
setVolumes(data.settings.sfx, data.settings.music);
layout();
toTitle();
// test hooks: ?screen=game|daily|settings|custom|howto|stats|gameover|result  &auto=1 (AI plays the human seat)  &lang=id  &theme=<preset>
{
  const l = Q.get('lang');
  if (l === 'en' || l === 'id') { setLang(l); ui.names = names(); toTitle(); }
  const th = Q.get('theme');
  const p = PRESETS.find((x) => x.id === th);
  if (p) { data.theme = { ...p.theme }; if (!p.unlock) data.themeId = p.id; applyLook(); }
  const vq = Q.get('view');
  if (vq === 'seat' || vq === 'top') { data.settings.view = vq; layout(); }
  const sp = Q.get('speed');
  if (sp === 'fast' || sp === 'slow' || sp === 'normal') data.settings.speed = sp;
  const sc = Q.get('screen');
  if (sc === 'game') newGame();
  else if (sc === 'daily') newGame({ daily: true });
  else if (sc === 'settings') openSettings();
  else if (sc === 'custom') openCustomizer();
  else if (sc === 'howto') openHowTo();
  else if (sc === 'stats') openStats();
  else if (sc === 'gameover') { newGame(); showGameOver([2, 0, 1, 3]); }
  else if (sc === 'result') {
    newGame();
    const my = session;
    setTimeout(() => void showHandResult({ winner: 0, from: 1, selfDrawn: false, winTile: game!.players[0].hand[0] ?? null, deltas: [96, -64, -16, -16],
      score: { fan: 6, limit: false, items: [{ key: 'concealed', fan: 1 }, { key: 'dragonPung', fan: 1, count: 2 }, { key: 'halfFlush', fan: 3 }, { key: 'seatWind', fan: 1 }] } }, false, my), 3000);
  }
  const rc = Q.get('room');
  if (rc) openFriends(cleanCode(rc));
}
