import { audioRef } from '../../utils/perfConfig';
import type { AudioFeatures } from '../../types';
import { BARS, BPM, INTRO_SKIP_BARS, LOOP_FROM, SLOT_BARS, STEP_SEC, STEPS_PER_BAR, createGraph, needleDrop, playStep, startCrackle, type Graph } from './score';

const LOOKAHEAD = 0.45; // seconds scheduled ahead — a busy frame can't make notes late
const TICK_MS = 25;
const BINS = 1024;

/** One second of silence as a WAV blob URL. */
function silentWavUrl(): string {
  const rate = 8000, n = rate;
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const w = (o: number, str: string) => [...str].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  w(36, 'data'); v.setUint32(40, n, true);
  new Uint8Array(buf, 44).fill(128); // 8-bit PCM silence
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

/**
 * Live player for the Wrapped score. Also publishes the real, analysed signal
 * into `audioRef` so the visualizers dance to exactly what you hear — even when muted.
 */
export class Music {
  private ctx: AudioContext;
  private g: Graph;
  private mute: GainNode;
  private analyser: AnalyserNode;
  private timer = 0;
  private raf = 0;
  private bar = 0;
  private s = 0;
  private next = 0;
  private pendingSlot: number | null = null;
  private beats: number[] = [];
  private barStarts: { t: number; bar: number }[] = [];
  private stopCrackle: (() => void) | null = null;
  private freq = new Uint8Array(BINS);
  private time = new Uint8Array(BINS * 2);
  private keepAlive: HTMLAudioElement | null = null;
  private keepAliveUrl = '';

  constructor() {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) throw new Error('Web Audio unavailable');
    // iPhones silence Web Audio when the ringer switch is off (it counts as "ambient" sound).
    // Declaring this page as media playback — and keeping a silent <audio> element playing —
    // makes the browser treat it like a video, which ignores the switch.
    try {
      const nav = navigator as Navigator & { audioSession?: { type: string } };
      if (nav.audioSession) nav.audioSession.type = 'playback';
    } catch { /* unsupported */ }
    try {
      this.keepAliveUrl = silentWavUrl();
      const el = document.createElement('audio');
      el.setAttribute('playsinline', '');
      el.loop = true;
      el.src = this.keepAliveUrl;
      void el.play().catch(() => { /* still fine: Web Audio plays on non-iOS */ });
      this.keepAlive = el;
    } catch { /* ignore */ }
    this.ctx = new Ctor();
    this.mute = this.ctx.createGain();
    this.mute.connect(this.ctx.destination);
    this.g = createGraph(this.ctx, this.mute);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = BINS * 2;
    this.analyser.smoothingTimeConstant = 0.72;
    this.g.master.connect(this.analyser); // tapped before the mute, so visuals still move
  }

  /**
   * Must be called from a user gesture. Resolves with how many ms until bar 0
   * begins, so the story can start its slide timer on the downbeat.
   */
  async start(muted: boolean): Promise<number> {
    await this.ctx.resume();
    this.setMuted(muted, true);
    const t0 = this.ctx.currentTime + 0.08;
    this.stopCrackle = startCrackle(this.g, t0);
    needleDrop(this.g, t0);
    this.next = t0 + 0.4; // a beat of surface noise, then the groove
    this.bar = INTRO_SKIP_BARS; this.s = 0;
    this.timer = window.setInterval(() => this.schedule(), TICK_MS);
    this.schedule();
    this.raf = requestAnimationFrame(this.analyse);
    return Math.max(0, (this.next - this.ctx.currentTime) * 1000);
  }

  /** The story moved to this slide: jump the music to its four bars on the next beat (no-op if already there). */
  setSlide(slide: number) { this.pendingSlot = slide; }

  /** The bar currently audible (for tests and debugging). */
  playingBar(): number {
    const now = this.ctx.currentTime;
    let bar = 0;
    for (const b of this.barStarts) if (b.t <= now) bar = b.bar;
    return bar;
  }

  setMuted(m: boolean, immediate = false) {
    if (!m) { // coming from a tap: make sure the audio session and context are awake
      void this.keepAlive?.play().catch(() => {});
      void this.ctx.resume();
    }
    const t = this.ctx.currentTime;
    this.mute.gain.cancelScheduledValues(t);
    if (immediate) this.mute.gain.setValueAtTime(m ? 0 : 1, t);
    else this.mute.gain.linearRampToValueAtTime(m ? 0 : 1, t + 0.25);
  }

  pause() { void this.ctx.suspend(); }
  resume() { void this.ctx.resume(); }

  stop() {
    window.clearInterval(this.timer);
    cancelAnimationFrame(this.raf);
    this.stopCrackle?.();
    if (this.keepAlive) { this.keepAlive.pause(); this.keepAlive.removeAttribute('src'); this.keepAlive.load(); }
    if (this.keepAliveUrl) URL.revokeObjectURL(this.keepAliveUrl);
    audioRef.features = null; audioRef.isBeat = false; audioRef.bpm = 0;
    void this.ctx.close();
  }

  private schedule() {
    while (this.next < this.ctx.currentTime + LOOKAHEAD) {
      if (this.s % 4 === 0 && this.pendingSlot !== null) { // jumps land on a beat
        const slot = Math.min(this.pendingSlot, BARS / SLOT_BARS - 1);
        this.pendingSlot = null;
        if (Math.floor(this.bar / SLOT_BARS) !== slot) { this.bar = slot * SLOT_BARS; this.s = 0; }
      }
      if (this.s === 0) {
        this.barStarts.push({ t: this.next, bar: this.bar });
        if (this.barStarts.length > 12) this.barStarts.shift();
      }
      playStep(this.g, this.bar, this.s, this.next);
      if (this.s % 4 === 0) this.beats.push(this.next);
      this.next += STEP_SEC;
      if (++this.s === STEPS_PER_BAR) {
        this.s = 0;
        this.bar = this.bar + 1 >= BARS ? LOOP_FROM : this.bar + 1; // the last slide loops its four bars
      }
    }
  }

  private analyse = () => {
    const a = this.analyser;
    a.getByteFrequencyData(this.freq);
    a.getByteTimeDomainData(this.time);
    // the analyser's range rolls off steeply with pitch; tilt it so highs read as alive
    for (let i = 0; i < BINS; i++) this.freq[i] = Math.min(255, this.freq[i] * (1 + (i / BINS) * 1.6));

    const bassEnd = Math.floor(BINS * 0.1), midEnd = Math.floor(BINS * 0.4);
    let bs = 0, ms = 0, hs = 0, tot = 0;
    for (let i = 0; i < BINS; i++) {
      const v = this.freq[i]; tot += v;
      if (i < bassEnd) bs += v; else if (i < midEnd) ms += v; else hs += v;
    }
    let sq = 0;
    for (let i = 0; i < this.time.length; i++) { const v = (this.time[i] - 128) / 128; sq += v * v; }
    const now = this.ctx.currentTime;
    while (this.beats.length && this.beats[0] < now - 0.2) this.beats.shift();
    const features: AudioFeatures = {
      rms: Math.sqrt(sq / this.time.length) * 2.2,
      energy: tot / (BINS * 255),
      spectralCentroid: 150, spectralFlux: 0, zcr: 0,
      loudness: { specific: new Float32Array(0), total: 0 }, mfcc: [],
      frequencyData: this.freq, timeData: this.time,
      bass: bs / (bassEnd * 255), mid: ms / ((midEnd - bassEnd) * 255), high: hs / ((BINS - midEnd) * 255),
    };
    audioRef.features = features;
    audioRef.bpm = BPM;
    audioRef.isBeat = this.beats.some((b) => now >= b && now < b + 0.09);
    this.raf = requestAnimationFrame(this.analyse);
  };
}

export function createMusic(): Music | null {
  try { return new Music(); } catch { return null; }
}

