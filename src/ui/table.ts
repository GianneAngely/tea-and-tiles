import type { Game } from '../engine/game';
import { glyphSVG, tileBackSVG, tileFaceSVG } from '../render/tileArt';
import { t, type Key } from './i18n';

export const BASE_W = 96, BASE_H = 132; // tile element base size (scaled down with transforms, stays crisp)

export interface UIState {
  selected: number | null;
  canDiscard: boolean;
  glow: Set<number>; // tiles to glow (claimable discard, hint, waits)
  hintId: number | null;
  reveal: boolean;
  winner: number | null;
  winTileId: number | null;
  labels: boolean;
  turn: number | null;
  names: string[];
  avatars: string[];
  /** online voice per seat: 0 no mic, 1 mic on, 2 speaking */
  talk?: number[];
  dealerSeat: number;
  /** own hand, left to right, as the player arranged it (tile ids) */
  order?: number[];
  /** wall tile to draw by hand (glows, lifts, only pickable wall tile) */
  drawId?: number | null;
  /** discard that can be claimed (tap it for the choices) */
  claimId?: number | null;
  /** turn / claim timer: seat, total seconds and seconds left (ring + number on that seat's badge) */
  timer?: { seat: number; secs: number; left: number } | null;
}

/** Turn timer on a badge: ring fill, soft warning colour for the last 5 s; returns the number chip (or ''). */
export function timerBadge(b: HTMLElement, s: number, ui: UIState): string {
  const tm = ui.timer?.seat === s ? ui.timer : null;
  b.classList.toggle('timer', !!tm);
  b.classList.toggle('warn', !!tm && Math.ceil(tm.left) <= 5);
  if (!tm) return '';
  b.style.setProperty('--tleft', (tm.left / tm.secs).toFixed(3));
  return `<div class="tclock">${Math.ceil(tm.left)}</div>`;
}

/** Own hand in the player's order; the drawn tile keeps a small gap while it is still the rightmost. */
export function ownHand(hand: { id: number; k: number }[], lastDrawId: number | null, order: number[] | undefined) {
  const pos = new Map((order ?? []).map((id, i) => [id, i]));
  const tiles = order ? [...hand].sort((a, b) => (pos.get(a.id) ?? 999 + a.k) - (pos.get(b.id) ?? 999 + b.k)) : [...hand];
  if (!order && lastDrawId !== null) { const i = tiles.findIndex((x) => x.id === lastDrawId); if (i >= 0) tiles.push(...tiles.splice(i, 1)); }
  const gapAt = lastDrawId !== null && tiles.length && tiles[tiles.length - 1].id === lastDrawId ? tiles.length - 1 : -1;
  return { tiles, gapAt };
}

interface Place { x: number; y: number; rot: number; w: number; up: boolean; z: number; cls?: string; op?: number }

const ROT = [0, -90, 180, 90];
const rotVec = (x: number, y: number, deg: number): [number, number] => {
  const r = (deg * Math.PI) / 180, c = Math.round(Math.cos(r)), s = Math.round(Math.sin(r));
  return [x * c - y * s, x * s + y * c];
};

export interface Layout {
  W: number; H: number; land: boolean; pad: number;
  HW: number; OW: number; DW: number; MW: number;
  cx: number; cy: number; box: number;
  center: { l: number; t: number; r: number; b: number };
  handY: number; meldRowY: number; stripY: number;
  sideX: number; topY: number; sideMid: number;
  sideCols: number; sideRows: number; vCols: number; vRows: number;
}

export const STRIP_H = 40;

export function computeLayout(W: number, H: number): Layout {
  const land = W / H > 1.12;
  const pad = Math.max(8, Math.round(Math.min(W, H) * 0.018));
  const HW = land ? Math.min((W - 2 * pad) / 16.2, H * 0.098) : Math.min((W - 2 * pad) / 14.6, H * 0.068);
  const HH = HW * 1.375;
  const labelSpace = HW * 0.34;
  // side columns live between the top row and the human hand
  const sideAvail = H - pad - (HH + labelSpace + pad) - (pad + HW * 0.56 * 1.375) - pad * 2;
  const btn = land ? 0 : 2 * (pad + 40 + 6); // portrait: keep the top row clear of the corner buttons
  const OW = land ? Math.min(HW * 0.56, sideAvail / 15.6) : Math.min(HW * 0.8, (W - btn) / 14.6);
  const OH = OW * 1.375;
  const MW = land ? HW * 0.8 : HW * 0.86;
  const handY = H - pad - labelSpace - HH / 2;
  const meldRowY = land ? handY : handY - HH / 2 - MW * 1.375 / 2 - pad * 0.8;
  const stripY = (land ? handY - HH / 2 : meldRowY - MW * 1.375 / 2) - pad * 0.7; // bottom edge of the helper strip
  const bottomEdge = stripY - STRIP_H - pad;
  const topY = pad + OH / 2;
  const sideX = pad + OH / 2;
  const center = { l: pad + OH + pad, t: pad + OH + pad, r: W - pad - OH - pad, b: bottomEdge };
  const cw = center.r - center.l, ch = center.b - center.t;
  // pond shapes (cols along the box edge, rows away from it): pick whichever gives the biggest tiles
  const badgeW = land ? 2 * (168 + 8) : 0; // landscape badges sit in the centre's corners
  // short landscape (phones): ponds run wider and shallower
  const shapes = !land ? [[8, 3, 6, 4], [10, 2, 6, 4]] : ch < 320 ? [[6, 4, 6, 4], [5, 5, 12, 2], [6, 4, 9, 3]] : [[6, 4, 6, 4]];
  const badgeH = land ? 0 : 2 * 64; // portrait badges sit in the centre's corners
  let best = { DW: 0, sideCols: 6, sideRows: 4, vCols: 6, vRows: 4 };
  for (const [sideCols, sideRows, vCols, vRows] of shapes) {
    const extX = Math.max(4.6 + 2 * (0.25 + sideRows * 1.31), 2 * (vCols - 2.3) + 0.5);
    const extY = Math.max(4.6 + 2 * (0.25 + vRows * 1.31), 2 * (sideCols - 2.3) + 0.5);
    const dw = Math.min(cw / (extX + 0.3), (cw - badgeW) / (extX - 0.5), ch / (extY + 0.3), (ch - badgeH) / (extY - 0.5));
    if (dw > best.DW * 1.05) best = { DW: dw, sideCols, sideRows, vCols, vRows };
  }
  const { DW, sideCols, sideRows, vCols, vRows } = best;
  const box = DW * 4.6;
  return {
    W, H, land, pad, HW, OW, DW, MW, box,
    cx: (center.l + center.r) / 2, cy: (center.t + center.b) / 2,
    center, handY, meldRowY, stripY, sideX, topY, sideCols, sideRows, vCols, vRows,
    sideMid: land ? (topY + OH / 2 + (handY - HH / 2)) / 2 : (center.t + center.b) / 2,
  };
}

export class Table {
  root: HTMLElement;
  layer: HTMLElement;
  tiles = new Map<number, HTMLElement>();
  faces = new Set<number>();
  badges: HTMLElement[] = [];
  centerBox: HTMLElement;
  L!: Layout;
  onTileClick: (id: number) => void = () => {};
  onTileHover: (id: number | null) => void = () => {};
  onReorder: (id: number, to: number) => void = () => {};
  onFlick: (id: number) => void = () => {};

  constructor(root: HTMLElement) {
    this.root = root;
    root.innerHTML = '';
    const felt = document.createElement('div');
    felt.className = 'felt';
    root.appendChild(felt);
    this.centerBox = document.createElement('div');
    this.centerBox.className = 'centerbox';
    root.appendChild(this.centerBox);
    this.layer = document.createElement('div');
    this.layer.className = 'tiles';
    root.appendChild(this.layer);
    for (let s = 0; s < 4; s++) {
      const b = document.createElement('div');
      b.className = `badge seat${s}`;
      root.appendChild(b);
      this.badges.push(b);
    }
    this.layer.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest('.tile') as HTMLElement | null;
      if (el && el.classList.contains('mine')) this.onTileClick(Number(el.dataset.id));
    });
    this.layer.addEventListener('pointerover', (e) => {
      const el = (e.target as HTMLElement).closest('.tile') as HTMLElement | null;
      if ((e as PointerEvent).pointerType === 'mouse') this.onTileHover(el && el.classList.contains('mine') ? Number(el.dataset.id) : null);
    });
    this.layer.addEventListener('pointerleave', () => this.onTileHover(null));
  }

  /** Online guests: a tile that was sent face down is now known. */
  setKind(id: number, k: number) {
    const el = this.tiles.get(id);
    if (!el || el.dataset.k === String(k)) return;
    el.dataset.k = String(k);
    if (this.faces.has(id)) { el.querySelector('svg')?.remove(); el.insertAdjacentHTML('afterbegin', tileFaceSVG(k)); }
  }

  /** Create elements for a fresh set of tiles (each hand). */
  reset(ids: { id: number; k: number }[]) {
    this.layer.innerHTML = '';
    this.tiles.clear();
    this.faces.clear();
    for (const { id, k } of ids) {
      const el = document.createElement('div');
      el.className = 'tile down hidden';
      el.dataset.id = String(id);
      el.dataset.k = String(k);
      el.innerHTML = tileBackSVG() + `<span class="lbl"></span>`;
      el.style.transform = this.wallTransform();
      this.layer.appendChild(el);
      this.tiles.set(id, el);
    }
  }

  private wallTransform() {
    const L = this.L;
    if (!L) return '';
    return `translate(${L.cx - BASE_W / 2}px, ${L.cy - BASE_H / 2}px) scale(${(L.DW / BASE_W) * 0.6})`;
  }

  resize(W: number, H: number) {
    this.L = computeLayout(W, H);
    this.root.style.setProperty('--dw', `${this.L.DW}px`);
    this.root.style.setProperty('--hw', `${this.L.HW}px`);
    document.body.classList.toggle('land', this.L.land);
    document.body.classList.toggle('port', !this.L.land);
    document.body.classList.toggle('short', this.L.land && H < 500);
  }

  private place(el: HTMLElement, p: Place) {
    const s = p.w / BASE_W;
    el.style.transform = `translate(${(p.x - BASE_W / 2).toFixed(1)}px, ${(p.y - BASE_H / 2).toFixed(1)}px) rotate(${p.rot}deg) scale(${s.toFixed(4)})`;
    el.style.zIndex = String(p.z);
    el.style.opacity = p.op === undefined ? '' : String(p.op);
    if (p.up) {
      const id = Number(el.dataset.id);
      if (!this.faces.has(id)) {
        this.faces.add(id);
        el.insertAdjacentHTML('afterbegin', tileFaceSVG(Number(el.dataset.k)));
      }
    }
    el.classList.toggle('down', !p.up);
    el.classList.remove('hidden');
  }

  render(g: Game, ui: UIState) {
    const L = this.L;
    const seen = new Set<number>();
    const put = (id: number, p: Place, cls: string[] = []) => {
      const el = this.tiles.get(id);
      if (!el) return;
      seen.add(id);
      this.place(el, p);
      el.className = ['tile', p.up ? '' : 'down', ...cls].filter(Boolean).join(' ');
    };

    for (let s = 0; s < 4; s++) {
      const pl = g.players[s];
      const rot = ROT[s];
      const human = s === 0;
      const showFace = human || ui.reveal;
      // ---------- concealed hand ----------
      let w = human ? L.HW : ui.reveal ? L.OW * 1.08 : L.OW;
      if (!human) {
        // kongs make a row longer: shrink an opponent's row so it never runs past its space
        const tiles = pl.hand.length + pl.melds.reduce((a, m) => a + m.tiles.length, 0);
        const len = tiles * w + (pl.melds.length * 0.22 + 0.5 + 0.35) * w;
        const max = s === 2
          ? L.W - 2 * (2 * L.pad + L.OW * 1.375) - (L.land ? 0 : 2 * (40 + 6))
          : L.handY - L.HW * 1.375 / 2 - (L.topY + L.OW * 1.375 / 2) - 2 * L.pad;
        if (len > max) w *= max / len;
      }
      const h = w * 1.375;
      const drawn0 = pl.lastDraw && pl.hand.length % 3 === 2 ? pl.lastDraw.id : null;
      const own = s === 0 ? ownHand(pl.hand, drawn0, ui.order) : null;
      const drawn = own ? (own.gapAt >= 0 ? drawn0 : null) : drawn0;
      const hand = pl.hand.filter((x) => x.id !== drawn0);
      const order = own ? own.tiles : drawn !== null ? [...hand, pl.lastDraw!] : hand;
      const gapDrawn = w * 0.35;
      const mw = human ? L.MW : w * 1.0;
      const meldTiles = pl.melds.reduce((a, m) => a + m.tiles.length, 0);
      const meldWidth = meldTiles * mw + pl.melds.length * mw * 0.22;
      const handWidth = order.length * w + (drawn !== null ? gapDrawn : 0);
      const sameRow = !human || L.land;
      const total = handWidth + (sameRow && pl.melds.length ? meldWidth + w * 0.5 : 0);

      // seat anchor in screen coords and axis length
      let ax: number, ay: number;
      if (s === 0) { ax = L.W / 2; ay = L.handY; }
      else if (s === 1) { ax = L.W - L.sideX; ay = L.sideMid; }
      else if (s === 2) { ax = L.W / 2; ay = L.topY; }
      else { ax = L.sideX; ay = L.sideMid; }
      if (ui.reveal && !human) {
        // opened hands slide a bit toward the table so they read better
        const [ox, oy] = rotVec(0, -h * 0.2, rot);
        ax += ox; ay += oy;
      }
      const toScreen = (lx: number, ly: number): [number, number] => {
        const [dx, dy] = rotVec(lx, ly, rot);
        return [ax + dx, ay + dy];
      };
      let x = -total / 2;
      order.forEach((tile, i) => {
        if (drawn !== null && i === order.length - 1) x += gapDrawn;
        const lx = x + w / 2;
        let ly = 0;
        const sel = human && ui.selected === tile.id;
        if (sel) ly -= h * 0.22;
        if (ui.winner === s && ui.reveal) ly -= h * 0.12;
        const [sx, sy] = toScreen(lx, ly);
        const cls: string[] = [];
        if (human) {
          cls.push('mine');
          if (ui.canDiscard) cls.push('can');
          if (sel) cls.push('sel');
          if (ui.labels) cls.push('labeled');
        }
        if (ui.glow.has(tile.id)) cls.push('glow');
        if (ui.hintId === tile.id) cls.push('hint');
        if (ui.winTileId === tile.id) cls.push('wintile');
        put(tile.id, { x: sx, y: sy, rot, w, up: showFace, z: 100 + i }, cls);
        x += w;
      });
      // ---------- melds ----------
      if (pl.melds.length) {
        let mStart: number, ly: number;
        if (sameRow) { mStart = -total / 2 + handWidth + w * 0.5; ly = (h - mw * 1.375) / 2; }
        else { mStart = L.W / 2 - L.pad - meldWidth - L.W / 2; ly = L.meldRowY - L.handY; }
        if (!human && !ui.reveal) ly = (h - mw * 1.375) / 2;
        let mx = mStart;
        for (const m of pl.melds) {
          const n = m.tiles.length;
          for (let i = 0; i < n; i++) {
            const tl = m.tiles[i];
            const up = !(m.concealed && (i === 0 || i === 3));
            // every meld (kongs included) sits flush on one line
            const [sx, sy] = toScreen(mx + mw / 2 + i * mw, ly);
            put(tl.id, { x: sx, y: sy, rot, w: mw, up, z: 60 + i }, ['meld', ui.glow.has(tl.id) ? 'glow' : '']);
          }
          mx += n * mw + mw * 0.22;
        }
      }
      // ---------- flowers (small, beside the badge) ----------
      pl.flowers.forEach((f, i) => {
        // a small row right above the badge (portrait top badges: below, they touch the top edge)
        const fw = Math.max(L.DW * 0.8, 20), fh = fw * 1.375;
        const [bx, by] = this.badgeAnchor(s);
        const bh = L.land ? 54 : 62;
        const top = by - (s === 0 || s === 1 ? bh : 0); // badge top edge
        const y = L.land || s === 0 || s === 1 ? top - 4 - fh / 2 : top + bh + 4 + fh / 2;
        put(f.id, { x: bx + fw / 2 + 4 + i * fw * 1.04, y, rot: 0, w: fw, up: true, z: 40 }, ['flower']);
      });
      // ---------- discards ----------
      const side = s === 1 || s === 3;
      const cols = side ? L.sideCols : L.vCols;
      const maxRow = (side ? L.sideRows : L.vRows) - 1;
      pl.discards.forEach((tile, i) => {
        const r = Math.floor(i / cols), c = i % cols;
        const row = Math.min(r, maxRow);
        const over = r > maxRow;
        const lx = L.box / 2 - cols * L.DW + c * L.DW + L.DW / 2 + (over ? L.DW * 0.3 : 0);
        const ly = L.box / 2 + L.DW * 0.25 + row * L.DW * 1.31 + L.DW * 0.69 - (over ? L.DW * 0.25 : 0);
        const [dx, dy] = rotVec(lx, ly, rot);
        const last = g.lastDiscard?.tile.id === tile.id;
        const cls = ['disc'];
        if (last) cls.push('last');
        if (ui.glow.has(tile.id)) cls.push('glow');
        put(tile.id, { x: L.cx + dx, y: L.cy + dy, rot, w: L.DW, up: true, z: 10 + i + (over ? 30 : 0) }, cls);
      });
    }
    // everything else (the wall) stays hidden in the middle
    for (const [id, el] of this.tiles) {
      if (seen.has(id)) continue;
      el.className = 'tile down hidden';
      el.style.transform = this.wallTransform();
    }
    this.renderCenter(g, ui);
    this.renderBadges(g, ui);
  }

  badgeAnchor(s: number): [number, number] {
    const L = this.L;
    const c = L.center;
    const bw = L.land ? 168 : 50;
    const inset = L.land ? 8 : 2;
    if (s === 0) return [c.l + inset, c.b];
    if (s === 1) return [c.r - bw - inset, c.b];
    const ty = L.land ? c.t + 70 : Math.max(c.t, L.pad + 54);
    if (s === 2) return [c.r - bw - inset, ty];
    return [c.l + inset, ty];
  }

  renderCenter(g: Game, ui: UIState) {
    const L = this.L;
    const box = this.centerBox;
    box.style.left = `${L.cx - L.box / 2}px`;
    box.style.top = `${L.cy - L.box / 2}px`;
    box.style.width = box.style.height = `${L.box}px`;
    const windKey = (['windE', 'windS', 'windW', 'windN'] as Key[]);
    const winds = '東南西北';
    let html = `<div class="cb-round">${t('roundOf', { w: t(windKey[g.roundWind]) })}</div>`;
    html += `<div class="cb-wall"><b>${g.wall.length}</b><span>${t('wallLeft', { n: '' }).trim()}</span></div>`;
    for (let s = 0; s < 4; s++) {
      const sw = g.seatWind(s);
      html += `<div class="cb-seat cb-s${s}${ui.turn === s ? ' on' : ''}${g.dealer === s ? ' dealer' : ''}"><span>${glyphSVG(winds[sw])}</span></div>`;
    }
    box.innerHTML = html;
  }

  renderBadges(g: Game, ui: UIState) {
    const winds = '東南西北';
    for (let s = 0; s < 4; s++) {
      const b = this.badges[s];
      const [x, y] = this.badgeAnchor(s);
      const pl = g.players[s];
      b.style.left = `${x}px`;
      b.style.top = `${y}px`;
      b.classList.toggle('turn', ui.turn === s);
      b.classList.toggle('won', ui.winner === s);
      b.classList.toggle('mic', (ui.talk?.[s] ?? 0) > 0);
      b.classList.toggle('speaking', ui.talk?.[s] === 2);
      const clock = timerBadge(b, s, ui);
      b.innerHTML = `<div class="av" style="background-image:url(${ui.avatars[s]})"></div>` +
        `<div class="bd"><div class="nm">${ui.names[s]}</div><div class="sc">${pl.score.toLocaleString()}</div></div>` +
        `<div class="wd${g.dealer === s ? ' dealer' : ''}" title="${g.dealer === s ? t('dealer') : ''}">${glyphSVG(winds[g.seatWind(s)])}</div>` + clock;
    }
  }

  /** Screen point of a seat (for call bubbles). */
  seatPoint(s: number): [number, number] {
    const L = this.L;
    if (s === 0) return [L.W / 2, L.stripY - STRIP_H - 30]; // just above the helper strip
    if (s === 1) return [L.W - L.sideX - L.OW * 2.4, L.cy];
    if (s === 2) return [L.W / 2, L.topY + L.OW * 2.2];
    return [L.sideX + L.OW * 2.4, L.cy];
  }

  /** End of a hand: tiles fade into the middle (simple 2D take on the auto-table). */
  sweep(): number {
    this.layer.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.96)' }], { duration: 300, easing: 'ease-in', fill: 'forwards' });
    return 300;
  }

  /** Start of a hand: the table slides up into view while the console gives a little shuffle bump. */
  rise(): number {
    this.layer.getAnimations().forEach((a) => a.cancel());
    this.layer.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 600, easing: 'cubic-bezier(.2,.9,.3,1.25)' });
    this.centerBox.animate([{ transform: 'scale(1)' }, { transform: 'scale(.94)' }, { transform: 'scale(1)' }], { duration: 600, easing: 'ease-in-out' });
    return 600;
  }

  /** Screen centre of the table (win banner). */
  centerPoint(): [number, number] {
    return [this.L.cx, this.L.cy];
  }

  labelEl(id: number): HTMLElement | null {
    return this.tiles.get(id)?.querySelector('.lbl') ?? null;
  }
  stagger(ids: number[], ms: number) {
    ids.forEach((id, i) => { const el = this.tiles.get(id); if (el) el.style.transitionDelay = `${i * ms}ms`; });
    setTimeout(() => ids.forEach((id) => { const el = this.tiles.get(id); if (el) el.style.transitionDelay = ''; }), ids.length * ms + 400);
  }
  applyTheme(_t: unknown) {}
  setQuality(_q: unknown) {}

  tileRect(id: number): DOMRect | null {
    return this.tiles.get(id)?.getBoundingClientRect() ?? null;
  }
}
