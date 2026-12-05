import type { BackPattern } from '../render/tileArt';

export type SceneId = 'teahouse' | 'moongarden' | 'bamboo' | 'sakura' | 'plain';
export const SCENES: SceneId[] = ['teahouse', 'moongarden', 'bamboo', 'sakura', 'plain'];

export type ClothPattern = 'none' | 'clouds' | 'lattice' | 'waves' | 'compass' | 'blossom';
export const CLOTH_PATTERNS: ClothPattern[] = ['none', 'clouds', 'lattice', 'waves', 'compass', 'blossom'];

export interface Theme {
  felt: string;
  face: string;
  back: string;
  pattern: BackPattern;
  scene: SceneId;
  cloth: ClothPattern; // printed design on the table felt
  wood: string; // table rim
}

export interface Preset {
  id: string;
  theme: Theme;
  unlock?: string; // achievement id needed
}

export const PRESETS: Preset[] = [
  { id: 'teahouse', theme: { felt: '#2f6b5a', face: '#f6eddb', back: '#d9663b', pattern: 'waves', scene: 'teahouse', cloth: 'clouds', wood: '#6b3a22' } },
  { id: 'moongarden', theme: { felt: '#26365e', face: '#fbfaf5', back: '#d6a72e', pattern: 'clouds', scene: 'moongarden', cloth: 'compass', wood: '#2b2530' } },
  { id: 'bamboo', theme: { felt: '#5f7d43', face: '#f8ebbd', back: '#2e8b6f', pattern: 'stripes', scene: 'bamboo', cloth: 'lattice', wood: '#a37a45' } },
  { id: 'sakura', theme: { felt: '#a35d67', face: '#fbe7e6', back: '#7c3f74', pattern: 'dots', scene: 'sakura', cloth: 'blossom', wood: '#5c302b' }, unlock: 'win5' },
  { id: 'midnight', theme: { felt: '#22252c', face: '#2d3038', back: '#c9a243', pattern: 'lattice', scene: 'moongarden', cloth: 'waves', wood: '#1d1b20' }, unlock: 'fan5' },
  { id: 'persimmon', theme: { felt: '#9b4a32', face: '#fff4e0', back: '#2c4f86', pattern: 'lattice', scene: 'teahouse', cloth: 'compass', wood: '#4a2a1a' }, unlock: 'daily1' },
  { id: 'lagoon', theme: { felt: '#1d5e70', face: '#e3f1f0', back: '#e07a5f', pattern: 'waves', scene: 'bamboo', cloth: 'waves', wood: '#8a6a48' }, unlock: 'flush' },
  { id: 'plum', theme: { felt: '#4a2e4f', face: '#f7efe2', back: '#2e8b6f', pattern: 'clouds', scene: 'sakura', cloth: 'blossom', wood: '#3a2230' }, unlock: 'games3' },
];

export const FELT_SWATCHES = ['#2f6b5a', '#26365e', '#5f7d43', '#a35d67', '#22252c', '#9b4a32', '#1d5e70', '#4a2e4f'];
export const FACE_SWATCHES = ['#f6eddb', '#fbfaf5', '#f8ebbd', '#fbe7e6', '#e3f1f0', '#e4ebf7', '#2d3038'];
export const BACK_SWATCHES = ['#d9663b', '#d6a72e', '#2e8b6f', '#7c3f74', '#2c4f86', '#e07a5f', '#c9a243', '#d9708a', '#6b4430'];

// ---- colour helpers ----
function hexToRgb(h: string): [number, number, number] {
  const n = parseInt(h.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex([r, g, b]: number[]) {
  return '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
}
export function mix(a: string, b: string, t: number) {
  const x = hexToRgb(a), y = hexToRgb(b);
  return rgbToHex(x.map((v, i) => v + (y[i] - v) * t));
}
export function luminance(h: string) {
  const [r, g, b] = hexToRgb(h).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function themeVars(t: Theme): Record<string, string> {
  const darkFace = luminance(t.face) < 0.25;
  const backDark = luminance(t.back) < 0.2;
  return {
    '--felt': t.felt,
    '--felt-hi': mix(t.felt, '#ffffff', 0.12),
    '--felt-lo': mix(t.felt, '#000000', 0.35),
    '--tf': t.face,
    '--tf-hi': mix(t.face, '#ffffff', darkFace ? 0.12 : 0.6),
    '--tf-lo': mix(t.face, '#000000', 0.06),
    '--tf-side': mix(t.face, '#000000', darkFace ? 0.3 : 0.2),
    '--tb': t.back,
    '--tb-hi': mix(t.back, '#ffffff', 0.28),
    '--tb-lo': mix(t.back, '#000000', 0.3),
    '--tbp': mix(t.back, backDark ? '#ffffff' : '#fff6e6', backDark ? 0.35 : 0.45),
    '--ink': darkFace ? '#f1e6cf' : '#22304a',
    '--ink-r': darkFace ? '#ff8a7a' : '#c4302f',
    '--ink-g': darkFace ? '#7fd8a6' : '#1f7c4c',
    '--ink-b': darkFace ? '#8fbaf5' : '#1f5aa6',
  };
}

export function applyTheme(t: Theme, el: HTMLElement = document.documentElement) {
  for (const [k, v] of Object.entries(themeVars(t))) el.style.setProperty(k, v);
}
