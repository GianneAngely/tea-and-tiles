// Online rooms: WebRTC peer-to-peer through the free PeerJS cloud broker (no accounts) + public STUN.
// The host's browser owns the game; guests send their actions and get back only what their seat may see.
// Voice: an opt-in audio mesh (each player who turns the mic on calls every other player, one-way per call).
import Peer, { type DataConnection, type MediaConnection } from 'peerjs';

const PREFIX = 'teaandtiles-room-';
const ICE: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L

export interface Seat { name: string; peer: string | null; mic: boolean; bot: boolean }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Msg = { t: string; [k: string]: any };

export function newCode(n = 5) {
  let s = '';
  const r = crypto.getRandomValues(new Uint32Array(n));
  for (let i = 0; i < n; i++) s += CODE_CHARS[r[i] % CODE_CHARS.length];
  return s;
}
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

/** A link counts as gone when its WebRTC connection fails, or stays disconnected for 4 s (closed tab, lost Wi-Fi). */
function watchLink(c: DataConnection, dead: () => void) {
  const pc = c.peerConnection;
  if (!pc) return;
  let timer = 0;
  pc.addEventListener('connectionstatechange', () => {
    const st = pc.connectionState;
    clearTimeout(timer);
    if (st === 'failed' || st === 'closed') dead();
    else if (st === 'disconnected') timer = window.setTimeout(() => { if (pc.connectionState !== 'connected') dead(); }, 4000);
  });
}

export class Room {
  peer!: Peer;
  code = '';
  host: boolean;
  me = 0; // my seat (real index)
  seats: Seat[] = [];
  started = false;
  /** host: data link per guest seat; guest: the link to the host at index 0 */
  links = new Map<number, DataConnection>();
  onLobby: () => void = () => {};
  onMsg: (m: Msg, seat: number) => void = () => {};
  /** host: a guest seat went away; guest: the host went away */
  onLeave: (seat: number) => void = () => {};
  onError: (e: string) => void = () => {};
  // voice
  mic: MediaStream | null = null;
  private calls: MediaConnection[] = [];
  private audios = new Map<string, { el: HTMLAudioElement; level: () => number }>();
  speaking = new Set<number>();
  onSpeak: () => void = () => {};
  private ac: AudioContext | null = null;
  private meter = 0;

  constructor(host: boolean) {
    this.host = host;
  }

  private open(id?: string) {
    return new Promise<void>((ok, bad) => {
      const p = id ? new Peer(id, { config: { iceServers: ICE }, debug: 0 }) : new Peer({ config: { iceServers: ICE }, debug: 0 });
      this.peer = p;
      p.once('open', () => ok());
      p.on('error', (e: Error & { type?: string }) => {
        if (!p.open) bad(e);
        else if (e.type !== 'peer-unavailable') this.onError(e.type || e.message);
      });
      p.on('call', (c) => this.incoming(c));
    });
  }

  /** Host: claim a free code at the broker and open the lobby. */
  async create(name: string) {
    for (let tries = 0; ; tries++) {
      this.code = newCode();
      try { await this.open(PREFIX + this.code); break; } catch (e) {
        if ((e as { type?: string }).type !== 'unavailable-id' || tries > 4) throw e;
      }
    }
    this.seats = [{ name, peer: this.peer.id, mic: false, bot: false }, ...[1, 2, 3].map(() => ({ name: '', peer: null, mic: false, bot: false }))];
    this.peer.on('connection', (c) => this.accept(c));
    this.onLobby();
  }

  private accept(c: DataConnection) {
    c.on('open', () => {
      const seat = this.started ? -1 : this.seats.findIndex((s) => !s.peer);
      if (seat < 0) { c.send({ t: 'full', started: this.started }); setTimeout(() => c.close(), 300); return; }
      this.seats[seat] = { name: '…', peer: c.peer, mic: false, bot: false };
      this.links.set(seat, c);
      c.on('data', (d) => {
        const m = d as Msg;
        if (m.t === 'hello') { this.seats[seat].name = String(m.name || '').slice(0, 16) || `P${seat + 1}`; this.lobby(); }
        else if (m.t === 'mic') { this.seats[seat].mic = !!m.on; this.lobby(); }
        else this.onMsg(m, seat);
      });
      c.on('close', () => this.drop(seat, c));
      c.on('error', () => this.drop(seat, c));
      watchLink(c, () => { this.drop(seat, c); c.close(); });
      this.lobby();
    });
  }

  private drop(seat: number, c: DataConnection) {
    if (this.links.get(seat) !== c) return;
    this.links.delete(seat);
    this.dropAudio(this.seats[seat].peer);
    if (this.started) this.seats[seat] = { ...this.seats[seat], peer: null, mic: false, bot: true };
    else this.seats[seat] = { name: '', peer: null, mic: false, bot: false };
    this.lobby();
    this.onLeave(seat);
  }

  /** Host: send the seat list to everyone. */
  lobby() {
    for (const [seat, c] of this.links) c.send({ t: 'lobby', seats: this.seats, you: seat, started: this.started });
    this.onLobby();
  }

  /** Guest: connect to a host by code. */
  async join(code: string, name: string) {
    this.code = cleanCode(code);
    await this.open();
    await new Promise<void>((ok, bad) => {
      const c = this.peer.connect(PREFIX + this.code, { reliable: true });
      const fail = setTimeout(() => bad(new Error('timeout')), 15000);
      this.peer.on('error', (e: Error & { type?: string }) => { if (e.type === 'peer-unavailable') { clearTimeout(fail); bad(new Error('noroom')); } });
      c.on('open', () => { c.send({ t: 'hello', name }); });
      c.on('data', (d) => {
        const m = d as Msg;
        if (m.t === 'full') { clearTimeout(fail); bad(new Error(m.started ? 'started' : 'full')); return; }
        if (m.t === 'lobby') {
          const first = !this.links.size;
          this.links.set(0, c);
          this.seats = m.seats; this.me = m.you; this.started = m.started;
          // a player who left: drop their voice
          for (const id of [...this.audios.keys()]) if (!this.seats.some((s) => s.peer === id)) this.dropAudio(id);
          // voice: call players who joined after I turned the mic on
          if (this.mic) for (const s of this.seats) if (s.peer && s.peer !== this.peer.id && !this.calls.some((x) => x.peer === s.peer && x.open)) this.callOne(s.peer);
          if (first) { clearTimeout(fail); ok(); }
          this.onLobby();
          return;
        }
        this.onMsg(m, 0);
      });
      const gone = () => { if (this.links.get(0) === c) { this.links.delete(0); this.onLeave(0); } };
      c.on('close', gone);
      c.on('open', () => watchLink(c, () => { gone(); c.close(); }));
    });
  }

  /** Host: to one seat. Guest: to the host. */
  send(m: Msg, seat = 0) {
    this.links.get(seat)?.send(m);
  }

  connected(seat: number) {
    return this.links.has(seat);
  }

  // ------------------------------------------------------------ voice
  async micOn() {
    if (this.mic) return;
    this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    this.watch(this.peer.id, this.mic, false);
    for (const s of this.seats) if (s.peer && s.peer !== this.peer.id) this.callOne(s.peer);
    this.setMic(true);
  }

  micOff() {
    if (!this.mic) return;
    this.mic.getTracks().forEach((t) => t.stop());
    this.mic = null;
    this.calls.forEach((c) => c.close());
    this.calls = [];
    this.dropAudio(this.peer.id);
    this.setMic(false);
  }

  private setMic(on: boolean) {
    if (this.host) { this.seats[0].mic = on; this.lobby(); } else this.send({ t: 'mic', on });
  }

  private callOne(id: string) {
    if (!this.mic) return;
    const c = this.peer.call(id, this.mic);
    this.calls.push(c);
    c.on('close', () => (this.calls = this.calls.filter((x) => x !== c)));
  }

  private incoming(c: MediaConnection) {
    if (!this.seats.some((s) => s.peer === c.peer)) { c.close(); return; }
    c.on('stream', (st) => this.watch(c.peer, st, true));
    c.on('close', () => this.dropAudio(c.peer));
    c.answer(); // listen only; my own mic goes out on my own calls
  }

  /** Remote streams that are connected (tests read this). */
  get remoteAudio() {
    return [...this.audios.keys()].filter((k) => k !== this.peer?.id).length;
  }

  private watch(id: string, st: MediaStream, play: boolean) {
    this.dropAudio(id);
    const el = new Audio();
    el.srcObject = st;
    el.muted = !play;
    if (play) void el.play().catch(() => {});
    this.ac ??= new AudioContext();
    void this.ac.resume().catch(() => {});
    const an = this.ac.createAnalyser();
    an.fftSize = 512;
    this.ac.createMediaStreamSource(st).connect(an);
    const buf = new Uint8Array(an.fftSize);
    const level = () => {
      an.getByteTimeDomainData(buf);
      let m = 0;
      for (const v of buf) m = Math.max(m, Math.abs(v - 128));
      return m / 128;
    };
    this.audios.set(id, { el, level });
    if (!this.meter) this.meter = window.setInterval(() => this.tick(), 150);
  }

  private dropAudio(id: string | null) {
    if (!id) return;
    const a = this.audios.get(id);
    if (!a) return;
    a.el.srcObject = null;
    this.audios.delete(id);
  }

  private tick() {
    const now = new Set<number>();
    for (const [id, a] of this.audios) {
      const seat = this.seats.findIndex((s) => s.peer === id);
      if (seat >= 0 && a.level() > 0.06) now.add(seat);
    }
    const changed = now.size !== this.speaking.size || [...now].some((s) => !this.speaking.has(s));
    this.speaking = now;
    if (changed) this.onSpeak();
  }

  close() {
    this.micOff();
    clearInterval(this.meter);
    this.meter = 0;
    for (const c of this.links.values()) c.close();
    this.links.clear();
    void this.ac?.close().catch(() => {});
    this.ac = null;
    this.peer?.destroy();
  }
}
