import { ORPHANS, type Kind } from './tiles';

export type GroupType = 'chow' | 'pung' | 'pair';
export interface Group {
  type: GroupType;
  k: Kind; // lowest kind of the group
}

/** All ways to split concealed counts into `sets` sets + one pair. */
export function decompositions(counts: number[], sets: number): Group[][] {
  const out: Group[][] = [];
  const c = counts.slice();
  const cur: Group[] = [];
  const rec = (start: number, left: number) => {
    let i = start;
    while (i < 34 && c[i] === 0) i++;
    if (i === 34) {
      if (left === 0) out.push(cur.slice());
      return;
    }
    if (left === 0) return;
    if (c[i] >= 3) {
      c[i] -= 3;
      cur.push({ type: 'pung', k: i });
      rec(i, left - 1);
      cur.pop();
      c[i] += 3;
    }
    if (i < 27 && i % 9 <= 6 && c[i + 1] > 0 && c[i + 2] > 0) {
      c[i]--; c[i + 1]--; c[i + 2]--;
      cur.push({ type: 'chow', k: i });
      rec(i, left - 1);
      cur.pop();
      c[i]++; c[i + 1]++; c[i + 2]++;
    }
  };
  for (let p = 0; p < 34; p++) {
    if (c[p] < 2) continue;
    c[p] -= 2;
    cur.push({ type: 'pair', k: p });
    rec(0, sets);
    cur.pop();
    c[p] += 2;
  }
  return out;
}

const total = (c: number[]) => c.reduce((a, b) => a + b, 0);

export function isSevenPairs(c: number[]): boolean {
  if (total(c) !== 14) return false;
  let pairs = 0;
  for (const n of c) {
    if (n === 2) pairs++;
    else if (n !== 0) return false;
  }
  return pairs === 7;
}

export function isThirteenOrphans(c: number[]): boolean {
  if (total(c) !== 14) return false;
  let pair = false;
  for (let k = 0; k < 34; k++) {
    const isO = ORPHANS.includes(k);
    if (!isO && c[k] > 0) return false;
    if (isO && c[k] === 0) return false;
    if (c[k] === 2) pair = true;
  }
  return pair;
}

/** Concealed counts (14 - 3*melds tiles) form a complete hand? */
export function isWinning(c: number[], meldCount: number): boolean {
  if (meldCount === 0 && (isSevenPairs(c) || isThirteenOrphans(c))) return true;
  return decompositions(c, 4 - meldCount).length > 0;
}

// ---------- shanten ----------

function shantenStandard(counts: number[], meldCount: number): number {
  const c = counts.slice();
  let best = 8;
  const rec = (i: number, sets: number, partials: number, pair: number) => {
    while (i < 34 && c[i] === 0) i++;
    if (i === 34) {
      const p = Math.min(partials, 4 - sets);
      const s = 8 - 2 * sets - p - pair;
      if (s < best) best = s;
      return;
    }
    // optimistic bound: every remaining tile could help at most this much
    if (c[i] >= 3) {
      c[i] -= 3;
      rec(i, sets + 1, partials, pair);
      c[i] += 3;
    }
    if (i < 27 && i % 9 <= 6 && c[i + 1] && c[i + 2]) {
      c[i]--; c[i + 1]--; c[i + 2]--;
      rec(i, sets + 1, partials, pair);
      c[i]++; c[i + 1]++; c[i + 2]++;
    }
    if (sets + partials < 4) {
      if (c[i] >= 2) {
        c[i] -= 2;
        rec(i, sets, partials + 1, pair);
        c[i] += 2;
      }
      if (i < 27 && i % 9 <= 7 && c[i + 1]) {
        c[i]--; c[i + 1]--;
        rec(i, sets, partials + 1, pair);
        c[i]++; c[i + 1]++;
      }
      if (i < 27 && i % 9 <= 6 && c[i + 2]) {
        c[i]--; c[i + 2]--;
        rec(i, sets, partials + 1, pair);
        c[i]++; c[i + 2]++;
      }
    }
    const n = c[i];
    c[i] = 0;
    rec(i + 1, sets, partials, pair);
    c[i] = n;
  };
  for (let k = 0; k < 34; k++) {
    if (c[k] >= 2) {
      c[k] -= 2;
      rec(0, meldCount, 0, 1);
      c[k] += 2;
    }
  }
  rec(0, meldCount, 0, 0);
  return best;
}

function shantenSevenPairs(c: number[]): number {
  let pairs = 0, kinds = 0;
  for (const n of c) {
    if (n >= 1) kinds++;
    if (n >= 2) pairs++;
  }
  return 6 - pairs + Math.max(0, 7 - kinds);
}

function shantenOrphans(c: number[]): number {
  let uniq = 0, pair = 0;
  for (const k of ORPHANS) {
    if (c[k] > 0) uniq++;
    if (c[k] > 1) pair = 1;
  }
  return 13 - uniq - pair;
}

/** Shanten: -1 = complete, 0 = ready (tenpai), ... Works on 13 or 14 concealed tiles. */
export function shanten(c: number[], meldCount: number): number {
  let s = shantenStandard(c, meldCount);
  if (meldCount === 0) s = Math.min(s, shantenSevenPairs(c), shantenOrphans(c));
  return s;
}

/** Kinds that would complete a hand of 13-3m concealed tiles. */
export function waits(c: number[], meldCount: number): Kind[] {
  const out: Kind[] = [];
  for (let k = 0; k < 34; k++) {
    if (c[k] >= 4) continue;
    c[k]++;
    if (isWinning(c, meldCount)) out.push(k);
    c[k]--;
  }
  return out;
}
