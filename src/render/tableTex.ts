// Canvas textures for the 3D table: felt cloth with a printed design, wood grain,
// the tile glyph atlas, the tile back pattern and small sprites. All generated in code.
import glyphData from './glyphs.json';
import { faceGlyph, type BackPattern } from './tileArt';
import { mix, themeVars, type ClothPattern, type Theme } from '../ui/theme';

const G = glyphData as Record<string, { d: string; w: number; h: number }>;

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')!] as const;
}

/** Small seeded random so textures look the same every time. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// ---------------------------------------------------------------- felt
/**
 * Felt colour map for the playing surface (square, covers the whole felt).
 * Lamp pool in the middle, vignette at the edges, a printed design at low contrast,
 * an embroidered border and corner ornaments.
 */
export function feltTexture(t: Theme, size: number): HTMLCanvasElement {
  const [c, x] = canvas(size, size);
  const S = size;
  const felt = t.felt;
  // base: lamp pool + vignette
  const g = x.createRadialGradient(S / 2, S * 0.5, S * 0.04, S / 2, S / 2, S * 0.72);
  g.addColorStop(0, mix(felt, '#fff3d6', 0.16));
  g.addColorStop(0.45, felt);
  g.addColorStop(1, mix(felt, '#000000', 0.42));
  x.fillStyle = g;
  x.fillRect(0, 0, S, S);
  // fibres
  const r = rng(7);
  x.globalAlpha = 0.05;
  for (let i = 0; i < S * 6; i++) {
    x.strokeStyle = r() > 0.5 ? '#ffffff' : '#000000';
    const px = r() * S, py = r() * S, a = r() * Math.PI, l = 2 + r() * 6;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
  }
  x.globalAlpha = 1;
  // printed design, tinted from the felt colour
  const ink = mix(felt, '#fff6e0', 0.3);
  const shade = mix(felt, '#000000', 0.2);
  x.save();
  drawCloth(x, t.cloth, S, ink, shade);
  x.restore();
  // embroidered border + corners
  const trim = mix(t.wood, '#e8c37a', 0.65);
  const m = S * 0.045;
  x.strokeStyle = trim;
  x.globalAlpha = 0.78;
  x.lineWidth = S * 0.005;
  x.strokeRect(m, m, S - 2 * m, S - 2 * m);
  x.globalAlpha = 0.5;
  x.lineWidth = S * 0.002;
  x.setLineDash([S * 0.006, S * 0.004]);
  x.strokeRect(m + S * 0.01, m + S * 0.01, S - 2 * m - S * 0.02, S - 2 * m - S * 0.02);
  x.setLineDash([]);
  x.globalAlpha = 0.8;
  for (let i = 0; i < 4; i++) {
    x.save();
    x.translate(i % 2 ? S - m : m, i < 2 ? m : S - m);
    x.scale(i % 2 ? -1 : 1, i < 2 ? 1 : -1);
    cornerScroll(x, S * 0.08, trim);
    x.restore();
  }
  x.globalAlpha = 1;
  // soft dark edge where felt meets wood
  const e = x.createLinearGradient(0, 0, S * 0.03, 0);
  e.addColorStop(0, 'rgba(0,0,0,.45)'); e.addColorStop(1, 'rgba(0,0,0,0)');
  for (let i = 0; i < 4; i++) {
    x.save(); x.translate(S / 2, S / 2); x.rotate((i * Math.PI) / 2); x.translate(-S / 2, -S / 2);
    x.fillStyle = e; x.fillRect(0, 0, S * 0.03, S);
    x.restore();
  }
  return c;
}

function cornerScroll(x: CanvasRenderingContext2D, s: number, col: string) {
  x.strokeStyle = col;
  x.lineWidth = s * 0.06;
  x.lineCap = 'round';
  x.beginPath();
  x.moveTo(s * 0.2, s * 1.1); x.lineTo(s * 0.2, s * 0.45);
  x.arc(s * 0.45, s * 0.45, s * 0.25, Math.PI, Math.PI * 1.5);
  x.lineTo(s * 1.1, s * 0.2);
  x.stroke();
  x.beginPath(); x.arc(s * 0.62, s * 0.62, s * 0.17, 0, Math.PI * 1.6); x.stroke();
  x.beginPath(); x.arc(s * 0.62, s * 0.62, s * 0.05, 0, Math.PI * 2); x.fillStyle = col; x.fill();
}

function drawCloth(x: CanvasRenderingContext2D, p: ClothPattern, S: number, ink: string, shade: string) {
  x.strokeStyle = ink; x.fillStyle = ink;
  x.lineCap = 'round'; x.lineJoin = 'round';
  const inner = (draw: () => void) => {
    x.save();
    x.beginPath(); x.rect(S * 0.06, S * 0.06, S * 0.88, S * 0.88); x.clip();
    draw();
    x.restore();
  };
  if (p === 'clouds') {
    inner(() => {
      x.globalAlpha = 0.27; x.lineWidth = S * 0.0034;
      const st = S / 9;
      for (let j = 0; j < 10; j++) for (let i = 0; i < 10; i++) {
        const cx = i * st + (j % 2) * st * 0.5, cy = j * st;
        cloud(x, cx, cy, st * 0.34);
      }
    });
  } else if (p === 'lattice') {
    inner(() => {
      x.globalAlpha = 0.23; x.lineWidth = S * 0.0026;
      const st = S / 22;
      for (let i = -24; i < 48; i++) {
        x.beginPath(); x.moveTo(i * st, 0); x.lineTo(i * st + S, S); x.stroke();
        x.beginPath(); x.moveTo(i * st, S); x.lineTo(i * st + S, 0); x.stroke();
      }
      x.globalAlpha = 0.16;
      for (let j = 0; j < 23; j++) for (let i = 0; i < 23; i++) { x.beginPath(); x.arc(i * st, j * st, S * 0.003, 0, 7); x.fill(); }
    });
  } else if (p === 'waves') {
    inner(() => {
      x.globalAlpha = 0.23; x.lineWidth = S * 0.0028;
      const r = S / 26;
      for (let j = 0; j < 30; j++) for (let i = -1; i < 15; i++) {
        const cx = i * r * 2 + (j % 2) * r, cy = j * r * 0.9;
        for (const k of [1, 0.68, 0.36]) { x.beginPath(); x.arc(cx, cy, r * k, Math.PI, 0); x.stroke(); }
      }
    });
  } else if (p === 'blossom') {
    inner(() => {
      const r = rng(3);
      x.globalAlpha = 0.26;
      for (let i = 0; i < 70; i++) blossom(x, r() * S, r() * S, S * (0.012 + r() * 0.014), r() * 6);
    });
  } else if (p === 'compass') {
    x.globalAlpha = 0.21;
    x.translate(S / 2, S / 2);
    x.lineWidth = S * 0.003;
    for (const rr of [0.2, 0.36, 0.37]) { x.beginPath(); x.arc(0, 0, S * rr, 0, 7); x.stroke(); }
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, L = i % 4 === 0 ? 0.43 : i % 2 === 0 ? 0.33 : 0.26, w = i % 4 === 0 ? 0.035 : 0.022;
      x.beginPath();
      x.moveTo(Math.cos(a) * S * L, Math.sin(a) * S * L);
      x.lineTo(Math.cos(a + Math.PI / 2) * S * w, Math.sin(a + Math.PI / 2) * S * w);
      x.lineTo(Math.cos(a - Math.PI / 2) * S * w, Math.sin(a - Math.PI / 2) * S * w);
      x.closePath();
      x.globalAlpha = i % 2 ? 0.12 : 0.19;
      x.fill();
    }
    x.globalAlpha = 0.25;
    const winds = ['東', '南', '西', '北'];
    // owner of each side reads their own wind: south edge = 南 is not right for every seat, so stay generic: four winds around the ring
    for (let i = 0; i < 4; i++) {
      x.save(); x.rotate((i * Math.PI) / 2);
      drawGlyph(x, winds[[1, 2, 3, 0][i]], 0, S * 0.405, S * 0.05, ink);
      x.restore();
    }
  }
  // centre medallion under the console for the all-over patterns (compass draws its own)
  if (p !== 'compass' && p !== 'none') {
    x.save();
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.translate(S / 2, S / 2);
    x.globalAlpha = 0.24; x.lineWidth = S * 0.003;
    for (const rr of [0.15, 0.162]) { x.beginPath(); x.arc(0, 0, S * rr, 0, 7); x.stroke(); }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, d = S * 0.156, w = S * 0.01;
      x.beginPath();
      x.moveTo(Math.cos(a) * (d - w * 1.6), Math.sin(a) * (d - w * 1.6));
      x.lineTo(Math.cos(a + 0.06) * d, Math.sin(a + 0.06) * d);
      x.lineTo(Math.cos(a) * (d + w * 1.6), Math.sin(a) * (d + w * 1.6));
      x.lineTo(Math.cos(a - 0.06) * d, Math.sin(a - 0.06) * d);
      x.closePath(); x.fill();
    }
    x.restore();
  }
  void shade;
}

function cloud(x: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  x.beginPath();
  x.moveTo(cx - s, cy + s * 0.3);
  x.bezierCurveTo(cx - s * 1.1, cy - s * 0.3, cx - s * 0.4, cy - s * 0.5, cx - s * 0.2, cy - s * 0.15);
  x.bezierCurveTo(cx - s * 0.1, cy - s * 0.8, cx + s * 0.7, cy - s * 0.7, cx + s * 0.5, cy);
  x.bezierCurveTo(cx + s * 1.0, cy - s * 0.2, cx + s * 1.2, cy + s * 0.3, cx + s * 0.8, cy + s * 0.3);
  x.stroke();
  x.beginPath(); x.arc(cx + s * 0.1, cy - s * 0.05, s * 0.18, 0, Math.PI * 1.5); x.stroke();
}

function blossom(x: CanvasRenderingContext2D, cx: number, cy: number, s: number, rot: number) {
  x.save(); x.translate(cx, cy); x.rotate(rot);
  for (let i = 0; i < 5; i++) {
    x.rotate((Math.PI * 2) / 5);
    x.beginPath(); x.ellipse(0, -s * 0.62, s * 0.42, s * 0.6, 0, 0, 7); x.fill();
  }
  x.globalCompositeOperation = 'destination-out';
  x.beginPath(); x.arc(0, 0, s * 0.18, 0, 7); x.fill();
  x.restore();
}

/** Glyph from the Noto Serif TC outlines, centred at (cx, cy), size s. */
export function drawGlyph(x: CanvasRenderingContext2D, ch: string, cx: number, cy: number, s: number, fill: string) {
  const g = G[`Black:${ch}`];
  if (!g) return;
  x.save();
  x.translate(cx - s / 2, cy - s / 2);
  x.scale(s / 100, s / 100);
  x.fillStyle = fill;
  x.fill(new Path2D(g.d));
  x.restore();
}

/** Tiling bump map for the woven cloth (used as a normal map source). */
export function weaveNormal(size = 256): HTMLCanvasElement {
  const [c, x] = canvas(size, size);
  const img = x.createImageData(size, size);
  const h = new Float32Array(size * size);
  const r = rng(11);
  const cell = 4;
  for (let y = 0; y < size; y++) for (let i = 0; i < size; i++) {
    const u = (i % cell) / cell, v = (y % cell) / cell;
    const over = ((Math.floor(i / cell) + Math.floor(y / cell)) & 1) === 0;
    const thread = over ? Math.sin(u * Math.PI) : Math.sin(v * Math.PI);
    h[y * size + i] = thread * 0.6 + r() * 0.4;
  }
  for (let y = 0; y < size; y++) for (let i = 0; i < size; i++) {
    const hx = h[y * size + ((i + 1) % size)] - h[y * size + ((i - 1 + size) % size)];
    const hy = h[((y + 1) % size) * size + i] - h[((y - 1 + size) % size) * size + i];
    const k = (y * size + i) * 4;
    img.data[k] = 128 - hx * 60; img.data[k + 1] = 128 - hy * 60; img.data[k + 2] = 255; img.data[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return c;
}

// ---------------------------------------------------------------- wood
export function woodTexture(base: string, w = 1024, h = 128): HTMLCanvasElement {
  const [c, x] = canvas(w, h);
  x.fillStyle = base;
  x.fillRect(0, 0, w, h);
  const r = rng(5);
  for (let i = 0; i < 90; i++) {
    const y0 = r() * h, amp = 2 + r() * 6, freq = 0.004 + r() * 0.01, ph = r() * 6;
    x.strokeStyle = r() > 0.4 ? mix(base, '#000000', 0.25 + r() * 0.2) : mix(base, '#ffe2b8', 0.12 + r() * 0.1);
    x.globalAlpha = 0.25 + r() * 0.35;
    x.lineWidth = 0.6 + r() * 1.8;
    x.beginPath();
    for (let px = 0; px <= w; px += 8) {
      const py = y0 + Math.sin(px * freq + ph) * amp + Math.sin(px * freq * 3.1 + ph) * amp * 0.3;
      px ? x.lineTo(px, py) : x.moveTo(px, py);
    }
    x.stroke();
  }
  // a couple of knots
  for (let i = 0; i < 3; i++) {
    const kx = r() * w, ky = r() * h;
    for (let k = 6; k > 0; k--) {
      x.globalAlpha = 0.18; x.strokeStyle = mix(base, '#000000', 0.4);
      x.beginPath(); x.ellipse(kx, ky, k * 4, k * 1.6, 0, 0, 7); x.stroke();
    }
  }
  x.globalAlpha = 1;
  return c;
}

// ---------------------------------------------------------------- tiles
export const ATLAS_COLS = 7, ATLAS_ROWS = 6, CELL_W = 240, CELL_H = 296;

function resolveVars(svg: string, vars: Record<string, string>) {
  return svg.replace(/var\((--[\w-]+)\)/g, (_, k) => vars[k] ?? '#000');
}

function loadSVG(svg: string, w: number, h: number): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image(w, h);
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}

/** All 42 face glyphs in one transparent canvas (7 x 6 cells of 60x74 viewBox units). `scale` 0.5 on low quality (phones). */
export async function glyphAtlas(t: Theme, scale = 1): Promise<HTMLCanvasElement> {
  const vars = themeVars(t);
  const W = ATLAS_COLS * CELL_W * scale, H = ATLAS_ROWS * CELL_H * scale;
  let body = '';
  for (let k = 0; k < 42; k++) {
    const cx = (k % ATLAS_COLS) * 60, cy = Math.floor(k / ATLAS_COLS) * 74;
    body += `<g transform="translate(${cx} ${cy})">${faceGlyph(k)}</g>`;
  }
  const svg = resolveVars(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${ATLAS_COLS * 60} ${ATLAS_ROWS * 74}">${body}</svg>`, vars);
  const img = await loadSVG(svg, W, H);
  const [c, x] = canvas(W, H);
  x.drawImage(img, 0, 0, W, H);
  return c;
}

const PATTERN_SVG: Record<BackPattern, string> = {
  plain: '',
  lattice: `<pattern id="p" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 5H10M5 0V10" stroke="C" stroke-width="1.3" fill="none"/></pattern>`,
  waves: `<pattern id="p" width="16" height="9" patternUnits="userSpaceOnUse"><path d="M0 9a8 8 0 0 1 16 0M-8 4.5a8 8 0 0 1 16 0M8 4.5a8 8 0 0 1 16 0" stroke="C" stroke-width="1.2" fill="none"/><path d="M3 9a5 5 0 0 1 10 0" stroke="C" fill="none"/></pattern>`,
  dots: `<pattern id="p" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r="1.5" fill="C"/><circle cx="7" cy="7" r="1.5" fill="C"/></pattern>`,
  stripes: `<pattern id="p" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)"><rect width="3.2" height="8" fill="C"/></pattern>`,
  clouds: `<pattern id="p" width="24" height="18" patternUnits="userSpaceOnUse"><path d="M3 12c0-3 3-4 5-3c1-3 6-3 7 0c3-1 5 1 4 3M15 3c1-2 4-2 5 0" stroke="C" stroke-width="1.3" stroke-linecap="round" fill="none"/></pattern>`,
};

/** Small table-design swatch for the customizer: the cloth print on the felt colour, boosted so it reads at icon size. */
export function clothSwatch(t: Theme, p: ClothPattern, size = 128): string {
  const S = 288;
  const [pc, px] = canvas(S, S);
  drawCloth(px, p, S, mix(t.felt, '#fff6e0', 0.55), mix(t.felt, '#000000', 0.3));
  const [c, x] = canvas(size, size);
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size * 0.75);
  g.addColorStop(0, mix(t.felt, '#fff3d6', 0.12));
  g.addColorStop(1, mix(t.felt, '#000000', 0.25));
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  const m = S * 0.16;
  for (let i = 0; i < 3; i++) x.drawImage(pc, m, m, S - 2 * m, S - 2 * m, 0, 0, size, size);
  return c.toDataURL('image/jpeg', 0.85);
}

/** Small tile-back swatch (inline SVG) for the customizer: back colour + pattern + inner line. */
export function backSwatchSVG(t: Theme, p: BackPattern): string {
  const col = themeVars(t)['--tbp'];
  const pat = PATTERN_SVG[p].replace(/"C"/g, `"${col}"`).replace('id="p"', `id="bs-${p}"`);
  return `<svg viewBox="0 0 60 80" aria-hidden="true"><defs>${pat}</defs><rect width="60" height="80" rx="9" fill="${t.back}"/>` +
    (pat ? `<rect x="2" y="2" width="56" height="76" rx="7" fill="url(#bs-${p})" opacity=".55"/>` : '') +
    `<rect x="5" y="5" width="50" height="70" rx="5" fill="none" stroke="${col}" stroke-width="1.4" opacity=".8"/></svg>`;
}

/** Back decal: pattern + inner line, transparent elsewhere (60x80 units). */
export async function backTexture(t: Theme): Promise<HTMLCanvasElement> {
  const col = themeVars(t)['--tbp'];
  const pat = PATTERN_SVG[t.pattern].replace(/"C"/g, `"${col}"`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="320" viewBox="0 0 60 80"><defs>${pat}</defs>` +
    (pat ? `<rect x="2" y="2" width="56" height="76" rx="7" fill="url(#p)" opacity=".55"/>` : '') +
    `<rect x="5" y="5" width="50" height="70" rx="5" fill="none" stroke="${col}" stroke-width="1.4" opacity=".8"/></svg>`;
  const img = await loadSVG(svg, 240, 320);
  const [c, x] = canvas(240, 320);
  x.drawImage(img, 0, 0);
  return c;
}

/** Soft rounded glow used under highlighted tiles. */
export function glowSprite(): HTMLCanvasElement {
  const [c, x] = canvas(128, 160);
  x.filter = 'blur(10px)';
  x.fillStyle = '#ffffff';
  x.beginPath(); x.roundRect(22, 22, 84, 116, 16); x.fill();
  return c;
}

/** Round soft dot (dust, steam). */
export function softDot(): HTMLCanvasElement {
  const [c, x] = canvas(64, 64);
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return c;
}

/** Petal shape for the win burst. */
export function petalSprite(): HTMLCanvasElement {
  const [c, x] = canvas(64, 64);
  x.fillStyle = '#ffffff';
  x.beginPath();
  x.moveTo(32, 4); x.bezierCurveTo(60, 20, 52, 52, 32, 60); x.bezierCurveTo(12, 52, 4, 20, 32, 4);
  x.fill();
  return c;
}

/** Top of the centre console: round, tiles left, seat winds (rotated so each seat reads its own). */
/** 7-segment digit (an LED read-out like a real auto table's counter); lit segments glow, unlit ones stay faintly visible. */
function ledDigit(x: CanvasRenderingContext2D, d: string, cx: number, cy: number, h: number, on: string, off: string) {
  const SEG: Record<string, string> = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', ' ': '' };
  const w = h * 0.52, t = h * 0.13, hw = w / 2, hh = h / 2;
  const segs: Record<string, [number, number, number, number]> = {
    a: [-hw + t * 0.6, -hh, w - t * 1.2, t], g: [-hw + t * 0.6, -t / 2, w - t * 1.2, t], d: [-hw + t * 0.6, hh - t, w - t * 1.2, t],
    f: [-hw, -hh + t * 0.6, t, hh - t * 0.6], b: [hw - t, -hh + t * 0.6, t, hh - t * 0.6],
    e: [-hw, t * 0.1, t, hh - t * 0.7], c: [hw - t, t * 0.1, t, hh - t * 0.7],
  };
  x.save();
  x.translate(cx, cy);
  x.transform(1, 0, -0.08, 1, 0, 0); // a slight slant
  for (const [k, [sx, sy, sw, sh]] of Object.entries(segs)) {
    const lit = (SEG[d] ?? '').includes(k);
    x.fillStyle = lit ? on : off;
    x.shadowColor = lit ? on : 'transparent';
    x.shadowBlur = lit ? h * 0.18 : 0;
    x.beginPath(); x.roundRect(sx, sy, sw, sh, t / 2); x.fill();
  }
  x.restore();
}

export function consoleTexture(c: HTMLCanvasElement, o: { round: string; roundLabel: string; left: number; leftLabel: string; seatWinds: number[]; turn: number | null; dealer: number; wood: string }) {
  const S = c.width;
  const x = c.getContext('2d')!;
  x.clearRect(0, 0, S, S);
  const g = x.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0, '#2a2a2e'); g.addColorStop(1, '#151518');
  x.fillStyle = g;
  // round control plate: dark face, a gold ring with ticks, the dice dome in the middle (3D, on top of this)
  x.beginPath(); x.arc(S / 2, S / 2, S * 0.5, 0, 7); x.fill();
  x.strokeStyle = 'rgba(232,195,122,.6)'; x.lineWidth = S * 0.008;
  x.beginPath(); x.arc(S / 2, S / 2, S * 0.455, 0, 7); x.stroke();
  x.strokeStyle = 'rgba(120,200,190,.22)'; x.lineWidth = S * 0.01;
  x.beginPath(); x.arc(S / 2, S / 2, S * 0.235, 0, 7); x.stroke();
  x.strokeStyle = 'rgba(232,195,122,.3)'; x.lineWidth = S * 0.004;
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2, r0 = S * (i % 4 === 0 ? 0.415 : 0.428), r1 = S * 0.44;
    x.beginPath(); x.moveTo(S / 2 + Math.cos(a) * r0, S / 2 + Math.sin(a) * r0); x.lineTo(S / 2 + Math.cos(a) * r1, S / 2 + Math.sin(a) * r1); x.stroke();
  }
  x.textAlign = 'center'; x.textBaseline = 'middle';
  // tiles-left LED read-out on the far side of the dome
  {
    const bw = S * 0.4, bh = S * 0.115, bx = S / 2 - bw / 2, by = S * 0.152;
    x.fillStyle = '#0b0a09';
    x.strokeStyle = 'rgba(232,195,122,.45)'; x.lineWidth = S * 0.005;
    x.beginPath(); x.roundRect(bx, by, bw, bh, S * 0.02); x.fill(); x.stroke();
    const dh = bh * 0.68, digits = String(Math.max(0, Math.min(999, o.left))).padStart(3, ' ');
    for (let i = 0; i < 3; i++) ledDigit(x, digits[i], bx + bw * 0.47 + i * dh * 0.66, by + bh / 2, dh, '#ffb347', 'rgba(255,179,71,.08)');
    x.fillStyle = 'rgba(255,214,150,.75)';
    x.font = `800 ${S * 0.034}px Nunito, sans-serif`;
    x.fillText(o.leftLabel.toUpperCase(), bx + bw * 0.19, by + bh / 2);
  }
  // round name on the near side
  x.fillStyle = 'rgba(255,240,215,.85)';
  x.font = `700 ${S * 0.052}px Nunito, sans-serif`;
  x.fillText(o.roundLabel, S / 2, S * 0.77);
  // wind lights round the plate, each with a small lamp: green = whose turn, red = dealer (who started)
  const winds = '東南西北';
  for (let s = 0; s < 4; s++) {
    x.save();
    x.translate(S / 2, S / 2);
    x.rotate((-s * Math.PI) / 2);
    const on = o.turn === s;
    const cy = S * 0.39, r = S * 0.052;
    if (on) { x.shadowColor = 'rgba(255,205,90,.95)'; x.shadowBlur = S * 0.05; }
    x.fillStyle = on ? '#e6b640' : s === o.dealer ? 'rgba(230,182,64,.25)' : 'rgba(255,255,255,.1)';
    x.beginPath(); x.arc(0, cy, r, 0, 7); x.fill();
    x.shadowBlur = 0;
    if (s === o.dealer && !on) { x.strokeStyle = '#e6b640'; x.lineWidth = S * 0.007; x.stroke(); }
    drawGlyph(x, winds[o.seatWinds[s]], 0, cy, r * 1.25, on ? '#3b2a10' : '#f4e6c8');
    for (const [dx, col, lit] of [[-r * 1.75, '#57d18a', on], [r * 1.75, '#ff5a4a', s === o.dealer]] as [number, string, boolean][]) {
      x.fillStyle = lit ? col : 'rgba(255,255,255,.12)';
      x.shadowColor = lit ? col : 'transparent'; x.shadowBlur = lit ? S * 0.025 : 0;
      x.beginPath(); x.arc(dx, cy, S * 0.012, 0, 7); x.fill();
      x.shadowBlur = 0;
    }
    x.restore();
  }
}
