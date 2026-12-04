// Tile kinds: 0-8 characters (1-9 man), 9-17 dots, 18-26 bamboo,
// 27-30 winds (E S W N), 31-33 dragons (Red, Green, White), 34-41 flowers (1-4 plum..bamboo, 5-8 seasons).
export type Kind = number;
export type Suit = 'm' | 'p' | 's' | 'z' | 'f';

export interface Tile {
  id: number; // unique per physical tile
  k: Kind;
}

export const EAST = 27, SOUTH = 28, WEST = 29, NORTH = 30;
export const RED = 31, GREEN = 32, WHITE = 33;
export const FLOWER0 = 34;

export const suitOf = (k: Kind): Suit =>
  k < 9 ? 'm' : k < 18 ? 'p' : k < 27 ? 's' : k < 34 ? 'z' : 'f';
export const rankOf = (k: Kind): number => (k < 27 ? (k % 9) + 1 : 0);
export const isHonor = (k: Kind) => k >= 27 && k < 34;
export const isFlower = (k: Kind) => k >= 34;
export const isTerminal = (k: Kind) => k < 27 && (k % 9 === 0 || k % 9 === 8);
export const isTerminalOrHonor = (k: Kind) => isHonor(k) || isTerminal(k);
export const isDragon = (k: Kind) => k >= 31 && k <= 33;
export const isWind = (k: Kind) => k >= 27 && k <= 30;

export const ORPHANS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];

const SUIT_CH: Record<string, string> = { m: 'm', p: 'p', s: 's' };
const HONOR_CODE = ['E', 'S', 'W', 'N', 'R', 'G', 'Wh'];

/** Short code like "5m", "E", "R", "f3" (used in tests and logs). */
export function code(k: Kind): string {
  if (k < 27) return `${rankOf(k)}${SUIT_CH[suitOf(k)]}`;
  if (k < 34) return HONOR_CODE[k - 27];
  return `f${k - 33}`;
}

/** Parse "123m 456p 11z" style (z: 1-4 winds ESWN, 5-7 dragons R G Wh) into kinds. */
export function parse(str: string): Kind[] {
  const out: Kind[] = [];
  for (const grp of str.trim().split(/\s+/)) {
    if (!grp) continue;
    const suit = grp[grp.length - 1];
    for (const ch of grp.slice(0, -1)) {
      const n = Number(ch);
      if (suit === 'm') out.push(n - 1);
      else if (suit === 'p') out.push(8 + n);
      else if (suit === 's') out.push(17 + n);
      else if (suit === 'z') out.push(26 + n);
      else if (suit === 'f') out.push(33 + n);
      else throw new Error('bad suit ' + suit);
    }
  }
  return out;
}

export function toCounts(kinds: Kind[]): number[] {
  const c = new Array(34).fill(0);
  for (const k of kinds) if (k < 34) c[k]++;
  return c;
}

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function buildWall(flowers: boolean, rand: () => number): Tile[] {
  const tiles: Tile[] = [];
  let id = 0;
  for (let k = 0; k < 34; k++) for (let i = 0; i < 4; i++) tiles.push({ id: id++, k });
  if (flowers) for (let k = 34; k < 42; k++) tiles.push({ id: id++, k });
  for (let i = tiles.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
  }
  return tiles;
}

export const sortTiles = (ts: Tile[]) => ts.sort((a, b) => a.k - b.k || a.id - b.id);
