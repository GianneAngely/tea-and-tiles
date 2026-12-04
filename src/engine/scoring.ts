import { decompositions, isSevenPairs, isThirteenOrphans, type Group } from './hand';
import { isDragon, isHonor, isWind, suitOf, toCounts, EAST, type Kind, type Tile } from './tiles';

export type MeldType = 'chow' | 'pung' | 'kong';
export interface Meld {
  type: MeldType;
  k: Kind; // lowest kind
  tiles: Tile[];
  concealed: boolean; // concealed kong
  from: number | null; // seat the claimed tile came from
  claimedId?: number;
}

export interface WinContext {
  concealed: Kind[]; // concealed tiles INCLUDING the winning tile (14 - 3*melds)
  melds: Meld[];
  winTile: Kind;
  selfDrawn: boolean;
  seatWind: number; // 0..3 (E S W N)
  roundWind: number; // 0..3
  flowers: Kind[];
  flowersEnabled: boolean;
  lastTile?: boolean;
  kongReplacement?: boolean;
  robbingKong?: boolean;
  heavenly?: boolean;
}

export type FanKey =
  | 'selfDrawn' | 'concealed' | 'allChows' | 'allPungs' | 'halfFlush' | 'fullFlush'
  | 'allHonors' | 'dragonPung' | 'seatWind' | 'roundWind' | 'littleDragons' | 'bigDragons'
  | 'littleWinds' | 'bigWinds' | 'sevenPairs' | 'thirteenOrphans' | 'fourConcealedPungs'
  | 'lastTile' | 'kongReplacement' | 'robbingKong' | 'heavenly' | 'seatFlower' | 'noFlowers'
  | 'chicken';

export interface FanItem { key: FanKey; fan: number; count?: number }
export interface ScoreResult { fan: number; items: FanItem[]; limit: boolean }

export const LIMIT = 13;

interface Set4 { type: 'chow' | 'pung'; k: Kind; concealed: boolean }

function suitScore(kinds: Kind[]): { half: boolean; full: boolean; honors: boolean } {
  const suits = new Set(kinds.filter((k) => !isHonor(k)).map(suitOf));
  const hasHonor = kinds.some(isHonor);
  return {
    full: suits.size === 1 && !hasHonor,
    half: suits.size === 1 && hasHonor,
    honors: suits.size === 0,
  };
}

function situational(ctx: WinContext, items: FanItem[]) {
  if (ctx.lastTile) items.push({ key: 'lastTile', fan: 1 });
  if (ctx.kongReplacement) items.push({ key: 'kongReplacement', fan: 1 });
  if (ctx.robbingKong) items.push({ key: 'robbingKong', fan: 1 });
  if (ctx.flowersEnabled) {
    const own = ctx.flowers.filter((f) => (f - 34) % 4 === ctx.seatWind).length;
    if (own) items.push({ key: 'seatFlower', fan: own, count: own });
    if (ctx.flowers.length === 0) items.push({ key: 'noFlowers', fan: 1 });
  }
}

function finish(items: FanItem[], forceLimit = false): ScoreResult {
  let fan = items.reduce((a, b) => a + b.fan, 0);
  const limit = forceLimit || fan >= LIMIT;
  if (limit) fan = LIMIT;
  if (items.length === 0) items.push({ key: 'chicken', fan: 0 });
  return { fan, items, limit };
}

function scoreStandard(ctx: WinContext, groups: Group[]): ScoreResult {
  const items: FanItem[] = [];
  const pair = groups.find((g) => g.type === 'pair')!;
  const sets: Set4[] = [
    ...ctx.melds.map((m) => ({
      type: (m.type === 'chow' ? 'chow' : 'pung') as 'chow' | 'pung',
      k: m.k,
      concealed: m.concealed,
    })),
    ...groups.filter((g) => g.type !== 'pair').map((g) => ({ type: g.type as 'chow' | 'pung', k: g.k, concealed: true })),
  ];
  // A pung completed by a discard is not concealed (unless the tile can sit in the pair or a chow).
  if (!ctx.selfDrawn && pair.k !== ctx.winTile) {
    const inChow = groups.some((g) => g.type === 'chow' && ctx.winTile >= g.k && ctx.winTile <= g.k + 2);
    if (!inChow) {
      const p = sets.find((s) => s.type === 'pung' && s.concealed && s.k === ctx.winTile && !ctx.melds.some((m) => m.k === s.k));
      if (p) p.concealed = false;
    }
  }
  const pungs = sets.filter((s) => s.type === 'pung');
  const allKinds = [...sets.flatMap((s) => (s.type === 'chow' ? [s.k, s.k + 1, s.k + 2] : [s.k])), pair.k];
  const fullyConcealed = ctx.melds.every((m) => m.concealed);

  // limit hands
  const dragonPungs = pungs.filter((s) => isDragon(s.k)).length;
  const windPungs = pungs.filter((s) => isWind(s.k)).length;
  const concealedPungs = pungs.filter((s) => s.concealed).length;
  if (ctx.heavenly) return finish([{ key: 'heavenly', fan: LIMIT }], true);
  if (windPungs === 4) return finish([{ key: 'bigWinds', fan: LIMIT }], true);
  if (concealedPungs === 4) return finish([{ key: 'fourConcealedPungs', fan: LIMIT }], true);
  const suit = suitScore(allKinds);
  if (suit.honors) items.push({ key: 'allHonors', fan: 10 });
  if (windPungs === 3 && isWind(pair.k)) items.push({ key: 'littleWinds', fan: 10 });

  if (ctx.selfDrawn) items.push({ key: 'selfDrawn', fan: 1 });
  if (fullyConcealed) items.push({ key: 'concealed', fan: 1 });
  const seatK = EAST + ctx.seatWind, roundK = EAST + ctx.roundWind;
  if (sets.every((s) => s.type === 'chow') && !isDragon(pair.k) && pair.k !== seatK && pair.k !== roundK)
    items.push({ key: 'allChows', fan: 1 });
  if (pungs.length === 4 && !suit.honors) items.push({ key: 'allPungs', fan: 3 });
  if (suit.full) items.push({ key: 'fullFlush', fan: 7 });
  if (suit.half) items.push({ key: 'halfFlush', fan: 3 });

  if (dragonPungs === 3) items.push({ key: 'bigDragons', fan: 8 });
  else {
    if (dragonPungs) items.push({ key: 'dragonPung', fan: dragonPungs, count: dragonPungs });
    if (dragonPungs === 2 && isDragon(pair.k)) items.push({ key: 'littleDragons', fan: 3 });
  }
  if (!items.some((i) => i.key === 'littleWinds' || i.key === 'allHonors')) {
    if (pungs.some((s) => s.k === seatK)) items.push({ key: 'seatWind', fan: 1 });
    if (pungs.some((s) => s.k === roundK)) items.push({ key: 'roundWind', fan: 1 });
  }
  situational(ctx, items);
  return finish(items);
}

/** Best scoring over all valid readings of the hand; null if not a winning hand. */
export function scoreHand(ctx: WinContext): ScoreResult | null {
  const c = toCounts(ctx.concealed);
  const options: ScoreResult[] = [];
  const meldCount = ctx.melds.length;
  if (meldCount === 0 && isThirteenOrphans(c)) {
    options.push(finish([{ key: 'thirteenOrphans', fan: LIMIT }], true));
  }
  if (meldCount === 0 && isSevenPairs(c)) {
    const items: FanItem[] = [{ key: 'sevenPairs', fan: 4 }];
    if (ctx.selfDrawn) items.push({ key: 'selfDrawn', fan: 1 });
    const s = suitScore(ctx.concealed);
    if (s.honors) items.push({ key: 'allHonors', fan: 10 });
    if (s.full) items.push({ key: 'fullFlush', fan: 7 });
    if (s.half) items.push({ key: 'halfFlush', fan: 3 });
    if (ctx.heavenly) items.push({ key: 'heavenly', fan: LIMIT });
    situational(ctx, items);
    options.push(finish(items));
  }
  for (const d of decompositions(c, 4 - meldCount)) options.push(scoreStandard(ctx, d));
  if (!options.length) return null;
  return options.reduce((a, b) => (b.fan > a.fan ? b : a));
}

/** Base points for a fan count. */
export const FAN_POINTS = [4, 8, 16, 32, 64, 96, 128, 192, 256, 384, 512];
export const basePoints = (fan: number) => FAN_POINTS[Math.min(fan, 10)];

/** Payment deltas for each seat. Self-draw: every other player pays base. Discard: discarder pays 2x base. */
export function payments(winner: number, fan: number, selfDrawn: boolean, discarder: number | null): number[] {
  const base = basePoints(fan);
  const d = [0, 0, 0, 0];
  if (selfDrawn) {
    for (let p = 0; p < 4; p++) if (p !== winner) { d[p] -= base; d[winner] += base; }
  } else if (discarder !== null) {
    d[discarder] -= base * 2;
    d[winner] += base * 2;
  }
  return d;
}
