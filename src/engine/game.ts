import { isWinning } from './hand';
import { payments, scoreHand, type Meld, type ScoreResult, type WinContext } from './scoring';
import { buildWall, isFlower, rng, sortTiles, toCounts, type Kind, type Tile } from './tiles';

export interface Rules {
  flowers: boolean;
  minFan: number;
  length: 'east' | 'full';
}
export const DEFAULT_RULES: Rules = { flowers: false, minFan: 0, length: 'east' };
export const START_SCORE = 2000;

export interface Player {
  hand: Tile[];
  melds: Meld[];
  discards: Tile[];
  flowers: Tile[];
  score: number;
  /** discards that were claimed by others (kept for safety reads) */
  claimed: Set<number>;
  lastDraw: Tile | null;
}

export interface HandResult {
  winner: number | null;
  from: number | null; // discarder (null = self-drawn or draw game)
  selfDrawn: boolean;
  score: ScoreResult | null;
  deltas: number[];
  winTile: Tile | null;
}

export interface SelfOptions {
  tsumo: ScoreResult | null;
  concealedKongs: Kind[];
  addedKongs: Kind[];
}
export interface ClaimOptions {
  win: ScoreResult | null;
  pung: boolean;
  kong: boolean;
  chows: Kind[]; // lowest kind of each possible chow
}
export type SelfAction = { type: 'tsumo' } | { type: 'kong'; k: Kind; added: boolean } | { type: 'discard'; id: number };
export type ClaimType = 'win' | 'kong' | 'pung' | 'chow';
export type ClaimChoice = { type: 'pass' } | { type: ClaimType; chow?: Kind };

export const hasClaim = (o: ClaimOptions) => !!o.win || o.pung || o.kong || o.chows.length > 0;

/** Priority: win > kong/pung > chow. Several wins: nearest in turn order after the discarder takes it. */
export function resolveClaims(from: number, choices: (ClaimChoice | null)[]): { p: number; choice: ClaimChoice } | null {
  const rank = (c: ClaimChoice) => (c.type === 'win' ? 3 : c.type === 'pung' || c.type === 'kong' ? 2 : c.type === 'chow' ? 1 : 0);
  let best: { p: number; choice: ClaimChoice } | null = null;
  for (let i = 1; i <= 3; i++) {
    const p = (from + i) % 4;
    const c = choices[p];
    if (!c || c.type === 'pass') continue;
    if (c.type === 'chow' && p !== (from + 1) % 4) continue; // chow only from the left player
    if (!best || rank(c) > rank(best.choice)) best = { p, choice: c };
  }
  return best;
}

export class Game {
  players: Player[] = [];
  wall: Tile[] = [];
  rules: Rules;
  dealer = 0;
  roundWind = 0;
  dealerships = 0; // how many times the deal has passed
  handNo = 0;
  turn = 0;
  firstTurn = true;
  lastDiscard: { tile: Tile; from: number } | null = null;
  over = false;
  /** the two dice rolled at the start of each hand (the first roll of a game picks the first dealer) */
  dice: [number, number] = [1, 1];
  private rand: () => number;
  private diceRand: () => number;

  constructor(rules: Rules = DEFAULT_RULES, seed = Date.now()) {
    this.rules = rules;
    this.rand = rng(seed);
    this.diceRand = rng(seed ^ 0x5eed0d1c); // own stream, so the walls stay the same for a seed
    for (let i = 0; i < 4; i++)
      this.players.push({ hand: [], melds: [], discards: [], flowers: [], score: START_SCORE, claimed: new Set(), lastDraw: null });
  }

  seatWind(p: number) {
    return (p - this.dealer + 4) % 4;
  }

  /** Fresh shuffled wall and 13 tiles each. Flowers are replaced right away. */
  deal(wall?: Tile[]): { p: number; tile: Tile }[] {
    this.dice = [1 + Math.floor(this.diceRand() * 6), 1 + Math.floor(this.diceRand() * 6)];
    // first hand of a game: count the total round the table from seat 0 (1 = seat 0, 2 = the next seat, ...)
    if (this.handNo === 0 && this.dealerships === 0) this.dealer = (this.dice[0] + this.dice[1] - 1) % 4;
    this.wall = wall ?? buildWall(this.rules.flowers, this.rand);
    this.lastDiscard = null;
    this.firstTurn = true;
    this.turn = this.dealer;
    for (const pl of this.players) {
      pl.hand = []; pl.melds = []; pl.discards = []; pl.flowers = []; pl.claimed = new Set(); pl.lastDraw = null;
    }
    for (let r = 0; r < 13; r++)
      for (let i = 0; i < 4; i++) this.players[(this.dealer + i) % 4].hand.push(this.wall.shift()!);
    const flowers: { p: number; tile: Tile }[] = [];
    for (let i = 0; i < 4; i++) {
      const p = (this.dealer + i) % 4;
      const pl = this.players[p];
      let f: Tile | undefined;
      while ((f = pl.hand.find((t) => isFlower(t.k)))) {
        pl.hand.splice(pl.hand.indexOf(f), 1);
        pl.flowers.push(f);
        flowers.push({ p, tile: f });
        pl.hand.push(this.wall.pop()!);
      }
      sortTiles(pl.hand);
    }
    return flowers;
  }

  /** Draw for player p. Returns the drawn tile (null = wall exhausted) plus any flowers revealed on the way. */
  draw(p: number, fromBack: boolean): { tile: Tile | null; flowers: Tile[] } {
    const pl = this.players[p];
    const flowers: Tile[] = [];
    let t = fromBack ? this.wall.pop() : this.wall.shift();
    while (t && isFlower(t.k)) {
      pl.flowers.push(t);
      flowers.push(t);
      t = this.wall.pop();
    }
    if (!t) return { tile: null, flowers };
    pl.hand.push(t);
    pl.lastDraw = t;
    return { tile: t, flowers };
  }

  ctxFor(p: number, concealed: Kind[], winTile: Kind, selfDrawn: boolean, extra: Partial<WinContext> = {}): WinContext {
    const pl = this.players[p];
    return {
      concealed,
      melds: pl.melds,
      winTile,
      selfDrawn,
      seatWind: this.seatWind(p),
      roundWind: this.roundWind,
      flowers: pl.flowers.map((f) => f.k),
      flowersEnabled: this.rules.flowers,
      lastTile: this.wall.length === 0,
      ...extra,
    };
  }

  selfOptions(p: number, justDrew: boolean, kongReplacement = false): SelfOptions {
    const pl = this.players[p];
    const kinds = pl.hand.map((t) => t.k);
    const c = toCounts(kinds);
    let tsumo: ScoreResult | null = null;
    if (justDrew && pl.lastDraw && isWinning(c, pl.melds.length)) {
      const heavenly = this.firstTurn && p === this.dealer && pl.melds.length === 0;
      const s = scoreHand(this.ctxFor(p, kinds, pl.lastDraw.k, true, { kongReplacement, heavenly }));
      if (s && s.fan >= this.rules.minFan) tsumo = s;
    }
    const concealedKongs: Kind[] = [];
    const addedKongs: Kind[] = [];
    if (justDrew && this.wall.length > 0) {
      for (let k = 0; k < 34; k++) if (c[k] === 4) concealedKongs.push(k);
      for (const m of pl.melds) if (m.type === 'pung' && c[m.k] > 0) addedKongs.push(m.k);
    }
    return { tsumo, concealedKongs, addedKongs };
  }

  claimOptions(p: number, tile: Tile, from: number, robbing = false): ClaimOptions {
    const pl = this.players[p];
    const kinds = pl.hand.map((t) => t.k);
    const c = toCounts(kinds);
    let win: ScoreResult | null = null;
    c[tile.k]++;
    if (isWinning(c, pl.melds.length)) {
      const s = scoreHand(this.ctxFor(p, [...kinds, tile.k], tile.k, false, { robbingKong: robbing }));
      if (s && s.fan >= this.rules.minFan) win = s;
    }
    c[tile.k]--;
    if (robbing) return { win, pung: false, kong: false, chows: [] };
    const k = tile.k;
    const pung = c[k] >= 2;
    const kong = c[k] === 3 && this.wall.length > 0;
    const chows: Kind[] = [];
    if (p === (from + 1) % 4 && k < 27) {
      const r = k % 9;
      for (let b = k - 2; b <= k; b++) {
        if (b < 0 || Math.floor(b / 9) !== Math.floor(k / 9) || b % 9 > 6 || b - (b % 9) !== k - r) continue;
        if ([b, b + 1, b + 2].every((x) => x === k || c[x] > 0)) chows.push(b);
      }
    }
    return { win, pung, kong, chows };
  }

  discard(p: number, id: number): Tile {
    const pl = this.players[p];
    const i = pl.hand.findIndex((t) => t.id === id);
    if (i < 0) throw new Error('discard: tile not in hand');
    const [t] = pl.hand.splice(i, 1);
    sortTiles(pl.hand);
    pl.discards.push(t);
    pl.lastDraw = null;
    this.lastDiscard = { tile: t, from: p };
    this.firstTurn = false;
    return t;
  }

  private take(p: number, kinds: Kind[]): Tile[] {
    const pl = this.players[p];
    return kinds.map((k) => {
      const i = pl.hand.findIndex((t) => t.k === k);
      if (i < 0) throw new Error('take: missing ' + k);
      return pl.hand.splice(i, 1)[0];
    });
  }

  /** Claim the last discard. */
  claim(p: number, choice: ClaimChoice): Meld {
    const ld = this.lastDiscard!;
    const from = ld.from;
    const fromPl = this.players[from];
    fromPl.discards.pop();
    fromPl.claimed.add(ld.tile.id);
    this.firstTurn = false;
    const k = ld.tile.k;
    let meld: Meld;
    if (choice.type === 'chow') {
      const b = choice.chow!;
      const need = [b, b + 1, b + 2].filter((x) => x !== k);
      const tiles = [...this.take(p, need), ld.tile].sort((a, b2) => a.k - b2.k);
      meld = { type: 'chow', k: b, tiles, concealed: false, from, claimedId: ld.tile.id };
    } else if (choice.type === 'pung') {
      meld = { type: 'pung', k, tiles: [...this.take(p, [k, k]), ld.tile], concealed: false, from, claimedId: ld.tile.id };
    } else if (choice.type === 'kong') {
      meld = { type: 'kong', k, tiles: [...this.take(p, [k, k, k]), ld.tile], concealed: false, from, claimedId: ld.tile.id };
    } else throw new Error('claim: bad type');
    this.players[p].melds.push(meld);
    this.lastDiscard = null;
    this.turn = p;
    return meld;
  }

  concealedKong(p: number, k: Kind): Meld {
    const meld: Meld = { type: 'kong', k, tiles: this.take(p, [k, k, k, k]), concealed: true, from: null };
    this.players[p].melds.push(meld);
    this.firstTurn = false;
    return meld;
  }

  /** Returns the tile being added (others may rob it). */
  addedKong(p: number, k: Kind): { meld: Meld; tile: Tile } {
    const meld = this.players[p].melds.find((m) => m.type === 'pung' && m.k === k)!;
    const [tile] = this.take(p, [k]);
    meld.type = 'kong';
    meld.tiles.push(tile);
    this.firstTurn = false;
    return { meld, tile };
  }

  /** Undo an added kong whose tile was robbed. */
  robKong(p: number, meld: Meld) {
    meld.type = 'pung';
    meld.tiles.pop();
    void p;
  }

  settle(r: HandResult) {
    for (let i = 0; i < 4; i++) this.players[i].score += r.deltas[i];
    this.handNo++;
    if (r.winner === null || r.winner === this.dealer) return; // dealer keeps the deal
    this.dealer = (this.dealer + 1) % 4;
    this.dealerships++;
    if (this.dealerships % 4 === 0) {
      this.roundWind++;
      if (this.roundWind >= (this.rules.length === 'full' ? 2 : 1)) this.over = true;
    }
  }

  winResult(p: number, score: ScoreResult, selfDrawn: boolean, from: number | null, winTile: Tile): HandResult {
    return { winner: p, from, selfDrawn, score, deltas: payments(p, score.fan, selfDrawn, from), winTile };
  }

  /** Kinds visible to player p (own hand, every discard, every meld). */
  visibleCounts(p: number): number[] {
    const c = new Array(34).fill(0);
    const add = (t: Tile) => { if (t.k < 34) c[t.k]++; };
    this.players[p].hand.forEach(add);
    for (const pl of this.players) {
      pl.discards.forEach(add);
      pl.melds.forEach((m) => m.tiles.forEach(add));
    }
    return c;
  }
}
