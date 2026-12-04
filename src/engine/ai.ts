import type { ClaimChoice, ClaimOptions, Game, SelfAction, SelfOptions } from './game';
import { shanten } from './hand';
import type { Agent } from './loop';
import { EAST, isDragon, isHonor, isTerminal, suitOf, toCounts, type Kind, type Tile } from './tiles';

export type Difficulty = 'easy' | 'normal' | 'hard';

/** Shanten and ukeire (count of unseen tiles that lower shanten) for a 13-3m concealed hand. */
export function evaluate(c: number[], melds: number, visible: number[]): { s: number; uke: number } {
  const s = shanten(c, melds);
  let uke = 0;
  for (let k = 0; k < 34; k++) {
    const left = 4 - visible[k];
    if (left <= 0) continue;
    c[k]++;
    if (shanten(c, melds) < s) uke += left;
    c[k]--;
  }
  return { s, uke };
}

function valueHonor(g: Game, p: number, k: Kind) {
  return isDragon(k) || k === EAST + g.seatWind(p) || k === EAST + g.roundWind;
}

/** Dominant suit if the hand leans toward a flush (for hard AI). */
function flushSuit(g: Game, p: number): string | null {
  const pl = g.players[p];
  const kinds = [...pl.hand.map((t) => t.k), ...pl.melds.flatMap((m) => m.tiles.map((t) => t.k))];
  const by: Record<string, number> = { m: 0, p: 0, s: 0 };
  let honors = 0;
  for (const k of kinds) {
    if (isHonor(k)) honors++;
    else if (k < 27) by[suitOf(k)]++;
  }
  const best = Object.entries(by).sort((a, b) => b[1] - a[1])[0];
  const others = kinds.length - best[1] - honors;
  return best[1] + honors >= 10 && others <= 3 ? best[0] : null;
}

/** How dangerous is discarding kind k (0 safe .. 1 risky) against opponents who look ready. */
function danger(g: Game, p: number, k: Kind, visible: number[]): number {
  let worst = 0;
  for (let q = 0; q < 4; q++) {
    if (q === p) continue;
    const op = g.players[q];
    const threat = op.melds.length >= 3 || (op.melds.length >= 2 && g.wall.length < 40) || g.wall.length < 20;
    if (!threat) continue;
    if (op.discards.some((t) => t.k === k)) continue; // already discarded by them: safe
    let d = 0.6;
    if (isHonor(k)) d = visible[k] >= 3 ? 0.05 : visible[k] === 2 ? 0.2 : 0.45;
    else if (isTerminal(k)) d = 0.45;
    else if (k % 9 >= 2 && k % 9 <= 6) d = 0.75;
    worst = Math.max(worst, d);
  }
  return worst;
}

export function chooseDiscard(g: Game, p: number, diff: Difficulty, rand = Math.random): Tile {
  const pl = g.players[p];
  const melds = pl.melds.length;
  const c = toCounts(pl.hand.map((t) => t.k));
  const visible = g.visibleCounts(p);
  const flush = diff === 'hard' ? flushSuit(g, p) : null;
  const seen = new Set<number>();
  const cands: { t: Tile; s: number; score: number }[] = [];
  for (const t of pl.hand) {
    if (seen.has(t.k)) continue;
    seen.add(t.k);
    c[t.k]--;
    const { s, uke } = evaluate(c, melds, visible);
    c[t.k]++;
    let score = -s * 1000 + uke * 3;
    if (diff !== 'easy') {
      // keep pairs of value honors, throw lonely guest honors early
      if (isHonor(t.k)) score += valueHonor(g, p, t.k) ? (c[t.k] >= 2 ? -40 : -4) : c[t.k] === 1 ? 6 : 0;
      if (isTerminal(t.k)) score += 2;
    }
    if (flush) {
      if (!isHonor(t.k) && suitOf(t.k) !== flush) score += 30;
      else score -= 10;
    }
    if (diff === 'hard') {
      const myS = s;
      const dz = danger(g, p, t.k, visible);
      score -= dz * (myS >= 2 ? 900 : myS === 1 ? 300 : 80);
    }
    cands.push({ t, s, score });
  }
  cands.sort((a, b) => b.score - a.score);
  if (diff === 'easy' && rand() < 0.3) {
    const pool = cands.filter((x) => x.s <= cands[0].s + 1);
    return pool[Math.floor(rand() * pool.length)].t;
  }
  // prefer discarding the drawn tile's twin last so animations look natural
  return cands[0].t;
}

function hasFanSource(g: Game, p: number, extraK: Kind): boolean {
  const pl = g.players[p];
  if (valueHonor(g, p, extraK)) return true;
  if (pl.melds.some((m) => m.type !== 'chow' && valueHonor(g, p, m.k))) return true;
  const c = toCounts(pl.hand.map((t) => t.k));
  for (let k = 27; k < 34; k++) if (c[k] >= 2 && valueHonor(g, p, k)) return true;
  return flushSuit(g, p) !== null;
}

export function makeAI(diff: Difficulty, rand = Math.random): Agent {
  return {
    self(g: Game, p: number, opts: SelfOptions): SelfAction {
      if (opts.tsumo) return { type: 'tsumo' };
      const pl = g.players[p];
      const c = toCounts(pl.hand.map((t) => t.k));
      const before = shanten(c, pl.melds.length);
      for (const k of opts.concealedKongs) {
        c[k] -= 4;
        const after = shanten(c, pl.melds.length + 1);
        c[k] += 4;
        if (after <= before || diff === 'easy') return { type: 'kong', k, added: false };
      }
      for (const k of opts.addedKongs) {
        c[k]--;
        const after = shanten(c, pl.melds.length);
        c[k]++;
        if (after <= before) return { type: 'kong', k, added: true };
      }
      return { type: 'discard', id: chooseDiscard(g, p, diff, rand).id };
    },
    claim(g: Game, p: number, tile: Tile, _from: number, opts: ClaimOptions): ClaimChoice {
      if (opts.win) return diff === 'easy' && rand() < 0.1 ? { type: 'pass' } : { type: 'win' };
      const pl = g.players[p];
      const c = toCounts(pl.hand.map((t) => t.k));
      const m = pl.melds.length;
      const before = shanten(c, m);
      const k = tile.k;
      const needFan = g.rules.minFan > 0 && pl.melds.every((x) => x.concealed);
      if (needFan && !hasFanSource(g, p, k)) return { type: 'pass' };
      // best shanten after removing tiles and discarding one
      const after = (remove: Kind[]) => {
        remove.forEach((x) => c[x]--);
        let best = 9;
        for (let d = 0; d < 34; d++) {
          if (!c[d]) continue;
          c[d]--;
          best = Math.min(best, shanten(c, m + 1));
          c[d]++;
        }
        remove.forEach((x) => c[x]++);
        return best;
      };
      if (opts.kong && (valueHonor(g, p, k) || diff !== 'easy')) {
        c[k] -= 3;
        const s = shanten(c, m + 1);
        c[k] += 3;
        if (s <= before) return { type: 'kong' };
      }
      if (opts.pung) {
        if (valueHonor(g, p, k)) return { type: 'pung' };
        if (after([k, k]) < before && (diff !== 'easy' || rand() < 0.6)) return { type: 'pung' };
      }
      if (opts.chows.length) {
        const concealedPlan = diff === 'hard' && before <= 1 && pl.melds.length === 0;
        if (!concealedPlan) {
          for (const b of opts.chows) {
            const need = [b, b + 1, b + 2].filter((x) => x !== k);
            if (after(need) < before && (diff !== 'easy' || rand() < 0.5)) return { type: 'chow', chow: b };
          }
        }
      }
      return { type: 'pass' };
    },
  };
}
