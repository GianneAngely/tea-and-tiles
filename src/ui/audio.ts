// CC0 audio (see CREDITS.md). WebAudio for effects, streamed <audio> decks with crossfades for music.
type Sfx = 'clack' | 'draw' | 'deal' | 'claim' | 'select' | 'click' | 'confirm' | 'win' | 'fanfare' | 'drawgame' | 'award' | 'back' | 'shuffle' | 'settle' | 'tick' | 'meld';
export type Track = 'title' | 'game' | 'late' | 'lobby';
const FILES: Record<string, string> = {
  clack1: 'clack1', clack2: 'clack2', clack3: 'clack3', draw: 'draw', deal: 'deal', claim: 'claim', select: 'select',
  click: 'click', confirm: 'confirm', win: 'win', fanfare: 'fanfare', drawgame: 'drawgame', award: 'award', back: 'back', shuffle: 'shuffle',
  settle: 'settle', tick: 'tick', meld: 'meld',
};

let ctx: AudioContext | null = null;
let gain: GainNode | null = null;
const buffers = new Map<string, AudioBuffer>();
let sfxVol = 0.8;
let musicVol = 0.6;
let track: Track | null = null;
let unlocked = false;
let bg = false; // app/tab in the background: everything silent

const url = (n: string) => `audio/${n}.mp3`;

async function loadAll() {
  if (!ctx) return;
  await Promise.all(Object.entries(FILES).map(async ([k, f]) => {
    try {
      const r = await fetch(url(f));
      buffers.set(k, await ctx!.decodeAudioData(await r.arrayBuffer()));
    } catch { /* missing sound: stay silent */ }
  }));
}

/** Call from the first user gesture (browsers block audio before that). */
export function unlockAudio() {
  if (unlocked) return;
  unlocked = true;
  try {
    ctx = new AudioContext();
    gain = ctx.createGain();
    gain.gain.value = sfxVol;
    gain.connect(ctx.destination);
    void loadAll();
  } catch { ctx = null; }
  if (track) playMusic(track, true);
  if (document.hidden) setBackground(true);
}

export function setVolumes(sfx: number, mus: number) {
  sfxVol = sfx;
  musicVol = mus;
  if (gain) gain.gain.value = sfx;
  for (const d of decks) if (d.el) d.el.volume = d.level * mus;
  if (mus === 0) decks.forEach((d) => d.el?.pause());
  else if (unlocked && !bg && track) { const d = decks.find((x) => x.track === track); if (d?.el?.paused) void d.el.play().catch(() => {}); else if (!d) playMusic(track, true); }
}

export function sfx(name: Sfx, rate = 1) {
  if (!ctx || !gain || sfxVol <= 0 || bg) return;
  const key = name === 'clack' ? `clack${1 + Math.floor(Math.random() * 3)}` : name;
  const b = buffers.get(key);
  if (!b) return;
  const src = ctx.createBufferSource();
  src.buffer = b;
  // tile sounds never repeat exactly: a small random pitch for every clack, tap and slide
  const vary = name === 'clack' || name === 'settle' || name === 'draw' || name === 'meld' ? 0.92 + Math.random() * 0.16 : 1;
  src.playbackRate.value = rate * vary;
  src.connect(gain);
  src.start();
}

/** Muffled machine rumble for the auto-table shuffle: the CC0 shuffle sound, slowed and low-passed, quiet. */
export function rumble() {
  if (!ctx || !gain || sfxVol <= 0 || bg) return;
  const b = buffers.get('shuffle');
  if (!b) return;
  const src = ctx.createBufferSource();
  src.buffer = b;
  src.playbackRate.value = 0.55;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 420;
  const g = ctx.createGain();
  g.gain.value = 0.45;
  src.connect(lp); lp.connect(g); g.connect(gain);
  src.start();
}

// ---------------------------------------------------------------- music
// Each track streams from its own <audio> (loaded on first use). Screens crossfade; a track loops by
// crossfading into a fresh copy of itself just before its end, so there is no gap at the seam.
interface Deck { track: Track; el: HTMLAudioElement; level: number; target: number }
let decks: Deck[] = [];
const FADE = 1.6; // seconds
const LOOP_X = 2.5; // loop crossfade length

function deck(t: Track): Deck {
  const el = new Audio(url(`music_${t}`));
  el.preload = 'auto';
  const d: Deck = { track: t, el, level: 0, target: 1 };
  el.volume = 0;
  el.addEventListener('timeupdate', () => {
    // near the end: start the next copy and let this one fade out
    if (d.target > 0 && track === t && el.duration && el.currentTime > el.duration - LOOP_X) { d.target = 0; start(t); }
  });
  el.addEventListener('ended', () => drop(d));
  return d;
}
function drop(d: Deck) { d.el.pause(); d.el.removeAttribute('src'); d.el.load(); decks = decks.filter((x) => x !== d); }
function start(t: Track) {
  const d = deck(t);
  decks.push(d);
  if (musicVol > 0 && !bg) void d.el.play().catch(() => {});
  tick();
}
let raf = 0;
let last = 0;
function tick() {
  if (raf) return;
  last = performance.now();
  const step = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    for (const d of [...decks]) {
      const rate = dt / (d.target > 0 ? FADE : d.track === track ? LOOP_X : FADE);
      d.level = d.target > d.level ? Math.min(d.target, d.level + rate) : Math.max(d.target, d.level - rate);
      d.el.volume = Math.max(0, Math.min(1, d.level * musicVol));
      if (d.target === 0 && d.level === 0) drop(d);
    }
    raf = decks.some((d) => d.level !== d.target) ? requestAnimationFrame(step) : 0;
  };
  raf = requestAnimationFrame(step);
}

export function playMusic(which: Track, force = false) {
  if (track === which && !force && decks.some((d) => d.track === which && d.target > 0)) return;
  track = which;
  if (!unlocked) return;
  for (const d of decks) if (d.track !== which) d.target = 0;
  if (!decks.some((d) => d.track === which && d.target > 0)) start(which);
  tick();
}

/** App or tab in the background: pause music and effects; back in front: carry on. */
export function setBackground(hidden: boolean) {
  if (bg === hidden) return;
  bg = hidden;
  if (hidden) { decks.forEach((d) => d.el.pause()); void ctx?.suspend().catch(() => {}); return; }
  void ctx?.resume().catch(() => {});
  if (musicVol > 0 && unlocked) decks.forEach((d) => void d.el.play().catch(() => {}));
}
document.addEventListener('visibilitychange', () => setBackground(document.hidden));
