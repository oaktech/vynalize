import { audioRef } from '../../utils/perfConfig';
import type { AudioFeatures } from '../../types';

/**
 * Wrapped has no microphone. This writes a plausible, groovy "track" into the
 * shared audioRef every frame (kick on the beat, snare on the backbeat, hats on
 * eighths, a slow melodic sweep) so the real visualizers can run as backdrops.
 */
const BINS = 1024;
const TIME_BINS = 2048;

let users = 0;
let raf = 0;
let startedAt = 0;

export function startSyntheticAudio(bpm = 108): () => void {
  users++;
  if (users === 1) run(bpm);
  return () => {
    users--;
    if (users === 0) { cancelAnimationFrame(raf); audioRef.features = null; audioRef.isBeat = false; audioRef.bpm = 0; }
  };
}

function run(bpm: number) {
  const freq = new Uint8Array(BINS);
  const time = new Uint8Array(TIME_BINS);
  const level = new Float32Array(BINS);
  startedAt = performance.now();
  let lastBeatIdx = -1;
  let beatUntil = 0;

  const frame = (now: number) => {
    const t = (now - startedAt) / 1000;
    const beats = t * (bpm / 60);
    const idx = Math.floor(beats);
    const phase = beats - idx;
    if (idx !== lastBeatIdx) { lastBeatIdx = idx; beatUntil = now + 90; }

    const kick = Math.exp(-phase * 7);
    const backbeat = idx % 2 === 1 ? Math.exp(-phase * 9) : 0;
    const hat = Math.exp(-((beats * 2) % 1) * 14);
    const sweep = 0.5 + 0.5 * Math.sin(t * 0.7);
    // gentle 8-bar swell so it breathes
    const swell = 0.75 + 0.25 * Math.sin(t * (bpm / 60) * Math.PI / 16);

    for (let i = 0; i < BINS; i++) {
      const n = i / BINS;
      let target = 0.5 * Math.exp(-n * 4.5);
      target += 0.75 * kick * Math.exp(-n * 16);
      target += 0.5 * backbeat * Math.exp(-Math.pow((n - 0.22) / 0.14, 2));
      target += 0.32 * hat * smoothstep(0.35, 0.6, n);
      target += 0.3 * sweep * Math.exp(-Math.pow((n - (0.08 + 0.18 * sweep)) / 0.05, 2));
      target += (Math.sin(t * 2.1 + i * 0.37) * 0.5 + 0.5) * 0.06;
      target *= swell;
      level[i] = Math.max(target, level[i] * 0.86);
      freq[i] = Math.min(255, Math.round(level[i] * 255));
    }

    const bassEnd = Math.floor(BINS * 0.1), midEnd = Math.floor(BINS * 0.4);
    let bs = 0, ms = 0, hs = 0, total = 0;
    for (let i = 0; i < BINS; i++) {
      const v = freq[i]; total += v;
      if (i < bassEnd) bs += v; else if (i < midEnd) ms += v; else hs += v;
    }
    const bass = bs / (bassEnd * 255), mid = ms / ((midEnd - bassEnd) * 255), high = hs / ((BINS - midEnd) * 255);
    const energy = total / (BINS * 255);
    const rms = 0.06 + 0.22 * (0.6 * kick + 0.4 * energy) * swell;

    let zc = 0;
    for (let i = 0; i < TIME_BINS; i++) {
      const w = Math.sin(i * 0.05 + t * 40) * 0.6 + Math.sin(i * 0.13 + t * 17) * 0.4;
      time[i] = Math.max(0, Math.min(255, 128 + Math.round(w * rms * 3 * 127)));
      if (i && (time[i] >= 128) !== (time[i - 1] >= 128)) zc++;
    }

    const features: AudioFeatures = {
      rms, energy, spectralCentroid: 120 + 200 * sweep, spectralFlux: Math.min(1, kick * 0.8 + hat * 0.2),
      zcr: zc / TIME_BINS, loudness: { specific: new Float32Array(0), total: rms }, mfcc: [],
      frequencyData: freq, timeData: time, bass, mid, high,
    };
    audioRef.features = features;
    audioRef.bpm = bpm;
    audioRef.isBeat = now < beatUntil;
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
