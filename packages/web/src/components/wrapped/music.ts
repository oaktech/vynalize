import { audioRef } from '../../utils/perfConfig';
import type { AudioFeatures } from '../../types';
import { BPM, STEP_SEC, STEPS_PER_BAR, createGraph, crash, needleDrop, playStep, startCrackle, type Graph } from './score';

const LOOKAHEAD = 0.18; // seconds scheduled ahead
const TICK_MS = 40;
const BINS = 1024;

export interface Section { energy: number; crash?: boolean }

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
  private step = 0;
  private next = 0;
  private energy = 0;
  private pending: Section | null = null;
  private beats: number[] = [];
  private stopCrackle: (() => void) | null = null;
  private freq = new Uint8Array(BINS);
  private time = new Uint8Array(BINS * 2);

  constructor() {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) throw new Error('Web Audio unavailable');
    this.ctx = new Ctor();
    this.mute = this.ctx.createGain();
    this.mute.connect(this.ctx.destination);
    this.g = createGraph(this.ctx, this.mute);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = BINS * 2;
    this.analyser.smoothingTimeConstant = 0.72;
    this.g.master.connect(this.analyser); // tapped before the mute, so visuals still move
  }

  /** Must be called from a user gesture. */
  async start(muted: boolean, first: Section) {
    await this.ctx.resume();
    this.setMuted(muted, true);
    const t0 = this.ctx.currentTime + 0.08;
    this.stopCrackle = startCrackle(this.g, t0);
    needleDrop(this.g, t0);
    this.energy = first.energy;
    this.next = t0 + 0.5; // a beat of surface noise before the groove
    this.step = 0;
    this.timer = window.setInterval(() => this.schedule(), TICK_MS);
    this.schedule();
    this.raf = requestAnimationFrame(this.analyse);
  }

  setSection(s: Section) { this.pending = s; }

  setMuted(m: boolean, immediate = false) {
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
    audioRef.features = null; audioRef.isBeat = false; audioRef.bpm = 0;
    void this.ctx.close();
  }

  private schedule() {
    while (this.next < this.ctx.currentTime + LOOKAHEAD) {
      if (this.step % 4 === 0 && this.pending) { // section changes land on the beat
        this.energy = this.pending.energy;
        if (this.pending.crash) crash(this.g, this.next);
        this.pending = null;
      }
      playStep(this.g, this.step, this.next, this.energy);
      if (this.step % 4 === 0) this.beats.push(this.next);
      this.step++;
      this.next += STEP_SEC;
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

export { STEPS_PER_BAR };
