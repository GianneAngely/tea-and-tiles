// Procedural, recolorable tile art. Everything is SVG using CSS variables so the
// customizer can restyle every tile live. Glyph outlines: Noto Serif TC (SIL OFL 1.1).
import glyphData from './glyphs.json';

const G = glyphData as Record<string, { d: string; w: number; h: number }>;
const Y = (v: number) => +(v * 0.925).toFixed(2); // author in a 60x80 frame, render in 60x74

const INK = 'var(--ink)', RED = 'var(--ink-r)', GRN = 'var(--ink-g)', BLU = 'var(--ink-b)', FACE = 'var(--tf)';

/** Place a glyph (normalised 0..100) so it fits a box at (x, y) with size s. */
function glyph(ch: string, x: number, y: number, s: number, fill: string, weight = 'Black') {
  const g = G[`${weight}:${ch}`];
  const k = s / 100;
  return `<path d="${g.d}" transform="translate(${x} ${y}) scale(${k})" style="fill:${fill}"/>`;
}

function dot(cx: number, cy: number, r: number, col: string) {
  cy = Y(cy);
  return `<circle cx="${cx}" cy="${cy}" r="${r}" style="fill:${col}"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${(r * 0.74).toFixed(2)}" style="fill:${FACE}"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${(r * 0.52).toFixed(2)}" style="fill:${col}"/>` +
    `<circle cx="${cx - r * 0.18}" cy="${cy - r * 0.18}" r="${(r * 0.16).toFixed(2)}" style="fill:${FACE}" opacity=".85"/>`;
}

function bigDot() {
  let s = '';
  const cx = 30, cy = Y(40);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const x = cx + Math.cos(a) * 19, y = cy + Math.sin(a) * 19;
    s += `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="3.6" style="fill:${i % 2 ? GRN : BLU}"/>`;
  }
  s += `<circle cx="${cx}" cy="${cy}" r="15.5" style="fill:${GRN}"/>`;
  s += `<circle cx="${cx}" cy="${cy}" r="12.8" style="fill:${FACE}"/>`;
  s += `<circle cx="${cx}" cy="${cy}" r="10.6" style="fill:${RED}"/>`;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    s += `<ellipse cx="${(cx + Math.cos(a) * 6.2).toFixed(2)}" cy="${(cy + Math.sin(a) * 6.2).toFixed(2)}" rx="2.4" ry="1.5" transform="rotate(${(i * 45).toFixed(0)} ${(cx + Math.cos(a) * 6.2).toFixed(2)} ${(cy + Math.sin(a) * 6.2).toFixed(2)})" style="fill:${FACE}"/>`;
  }
  s += `<circle cx="${cx}" cy="${cy}" r="2.6" style="fill:${FACE}"/>`;
  return s;
}

const DOTS: [number, number, number, string][][] = [
  [],
  [[30, 24, 10.5, GRN], [30, 56, 10.5, BLU]],
  [[15, 17, 9, BLU], [30, 40, 9, RED], [45, 63, 9, GRN]],
  [[18, 22, 9.6, BLU], [42, 22, 9.6, GRN], [18, 58, 9.6, GRN], [42, 58, 9.6, BLU]],
  [[16, 18, 8.6, BLU], [44, 18, 8.6, GRN], [30, 40, 8.6, RED], [16, 62, 8.6, GRN], [44, 62, 8.6, BLU]],
  [[18, 15, 8, GRN], [42, 15, 8, GRN], [18, 42, 8, RED], [42, 42, 8, RED], [18, 64, 8, RED], [42, 64, 8, RED]],
  [[13, 12, 6.6, GRN], [30, 20, 6.6, GRN], [47, 28, 6.6, GRN], [18, 48, 7.6, RED], [42, 48, 7.6, RED], [18, 67, 7.6, RED], [42, 67, 7.6, RED]],
  [[18, 12, 7.4, BLU], [42, 12, 7.4, BLU], [18, 31, 7.4, BLU], [42, 31, 7.4, BLU], [18, 50, 7.4, BLU], [42, 50, 7.4, BLU], [18, 69, 7.4, BLU], [42, 69, 7.4, BLU]],
  [[12, 15, 7.6, BLU], [30, 15, 7.6, BLU], [48, 15, 7.6, BLU], [12, 40, 7.6, RED], [30, 40, 7.6, RED], [48, 40, 7.6, RED], [12, 65, 7.6, GRN], [30, 65, 7.6, GRN], [48, 65, 7.6, GRN]],
];

function stick(cx: number, cy: number, len: number, col: string, w = 7.6) {
  const y0 = Y(cy) - len / 2;
  const h = w / 2;
  return `<g>` +
    `<rect x="${cx - h}" y="${y0.toFixed(2)}" width="${w}" height="${len}" rx="${h - 0.2}" style="fill:${col}"/>` +
    `<rect x="${cx - w * 0.16}" y="${(y0 + 2.6).toFixed(2)}" width="${(w * 0.2).toFixed(2)}" height="${(len - 5.2).toFixed(2)}" rx=".7" style="fill:${FACE}" opacity=".55"/>` +
    `<rect x="${cx - h - 1.1}" y="${(Y(cy) - 1.5).toFixed(2)}" width="${w + 2.2}" height="3" rx="1.5" style="fill:${col}"/>` +
    `<rect x="${cx - h - 1.1}" y="${(Y(cy) - 0.4).toFixed(2)}" width="${w + 2.2}" height=".8" style="fill:${FACE}" opacity=".75"/>` +
    `<rect x="${cx - h - 0.6}" y="${(y0 - 0.5).toFixed(2)}" width="${w + 1.2}" height="2.6" rx="1.3" style="fill:${col}"/>` +
    `<rect x="${cx - h - 0.6}" y="${(y0 + len - 2.1).toFixed(2)}" width="${w + 1.2}" height="2.6" rx="1.3" style="fill:${col}"/>` +
    `</g>`;
}

const BAMBOO: [number, number, string][][] = [
  [],
  [[30, 22, GRN], [30, 58, GRN]],
  [[30, 22, GRN], [18, 58, GRN], [42, 58, GRN]],
  [[18, 22, GRN], [42, 22, BLU], [18, 58, BLU], [42, 58, GRN]],
  [[15, 22, GRN], [45, 22, BLU], [30, 40, RED], [15, 58, BLU], [45, 58, GRN]],
  [[15, 22, GRN], [30, 22, GRN], [45, 22, GRN], [15, 58, BLU], [30, 58, BLU], [45, 58, BLU]],
  [[30, 14, RED], [15, 42, GRN], [30, 42, BLU], [45, 42, GRN], [15, 67, GRN], [30, 67, BLU], [45, 67, GRN]],
  [[11, 22, GRN], [23.7, 22, GRN], [36.3, 22, GRN], [49, 22, GRN], [11, 58, BLU], [23.7, 58, BLU], [36.3, 58, BLU], [49, 58, BLU]],
  [[14, 15, GRN], [30, 15, RED], [46, 15, GRN], [14, 40, BLU], [30, 40, RED], [46, 40, BLU], [14, 65, GRN], [30, 65, RED], [46, 65, GRN]],
];

function oneBamboo() {
  // a little sprig: a tall stalk, two leaves and a red seed, framed by a ring
  let s = '';
  s += `<ellipse cx="30" cy="${Y(40)}" rx="22" ry="31" style="fill:none;stroke:${BLU};stroke-width:1.4" opacity=".55"/>`;
  s += `<rect x="26.6" y="${Y(10)}" width="6.8" height="${Y(60)}" rx="3.2" style="fill:${GRN}"/>`;
  s += `<rect x="29.2" y="${Y(13)}" width="1.4" height="${Y(54)}" rx=".7" style="fill:${FACE}" opacity=".55"/>`;
  for (const y of [26, 42, 58]) s += `<rect x="25.4" y="${Y(y) - 1.3}" width="9.2" height="2.6" rx="1.3" style="fill:${GRN}"/>`;
  s += `<path d="M33 ${Y(26)} C 42 ${Y(14)}, 50 ${Y(14)}, 52 ${Y(10)} C 50 ${Y(22)}, 42 ${Y(26)}, 33 ${Y(28)} Z" style="fill:${GRN}"/>`;
  s += `<path d="M27 ${Y(44)} C 18 ${Y(34)}, 10 ${Y(36)}, 8 ${Y(30)} C 10 ${Y(44)}, 18 ${Y(48)}, 27 ${Y(47)} Z" style="fill:${GRN}"/>`;
  s += `<path d="M33 ${Y(58)} C 40 ${Y(52)}, 46 ${Y(54)}, 49 ${Y(50)} C 47 ${Y(60)}, 41 ${Y(62)}, 33 ${Y(61)} Z" style="fill:${BLU}"/>`;
  s += `<circle cx="38" cy="${Y(70)}" r="4.2" style="fill:${RED}"/><circle cx="36.8" cy="${Y(68.8)}" r="1.2" style="fill:${FACE}" opacity=".8"/>`;
  s += `<circle cx="22" cy="${Y(16)}" r="2.8" style="fill:${RED}"/>`;
  return s;
}

const NUMS = '一二三四五六七八九';
const WINDS = '東南西北';
const FLOWERS = '梅蘭菊竹春夏秋冬';

/** SVG markup of a tile face glyph in a 60x74 frame. */
export function faceGlyph(k: number): string {
  if (k < 9) {
    return glyph(NUMS[k], 16, 3, 28, INK, 'Black') + glyph('萬', 11, 34, 38, RED, 'Black');
  }
  if (k < 18) {
    const n = k - 9;
    if (n === 0) return bigDot();
    return DOTS[n].map(([x, y, r, c]) => dot(x, y, r, c)).join('');
  }
  if (k < 27) {
    const n = k - 18;
    if (n === 0) return oneBamboo();
    const len = n >= 6 ? 20 : 27;
    const w = n === 7 ? 6.8 : n >= 4 ? 7.4 : 8.4;
    return BAMBOO[n].map(([x, y, c]) => stick(x, y, len, c, w)).join('');
  }
  if (k < 31) return glyph(WINDS[k - 27], 8, 14, 44, INK, 'Black');
  if (k === 31) return glyph('中', 6, 12, 48, RED, 'Black');
  if (k === 32) return glyph('發', 6, 12, 48, GRN, 'Black');
  if (k === 33)
    return `<rect x="13" y="13" width="34" height="48" rx="3" style="fill:none;stroke:${BLU};stroke-width:3.4"/>` +
      `<rect x="18" y="18" width="24" height="38" rx="1.5" style="fill:none;stroke:${BLU};stroke-width:1.4"/>`;
  const f = k - 34;
  const col = [RED, GRN, BLU, GRN, GRN, RED, BLU, INK][f];
  return glyph(NUMS[f % 4], 5, 4, 13, INK, 'Bold') + glyph(FLOWERS[f], 10, 20, 42, col, 'Black') +
    `<circle cx="47" cy="11" r="4" style="fill:${col}" opacity=".85"/>`;
}

export type BackPattern = 'plain' | 'lattice' | 'waves' | 'dots' | 'stripes' | 'clouds';
export const BACK_PATTERNS: BackPattern[] = ['plain', 'lattice', 'waves', 'dots', 'stripes', 'clouds'];

function patternBody(p: BackPattern): string {
  const s = 'stroke:var(--tbp);fill:none';
  switch (p) {
    case 'lattice':
      return `<pattern id="bp" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="10" height="10" style="fill:none"/><path d="M0 5H10M5 0V10" style="${s};stroke-width:1.3"/></pattern>`;
    case 'waves':
      return `<pattern id="bp" width="16" height="9" patternUnits="userSpaceOnUse"><path d="M0 9a8 8 0 0 1 16 0M-8 4.5a8 8 0 0 1 16 0M8 4.5a8 8 0 0 1 16 0" style="${s};stroke-width:1.2"/><path d="M3 9a5 5 0 0 1 10 0" style="${s};stroke-width:1"/></pattern>`;
    case 'dots':
      return `<pattern id="bp" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r="1.5" style="fill:var(--tbp)"/><circle cx="7" cy="7" r="1.5" style="fill:var(--tbp)"/></pattern>`;
    case 'stripes':
      return `<pattern id="bp" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)"><rect width="3.2" height="8" style="fill:var(--tbp)"/></pattern>`;
    case 'clouds':
      return `<pattern id="bp" width="24" height="18" patternUnits="userSpaceOnUse"><path d="M3 12c0-3 3-4 5-3c1-3 6-3 7 0c3-1 5 1 4 3M15 3c1-2 4-2 5 0" style="${s};stroke-width:1.3;stroke-linecap:round"/></pattern>`;
    default:
      return `<pattern id="bp" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="4" style="fill:none"/></pattern>`;
  }
}

/** Shared <defs>: gradients, tile bodies and every face symbol. Rebuilt when the back pattern changes. */
export function spriteMarkup(pattern: BackPattern): string {
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>`;
  s += `<linearGradient id="gFace" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" style="stop-color:var(--tf-hi)"/><stop offset=".55" style="stop-color:var(--tf)"/><stop offset="1" style="stop-color:var(--tf-lo)"/></linearGradient>`;
  s += `<linearGradient id="gSide" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--tf-lo)"/><stop offset="1" style="stop-color:var(--tf-side)"/></linearGradient>`;
  s += `<linearGradient id="gBack" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--tb)"/><stop offset="1" style="stop-color:var(--tb-lo)"/></linearGradient>`;
  s += `<linearGradient id="gBackTop" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" style="stop-color:var(--tb-hi)"/><stop offset=".6" style="stop-color:var(--tb)"/><stop offset="1" style="stop-color:var(--tb-lo)"/></linearGradient>`;
  s += patternBody(pattern);
  // face-up body: colored back slab, ivory side, ivory top
  s += `<symbol id="body-up" viewBox="0 0 64 88">` +
    `<rect x="3" y="9" width="60" height="79" rx="9" fill="#000" opacity=".22"/>` +
    `<rect x="2" y="6" width="60" height="80" rx="9" fill="url(#gBack)"/>` +
    `<rect x="2" y="3" width="60" height="78" rx="9" fill="url(#gSide)"/>` +
    `<rect x="2" y="1" width="60" height="74" rx="8.5" fill="url(#gFace)"/>` +
    `<rect x="2.9" y="1.9" width="58.2" height="72.2" rx="7.8" style="fill:none;stroke:var(--tf-hi);stroke-width:1.2" opacity=".9"/>` +
    `</symbol>`;
  // face-down body: ivory side under a colored top with a pattern
  s += `<symbol id="body-down" viewBox="0 0 64 88">` +
    `<rect x="3" y="9" width="60" height="79" rx="9" fill="#000" opacity=".22"/>` +
    `<rect x="2" y="6" width="60" height="80" rx="9" fill="url(#gSide)"/>` +
    `<rect x="2" y="3" width="60" height="78" rx="9" fill="url(#gBack)"/>` +
    `<rect x="2" y="1" width="60" height="74" rx="8.5" fill="url(#gBackTop)"/>` +
    `<rect x="2" y="1" width="60" height="74" rx="8.5" fill="url(#bp)" opacity=".5"/>` +
    `<rect x="6" y="5" width="52" height="66" rx="6" style="fill:none;stroke:var(--tbp);stroke-width:1.3" opacity=".75"/>` +
    `<rect x="2.9" y="1.9" width="58.2" height="72.2" rx="7.8" style="fill:none;stroke:var(--tb-hi);stroke-width:1.2" opacity=".8"/>` +
    `</symbol>`;
  for (let k = 0; k < 42; k++) s += `<symbol id="g${k}" viewBox="0 0 60 74">${faceGlyph(k)}</symbol>`;
  s += `</defs></svg>`;
  return s;
}

export function tileFaceSVG(k: number): string {
  return `<svg class="tf" viewBox="0 0 64 88"><use href="#body-up"/><use href="#g${k}" x="2" y="1" width="60" height="74"/></svg>`;
}
export function tileBackSVG(): string {
  return `<svg class="tb" viewBox="0 0 64 88"><use href="#body-down"/></svg>`;
}

/** Standalone glyph (e.g. wind characters for the HUD), coloured with currentColor. */
export function glyphSVG(ch: string): string {
  const g = G[`Black:${ch}`];
  return `<svg class="gl" viewBox="0 0 100 100"><path d="${g.d}" fill="currentColor"/></svg>`;
}
