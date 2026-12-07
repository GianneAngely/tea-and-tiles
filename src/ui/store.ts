import type { Difficulty } from '../engine/ai';
import type { Rules } from '../engine/game';
import type { Lang } from './i18n';
import { PRESETS, type Theme } from './theme';

export interface Settings {
  lang: Lang;
  difficulty: Difficulty;
  rules: Rules;
  speed: 'slow' | 'normal' | 'fast';
  music: number; // 0..1
  sfx: number;
  labels: boolean;
  autoHints: boolean;
  helper: boolean;
  tapOnce: boolean; // off: the first tap lifts a tile, a second tap discards it
  autoDraw: boolean; // off: tap the glowing wall tile to draw
  autoSort: boolean; // off: the hand stays the way the player arranged it
  quality: 'high' | 'low';
  autoTable: boolean; // walls rise out of the table at the start of each hand
  name?: string; // shown to friends in online rooms
  view?: 'auto' | 'seat' | 'top'; // 3D camera: auto = Seat view in landscape, Top view in portrait
}

export interface Stats {
  games: number;
  hands: number;
  wins: number;
  selfDraws: number;
  bestFan: number;
  firsts: number;
  dailyStreak: number;
  bestDailyStreak: number;
  lastDaily: string; // yyyy-mm-dd of last completed daily
}

export interface SavedGame {
  scores: number[];
  dealer: number;
  roundWind: number;
  dealerships: number;
  handNo: number;
  rules: Rules;
  difficulty: Difficulty;
}

export interface Data {
  settings: Settings;
  stats: Stats;
  awards: string[];
  theme: Theme;
  themeId: string; // preset id or 'custom'
  saved: SavedGame | null;
  seenIntro: boolean;
}

const KEY = 'teaandtiles.v1';

const defaultLang = (): Lang => (navigator.language?.toLowerCase().startsWith('id') ? 'id' : 'en');

export function defaults(): Data {
  return {
    settings: {
      lang: defaultLang(),
      difficulty: 'normal',
      rules: { flowers: false, minFan: 0, length: 'east' },
      speed: 'normal',
      music: 0.6,
      sfx: 0.8,
      labels: true,
      autoHints: true,
      helper: true,
      tapOnce: false,
      autoDraw: false,
      autoSort: false,
      quality: matchMedia('(pointer: coarse)').matches ? 'low' : 'high',
      autoTable: true,
    },
    stats: { games: 0, hands: 0, wins: 0, selfDraws: 0, bestFan: 0, firsts: 0, dailyStreak: 0, bestDailyStreak: 0, lastDaily: '' },
    awards: [],
    theme: { ...PRESETS[0].theme },
    themeId: PRESETS[0].id,
    saved: null,
    seenIntro: false,
  };
}

function merge<T>(base: T, over: unknown): T {
  if (!over || typeof over !== 'object' || Array.isArray(base)) return (over ?? base) as T;
  const out = { ...base } as Record<string, unknown>;
  for (const [k, v] of Object.entries(over as Record<string, unknown>)) {
    const b = (base as Record<string, unknown>)[k];
    out[k] = b && typeof b === 'object' && !Array.isArray(b) && v && typeof v === 'object' ? merge(b, v) : v;
  }
  return out as T;
}

export function load(): Data {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      const d = merge(defaults(), saved);
      // themes saved before the 3D table had no cloth/wood: take them from the matching preset
      if (saved?.theme && !saved.theme.cloth) {
        const p = PRESETS.find((x) => x.id === d.themeId) ?? PRESETS[0];
        d.theme.cloth = p.theme.cloth;
        d.theme.wood = p.theme.wood;
      }
      return d;
    }
  } catch { /* storage blocked or corrupt: start fresh */ }
  return defaults();
}

export function save(d: Data) {
  try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* ignore */ }
}

export function reset(): Data {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  return defaults();
}

export const AWARDS = [
  'win1', 'win5', 'win25', 'tsumo', 'fan5', 'flush', 'pairs', 'limit', 'kong', 'first', 'games3', 'hard', 'daily1', 'daily3', 'dragons', 'custom',
] as const;
export type AwardId = (typeof AWARDS)[number];

/** Tile kind shown on each award medal (-1 = tile back). */
export const AWARD_TILE: Record<AwardId, number> = {
  win1: 9, win5: 13, win25: 17, tsumo: 27, fan5: 7, flush: 26, pairs: 10, limit: 32,
  kong: 3, first: 0, games3: 20, hard: 33, daily1: 18, daily3: 11, dragons: 31, custom: -1,
};

export function todayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
