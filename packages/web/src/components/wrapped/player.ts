import trackUrl from '../../assets/wrapped/side-a.mp3';
import { BAR, FILM_SEC, LOOP_BARS } from './timeline';

let track: Promise<ArrayBuffer | null> | null = null;
/** Start downloading the soundtrack while the title card is up. */
export function preloadTrack() {
  track ??= fetch(trackUrl).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null).then((b) => { if (!b) track = null; return b; });
  return track;
}

/** One second of silence as a WAV blob URL. */
function silentWavUrl(): string {
  const n = 8000, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, n, true); v.setUint32(28, n, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  w(36, 'data'); v.setUint32(40, n, true); new Uint8Array(buf, 44).fill(128);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

/**
 * The film's clock. While the soundtrack plays, time is read from the audio hardware, so picture and
 * sound can't drift. Without audio (blocked, offline, still loading) a wall clock takes over.
 */
export class Player {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private buffer: AudioBuffer | null = null;
  private src: { node: AudioBufferSourceNode; gain: GainNode } | null = null;
  private keepAlive: HTMLAudioElement | null = null;
  private url = '';
  private base = 0;        // film time at `mark`
  private mark = 0;        // audio-clock or wall-clock time when `base` was set
  private playing = false;
  private dead = false;

  constructor(private muted: boolean) {
    // Must run inside the tap. iPhones silence Web Audio when the ringer switch is off; declaring media
    // playback and keeping a silent <audio> element going makes the page behave like a video instead.
    try { const nav = navigator as Navigator & { audioSession?: { type: string } }; if (nav.audioSession) nav.audioSession.type = 'playback'; } catch { /* unsupported */ }
    try {
      this.url = silentWavUrl(); const el = document.createElement('audio');
      el.setAttribute('playsinline', ''); el.loop = true; el.src = this.url; void el.play().catch(() => {}); this.keepAlive = el;
    } catch { /* fine elsewhere */ }
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor(); this.out = this.ctx.createGain(); this.out.gain.value = muted ? 0 : 1; this.out.connect(this.ctx.destination);
      void this.ctx.resume();
    } catch { this.ctx = null; }
  }

  /** Decode the soundtrack. Resolves false if there is no sound to play. */
  async load(): Promise<boolean> {
    const bytes = await preloadTrack();
    if (!bytes || !this.ctx || this.dead) return false;
    try { this.buffer = await this.ctx.decodeAudioData(bytes.slice(0)); } catch { return false; }
    if (this.dead) return false;
    if (this.playing) this.play(this.time()); // the film already started: join in where it is
    return true;
  }

  private get live() { return !!this.src && this.ctx?.state === 'running'; }
  private clock() { return this.live ? this.ctx!.currentTime : performance.now() / 1000; }

  time(): number {
    if (!this.playing) return this.base;
    const lag = this.live ? Math.min(0.3, (this.ctx as AudioContext & { outputLatency?: number }).outputLatency || 0) : 0; // Bluetooth headphones
    return Math.max(this.base, this.base + this.clock() - this.mark - lag);
  }

  play(at: number) {
    this.cut();
    this.base = Math.max(0, at); this.playing = true;
    if (this.ctx && this.buffer) {
      void this.ctx.resume(); void this.keepAlive?.play().catch(() => {});
      if (this.ctx.state === 'running') {
        const t = this.ctx.currentTime + 0.01, node = this.ctx.createBufferSource(), gain = this.ctx.createGain(), loop = LOOP_BARS * BAR;
        node.buffer = this.buffer; node.loop = true; node.loopStart = FILM_SEC; node.loopEnd = Math.min(FILM_SEC + loop, this.buffer.duration);
        gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(1, t + 0.008);
        node.connect(gain); gain.connect(this.out!);
        node.start(t, this.base < FILM_SEC ? this.base : FILM_SEC + ((this.base - FILM_SEC) % loop));
        this.src = { node, gain }; this.mark = t; return;
      }
      // resume() can take a moment (iOS after an interruption): run on the wall clock, then rejoin
      void this.ctx.resume().then(() => { if (this.playing && !this.src && !this.dead) this.play(this.time()); });
    }
    this.mark = performance.now() / 1000;
  }
  pause() { if (!this.playing) return; this.base = this.time(); this.playing = false; this.cut(); }
  private cut() {
    if (!this.src || !this.ctx) return;
    const { node, gain } = this.src, t = this.ctx.currentTime; this.src = null;
    gain.gain.cancelScheduledValues(t); gain.gain.setValueAtTime(gain.gain.value, t); gain.gain.linearRampToValueAtTime(0, t + 0.02);
    try { node.stop(t + 0.03); } catch { /* already stopped */ }
  }
  setMuted(m: boolean) {
    this.muted = m; if (!this.ctx || !this.out) return;
    if (!m) { void this.ctx.resume(); void this.keepAlive?.play().catch(() => {}); }
    const t = this.ctx.currentTime; this.out.gain.cancelScheduledValues(t); this.out.gain.setTargetAtTime(this.muted ? 0 : 1, t, 0.04);
  }
  dispose() {
    this.dead = true; this.playing = false; this.cut();
    if (this.keepAlive) { this.keepAlive.pause(); this.keepAlive.removeAttribute('src'); this.keepAlive.load(); }
    if (this.url) URL.revokeObjectURL(this.url);
    void this.ctx?.close();
  }
}
