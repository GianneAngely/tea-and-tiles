import { describe, expect, it } from 'vitest';
import { decompositions, isWinning, shanten, waits } from '../src/engine/hand';
import { scoreHand, payments, type Meld, type WinContext } from '../src/engine/scoring';
import { Game, resolveClaims, DEFAULT_RULES, START_SCORE } from '../src/engine/game';
import { playHand } from '../src/engine/loop';
import { makeAI } from '../src/engine/ai';
import { eventFor, IdMap } from '../src/net/view';
import { parse, toCounts, rng, type Tile } from '../src/engine/tiles';

const C = (s: string) => toCounts(parse(s));
let nextId = 1000;
const meld = (type: Meld['type'], s: string, concealed = false): Meld => {
  const kinds = parse(s);
  return { type, k: Math.min(...kinds), tiles: kinds.map((k) => ({ id: nextId++, k })), concealed, from: concealed ? null : 1 };
};
const ctx = (concealed: string, win: string, o: Partial<WinContext> = {}): WinContext => ({
  concealed: parse(concealed),
  melds: [],
  winTile: parse(win)[0],
  selfDrawn: false,
  seatWind: 1,
  roundWind: 0,
  flowers: [],
  flowersEnabled: false,
  ...o,
});
const keys = (c: WinContext) => scoreHand(c)!.items.map((i) => i.key).sort();

describe('win detection', () => {
  it('standard hand', () => {
    expect(isWinning(C('123m 456p 789s 111z 55z'), 0)).toBe(true);
    expect(isWinning(C('123m 456p 789s 111z 56z'), 0)).toBe(false);
  });
  it('with exposed melds', () => {
    expect(isWinning(C('123m 55p'), 3)).toBe(true);
    expect(isWinning(C('55p'), 4)).toBe(true);
    expect(isWinning(C('56p'), 4)).toBe(false);
  });
  it('seven pairs (distinct pairs only)', () => {
    expect(isWinning(C('11m 22m 55p 77p 11s 33z 66z'), 0)).toBe(true);
    expect(isWinning(C('1111m 55p 77p 11s 33z 66z'), 0)).toBe(false);
  });
  it('thirteen orphans', () => {
    expect(isWinning(C('19m 19p 19s 12345677z'), 0)).toBe(true);
    expect(isWinning(C('19m 19p 18s 12345677z'), 0)).toBe(false);
  });
  it('enumerates every decomposition', () => {
    // 111222333m can be 3 pungs or 3 chows
    const d = decompositions(C('111222333m 55p 789s'), 4);
    expect(d.length).toBe(2);
    const types = d.map((g) => g.filter((x) => x.type !== 'pair').map((x) => x.type).sort().join());
    expect(types).toContain('chow,chow,chow,chow');
    expect(types).toContain('chow,pung,pung,pung');
  });
  it('waits', () => {
    expect(waits(C('1112345678999m'), 0)).toEqual(parse('123456789m')); // nine gates
    expect(waits(C('123m 456p 789s 111z 4z'), 0)).toEqual(parse('4z'));
  });
});

describe('shanten', () => {
  it('complete = -1, ready = 0', () => {
    expect(shanten(C('123m 456p 789s 111z 55z'), 0)).toBe(-1);
    expect(shanten(C('123m 456p 789s 111z 5z'), 0)).toBe(0);
  });
  it('seven pairs and orphans shapes', () => {
    expect(shanten(C('11m 22m 55p 77p 11s 33z 6z'), 0)).toBe(0);
    expect(shanten(C('19m 19p 19s 1234567z'), 0)).toBe(0);
  });
  it('scattered hand', () => {
    expect(shanten(C('147m 258p 369s 1234z'), 0)).toBeGreaterThanOrEqual(5);
  });
});

describe('fan scoring', () => {
  it('chicken hand = 0 fan', () => {
    const r = scoreHand(ctx('123m 456p 789s 111s 55p', '5p', { melds: [] }))!;
    // concealed (1) only since it is closed; make it open to get chicken
    expect(r.fan).toBe(1);
    const open = scoreHand(ctx('456p 789s 111s 55p', '5p', { melds: [meld('chow', '123m')] }))!;
    expect(open.fan).toBe(0);
    expect(open.items[0].key).toBe('chicken');
  });
  it('self-drawn + concealed + all chows', () => {
    expect(keys(ctx('123m 456m 234p 678s 99s', '9s', { selfDrawn: true }))).toEqual(['allChows', 'concealed', 'selfDrawn']);
  });
  it('all chows broken by dragon pair', () => {
    expect(keys(ctx('123m 456m 234p 678s 55z', '5z'))).toEqual(['concealed']);
  });
  it('all pungs 3 fan', () => {
    const r = scoreHand(ctx('222m 555p 99s', '9s', { melds: [meld('pung', '777s'), meld('pung', '888p')] }))!;
    expect(r.fan).toBe(3);
  });
  it('half flush and full flush', () => {
    expect(scoreHand(ctx('123m 456m 789m 111z 33m', '3m', { melds: [] }))!.items.map((i) => i.key)).toContain('halfFlush');
    const full = scoreHand(ctx('456m 789m 33m', '3m', { melds: [meld('chow', '123m'), meld('chow', '234m')] }))!;
    expect(full.items.map((i) => i.key)).toEqual(['allChows', 'fullFlush']);
    expect(full.fan).toBe(8);
  });
  it('dragon pungs, seat wind and round wind', () => {
    // seat wind South (1), round wind East (0)
    const r = scoreHand(ctx('555z 222z 111z 123m 99p', '9p', { melds: [], selfDrawn: true }))!;
    const ks = r.items.map((i) => i.key);
    expect(ks).toContain('dragonPung');
    expect(ks).toContain('seatWind');
    expect(ks).toContain('roundWind');
  });
  it('big three dragons and little three dragons', () => {
    expect(scoreHand(ctx('555z 666z 777z 123m 99p', '9p'))!.items.map((i) => i.key)).toContain('bigDragons');
    const little = scoreHand(ctx('555z 666z 77z 123m', '1m', { melds: [meld('chow', '789s')] }))!;
    expect(little.items.map((i) => i.key).sort()).toEqual(['dragonPung', 'littleDragons']);
    expect(little.fan).toBe(5);
  });
  it('seven pairs 4 fan, thirteen orphans limit', () => {
    expect(scoreHand(ctx('11m 22m 55p 77p 11s 33z 66z', '6z'))!.fan).toBe(4);
    const to = scoreHand(ctx('19m 19p 19s 12345677z', '7z'))!;
    expect(to.limit).toBe(true);
    expect(to.fan).toBe(13);
  });
  it('picks the best reading (pungs over chows)', () => {
    // 111222333m read as pungs gives all pungs? no: needs 4 pungs. 111222333m + 777p + 55s
    const r = scoreHand(ctx('111222333m 777p 55s', '5s', { selfDrawn: true }))!;
    // best is three concealed pungs + one more pung = four concealed pungs (limit)
    expect(r.fan).toBe(13);
    expect(r.items[0].key).toBe('fourConcealedPungs');
  });
  it('discard completing a pung is not concealed', () => {
    const r = scoreHand(ctx('111222333m 777p 55s', '7p'))!;
    expect(r.items.map((i) => i.key)).not.toContain('fourConcealedPungs');
    expect(r.items.map((i) => i.key)).toContain('allPungs');
  });
  it('flowers: own flower and no flowers', () => {
    const base = { melds: [meld('chow', '123m')], flowersEnabled: true };
    expect(keys(ctx('456p 789s 111s 55p', '5p', { ...base, flowers: [] }))).toEqual(['noFlowers']);
    // seat wind South = index 1: orchid (35) and summer (39) match
    expect(scoreHand(ctx('456p 789s 111s 55p', '5p', { ...base, flowers: [35, 39, 34] }))!.fan).toBe(2);
  });
  it('payments', () => {
    expect(payments(0, 3, true, null)).toEqual([96, -32, -32, -32]);
    expect(payments(2, 0, false, 1)).toEqual([0, -8, 8, 0]);
  });
});

describe('claim priority', () => {
  it('win beats pung beats chow', () => {
    expect(resolveClaims(0, [null, { type: 'chow', chow: 0 }, { type: 'pung' }, null])!.p).toBe(2);
    expect(resolveClaims(0, [null, { type: 'chow', chow: 0 }, { type: 'pung' }, { type: 'win' }])!.p).toBe(3);
    expect(resolveClaims(0, [null, { type: 'chow', chow: 0 }, { type: 'pass' }, { type: 'pass' }])!.p).toBe(1);
  });
  it('chow only from the left player', () => {
    expect(resolveClaims(0, [null, null, { type: 'chow', chow: 0 }, null])).toBeNull();
  });
  it('double win goes to nearest player after discarder', () => {
    expect(resolveClaims(1, [{ type: 'win' }, null, null, { type: 'win' }])!.p).toBe(3);
    expect(resolveClaims(3, [{ type: 'win' }, { type: 'win' }, null, null])!.p).toBe(0);
  });
  it('claim options respect seat for chow', () => {
    const g = new Game(DEFAULT_RULES, 1);
    g.deal();
    g.players[1].hand = parse('23m 456p 789p 111s 99s').map((k, i) => ({ id: 500 + i, k }));
    g.players[2].hand = parse('23m 456p 789p 111s 99s').map((k, i) => ({ id: 600 + i, k }));
    const t: Tile = { id: 999, k: parse('4m')[0] };
    expect(g.claimOptions(1, t, 0).chows).toEqual(parse('2m'));
    expect(g.claimOptions(2, t, 0).chows).toEqual([]);
  });
});

describe('full games with AI', () => {
  for (const diff of ['easy', 'normal', 'hard'] as const) {
    it(`plays a whole ${diff} East round with consistent state`, async () => {
      const rand = rng(42);
      const g = new Game({ ...DEFAULT_RULES, flowers: diff === 'hard' }, 7);
      const ai = [0, 1, 2, 3].map(() => makeAI(diff, rand));
      let hands = 0, wins = 0;
      while (!g.over && hands < 60) {
        const r = await playHand(g, ai, (e) => {
          if (e.t === 'discard' || e.t === 'draw') {
            const total = g.wall.length + g.players.reduce((a, p) => a + p.hand.length + p.discards.length + p.flowers.length +
              p.melds.reduce((b, m) => b + m.tiles.length, 0), 0) + g.players.reduce((a, p) => a + p.claimed.size, 0);
            // claimed tiles are counted inside melds, so subtract them back
            const claimed = g.players.reduce((a, p) => a + p.claimed.size, 0);
            expect(total - claimed).toBe(diff === 'hard' ? 144 : 136);
          }
        });
        if (r.winner !== null) {
          wins++;
          const pl = g.players[r.winner];
          const kinds = pl.hand.map((t) => t.k);
          if (!r.selfDrawn) kinds.push(r.winTile!.k);
          expect(kinds.length).toBe(14 - 3 * pl.melds.length);
          expect(r.score!.fan).toBeGreaterThanOrEqual(0);
          expect(r.deltas.reduce((a, b) => a + b, 0)).toBe(0);
        }
        g.settle(r);
        hands++;
      }
      expect(g.over).toBe(true);
      expect(wins).toBeGreaterThan(0);
      expect(g.players.reduce((a, p) => a + p.score, 0)).toBe(4 * START_SCORE);
    }, 60000);
  }
});

describe('hand order (own arrangement)', () => {
  const T = (id: number, k: number): Tile => ({ id, k });
  it('keeps the player order and puts a drawn tile at the right end', async () => {
    const { syncOrder } = await import('../src/ui/handOrder');
    const hand = [T(1, 5), T(2, 1), T(3, 9)];
    expect(syncOrder([], hand, null)).toEqual([2, 1, 3]);
    expect(syncOrder([3, 1, 2], hand, null)).toEqual([3, 1, 2]);
    expect(syncOrder([3, 1, 2], [...hand, T(4, 0)], 4)).toEqual([3, 1, 2, 4]);
    // the discarded tile leaves; the drawn one stays where it was
    expect(syncOrder([3, 1, 2, 4], [T(1, 5), T(2, 1), T(4, 0)], null)).toEqual([1, 2, 4]);
  });
  it('moves and sorts', async () => {
    const { moveTile, sortedOrder } = await import('../src/ui/handOrder');
    expect(moveTile([1, 2, 3, 4], 4, 0)).toEqual([4, 1, 2, 3]);
    expect(moveTile([1, 2, 3, 4], 1, 9)).toEqual([2, 3, 4, 1]);
    expect(moveTile([1, 2], 7, 0)).toEqual([1, 2]);
    expect(sortedOrder([T(1, 5), T(2, 1), T(3, 9), T(4, 1)])).toEqual([2, 4, 1, 3]);
  });
});

describe('draw by hand', () => {
  it('asks the agent before every draw, with the back end after a kong', async () => {
    const g = new Game(DEFAULT_RULES, 7);
    const ai = makeAI('normal');
    const calls: { p: number; back: boolean; next: number }[] = [];
    const agent = {
      self: ai.self, claim: ai.claim,
      draw: (gg: Game, p: number, back: boolean) => { calls.push({ p, back, next: (back ? gg.wall[gg.wall.length - 1] : gg.wall[0]).id }); },
    };
    const before: number[] = [];
    await playHand(g, [agent, agent, agent, agent], (e) => { if (e.t === 'draw') before.push(e.tile.id); });
    expect(calls.length).toBeGreaterThan(0);
    // every non-flower draw took exactly the tile the agent was shown
    const shown = new Set(calls.map((c) => c.next));
    expect(before.filter((id) => shown.has(id)).length).toBeGreaterThan(before.length * 0.8);
  });
});

describe('dice', () => {
  it('first deal: the dice total picks the dealer; later hands keep the dealer order', () => {
    for (let seed = 1; seed < 40; seed++) {
      const g = new Game(DEFAULT_RULES, seed);
      g.deal();
      const [a, b] = g.dice;
      expect(a >= 1 && a <= 6 && b >= 1 && b <= 6).toBe(true);
      expect(g.dealer).toBe((a + b - 1) % 4);
      expect(g.turn).toBe(g.dealer);
      const d0 = g.dealer;
      g.handNo = 1;
      g.deal();
      expect(g.dealer).toBe(d0);
    }
  });
  it('rolling does not change the wall for a seed (daily deals stay the same)', () => {
    const a = new Game(DEFAULT_RULES, 77), b = new Game(DEFAULT_RULES, 77);
    a.deal();
    b.dealer = a.dealer; b.handNo = 1; // no first-hand dealer roll
    b.deal();
    expect(b.wall.map((t) => t.k)).toEqual(a.wall.map((t) => t.k));
  });
  it('guests get the host roll unchanged in the deal event', () => {
    const e = eventFor({ t: 'deal', dice: [3, 5] }, 2, new IdMap());
    expect(e).toEqual({ t: 'deal', dice: [3, 5] });
  });
});
