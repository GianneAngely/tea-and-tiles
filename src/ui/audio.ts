// CC0 audio (see CREDITS.md). WebAudio for effects, a looping <audio> for music.
type Sfx = 'clack' | 'draw' | 'deal' | 'claim' | 'select' | 'click' | 'confirm' | 'win' | 'fanfare' | 'drawgame' | 'award' | 'back' | 'shuffle';
const FILES: Record<string, string> = {
  clack1: 'clack1', clack2: 'clack2', clack3: 'clack3', draw: 'draw', deal: 'deal', claim: 'claim', select: 'select',
  click: 'click', confirm: 'confirm', win: 'win', fanfare: 'fanfare', drawgame: 'drawgame', award: 'award', back: 'back', shuffle: 'shuffle',
};

let ctx: AudioContext | null = null;
let gain: GainNode | null = null;
const buffers = new Map<string, AudioBuffer>();
let sfxVol = 0.8;
let musicVol = 0.5;
let music: HTMLAudioElement | null = null;
let track: 'title' | 'game' | null = null;
let unlocked = false;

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
}

export function setVolumes(sfx: number, mus: number) {
  sfxVol = sfx;
  musicVol = mus;
  if (gain) gain.gain.value = sfx;
  if (music) {
    music.volume = mus;
    if (mus === 0) music.pause();
    else if (unlocked && music.paused) void music.play().catch(() => {});
  }
}

export function sfx(name: Sfx, rate = 1) {
  if (!ctx || !gain || sfxVol <= 0) return;
  const key = name === 'clack' ? `clack${1 + Math.floor(Math.random() * 3)}` : name;
  const b = buffers.get(key);
  if (!b) return;
  const src = ctx.createBufferSource();
  src.buffer = b;
  src.playbackRate.value = rate * (name === 'clack' ? 0.94 + Math.random() * 0.12 : 1);
  src.connect(gain);
  src.start();
}

/** Muffled machine rumble for the auto-table shuffle: the CC0 shuffle sound, slowed and low-passed, quiet. */
export function rumble() {
  if (!ctx || !gain || sfxVol <= 0) return;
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

export function playMusic(which: 'title' | 'game', force = false) {
  if (track === which && !force && music) return;
  track = which;
  if (!unlocked) return;
  if (!music) {
    music = new Audio();
    music.loop = true;
  }
  const next = url(`music_${which}`);
  if (!music.src.endsWith(next)) music.src = next;
  music.volume = musicVol;
  if (musicVol > 0) void music.play().catch(() => {});
}

document.addEventListener('visibilitychange', () => {
  if (!music) return;
  if (document.hidden) music.pause();
  else if (musicVol > 0 && unlocked) void music.play().catch(() => {});
});
