// What each online seat may see. The host keeps the real game; every guest gets a copy turned so that
// their seat is 0, with tile ids shuffled per hand and every tile they cannot see sent as a blank.
import type { Game, HandResult } from '../engine/game';
import type { GameEvent } from '../engine/loop';
import type { Meld } from '../engine/scoring';
import type { Tile } from '../engine/tiles';

/** Kind sent for tiles a seat cannot see (only ever drawn face down). */
export const HIDDEN = 33;
type T = [number, number]; // [id, kind]
type M = { ty: Meld['type']; k: number; t: T[]; c: boolean; f: number | null; ci?: number };
export interface View {
  d: number; rw: number; ds: number; hn: number; tu: number; ft: boolean; ov: boolean;
  ld: { t: T; f: number } | null;
  w: number[]; // wall ids (face down)
  P: { h: T[]; m: M[]; d: T[]; f: T[]; c: number[]; l: T | null; s: number }[];
}

/** Per-hand random id map, shared by all guests (ids must not tell kinds apart). */
export class IdMap {
  fw: number[] = [];
  bw = new Map<number, number>();
  shuffle(n = 160) {
    const a = Array.from({ length: n }, (_, i) => i);
    const r = crypto.getRandomValues(new Uint32Array(n));
    for (let i = n - 1; i > 0; i--) { const j = r[i] % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    this.fw = a;
    this.bw = new Map(a.map((v, i) => [v, i]));
  }
  out(id: number) { return this.fw[id] ?? id; }
  back(id: number) { return this.bw.get(id) ?? -1; }
}

const rot = (p: number, seat: number) => (p - seat + 4) % 4;

export function viewFor(g: Game, seat: number, ids: IdMap, reveal: boolean): View {
  const T = (x: Tile, show = true): T => [ids.out(x.id), show ? x.k : HIDDEN];
  const meld = (m: Meld): M => ({ ty: m.type, k: m.k, t: m.tiles.map((x) => T(x)), c: m.concealed, f: m.from === null ? null : rot(m.from, seat), ci: m.claimedId === undefined ? undefined : ids.out(m.claimedId) });
  const P = [0, 1, 2, 3].map((i) => {
    const real = (i + seat) % 4;
    const pl = g.players[real];
    const mine = i === 0 || reveal;
    const h = pl.hand.map((x) => T(x, mine));
    if (!mine) h.sort((a, b) => a[0] - b[0]); // real order is sorted by kind: do not send it
    return { h, m: pl.melds.map(meld), d: pl.discards.map((x) => T(x)), f: pl.flowers.map((x) => T(x)), c: [...pl.claimed].map((x) => ids.out(x)), l: pl.lastDraw ? T(pl.lastDraw, mine) : null, s: pl.score };
  });
  return {
    d: rot(g.dealer, seat), rw: g.roundWind, ds: g.dealerships, hn: g.handNo, tu: rot(g.turn, seat), ft: g.firstTurn, ov: g.over,
    ld: g.lastDiscard ? { t: T(g.lastDiscard.tile), f: rot(g.lastDiscard.from, seat) } : null,
    w: g.wall.map((x) => ids.out(x.id)),
    P,
  };
}

/** Guest: write a view into the local game. Returns tiles whose kind changed (now known). */
export function applyView(g: Game, v: View, known: Map<number, number>): [number, number][] {
  const changed: [number, number][] = [];
  const pool = new Map<number, Tile>();
  const tile = ([id, k]: T): Tile => {
    const prev = known.get(id);
    if (prev !== undefined && prev !== k && k !== HIDDEN) changed.push([id, k]);
    if (k !== HIDDEN || prev === undefined) known.set(id, k);
    let o = pool.get(id);
    if (!o) { o = { id, k: k === HIDDEN && prev !== undefined ? prev : k }; pool.set(id, o); }
    return o;
  };
  g.dealer = v.d; g.roundWind = v.rw; g.dealerships = v.ds; g.handNo = v.hn; g.turn = v.tu; g.firstTurn = v.ft; g.over = v.ov;
  v.P.forEach((p, i) => {
    const pl = g.players[i];
    pl.hand = p.h.map(tile);
    pl.melds = p.m.map((m) => ({ type: m.ty, k: m.k, tiles: m.t.map(tile), concealed: m.c, from: m.f, ...(m.ci === undefined ? {} : { claimedId: m.ci }) }));
    pl.discards = p.d.map(tile);
    pl.flowers = p.f.map(tile);
    pl.claimed = new Set(p.c);
    pl.lastDraw = p.l ? tile(p.l) : null;
    pl.score = p.s;
  });
  g.wall = v.w.map((id) => tile([id, HIDDEN]));
  g.lastDiscard = v.ld ? { tile: tile(v.ld.t), from: v.ld.f } : null;
  return changed;
}

/** Event for a seat: seats turned, ids mapped, other players' draws hidden. */
export function eventFor(e: GameEvent, seat: number, ids: IdMap): GameEvent {
  const T = (x: Tile, show = true): Tile => ({ id: ids.out(x.id), k: show ? x.k : HIDDEN });
  const meld = (m: Meld): Meld => ({ ...m, tiles: m.tiles.map((x) => T(x)), from: m.from === null ? null : rot(m.from, seat), claimedId: m.claimedId === undefined ? undefined : ids.out(m.claimedId) });
  switch (e.t) {
    case 'deal': return e;
    case 'flower': return { ...e, p: rot(e.p, seat), tile: T(e.tile) };
    case 'draw': return { ...e, p: rot(e.p, seat), tile: T(e.tile, e.p === seat) };
    case 'discard': return { ...e, p: rot(e.p, seat), tile: T(e.tile) };
    case 'claim': return { ...e, p: rot(e.p, seat), from: rot(e.from, seat), meld: meld(e.meld) };
    case 'kong': return { ...e, p: rot(e.p, seat), meld: meld(e.meld) };
    case 'win': case 'exhausted': return { ...e, result: resultFor(e.result, seat, ids) };
  }
}

export function resultFor(r: HandResult, seat: number, ids: IdMap): HandResult {
  const d = [0, 1, 2, 3].map((i) => r.deltas[(i + seat) % 4]);
  return { ...r, winner: r.winner === null ? null : rot(r.winner, seat), from: r.from === null ? null : rot(r.from, seat), deltas: d, winTile: r.winTile ? { id: ids.out(r.winTile.id), k: r.winTile.k } : null };
}
