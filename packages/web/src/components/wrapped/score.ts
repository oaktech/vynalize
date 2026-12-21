/**
 * "The First Spin" — an original, procedurally generated soundtrack for Wrapped.
 * Warm vinyl-crackle funk in A minor at 108 BPM. No samples, no licensing.
 *
 * Everything here takes a BaseAudioContext, so the same score plays live
 * (AudioContext) or renders offline (OfflineAudioContext) for tests / previews.
 */
export const BPM = 108;
export const STEP_SEC = 60 / BPM / 4; // one 16th note
export const STEPS_PER_BAR = 16;
const SWING = 0.12; // push off-16ths late by 12% of a step

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

// Am9 | Fmaj9 | Cmaj9(no root) | Em7
const CHORDS = [
  [57, 60, 64, 67, 71],
  [53, 57, 60, 64, 67],
  [55, 59, 62, 64, 67],
  [52, 55, 59, 62, 64],
];
const BASS_ROOTS = [45, 41, 48, 40];
const BASS_STEPS: [number, number, number][] = [ // [step, semitone offset, length in steps]
  [0, 0, 2.5], [3, 12, 0.7], [6, 7, 1.2], [8, 0, 2], [10, 12, 0.7], [13, 5, 0.8], [14, 7, 1.5],
];
const ARP_A = [0, 3, 6, 8, 11, 14];
const ARP_B = [2, 5, 10, 13];

export interface Graph {
  ctx: BaseAudioContext;
  /** instruments connect here */
  bus: GainNode;
  /** send level into the dotted-eighth echo */
  echo: GainNode;
  noise: AudioBuffer;
  /** final node (already connected to the destination you passed) — tap analysers here */
  master: AudioNode;
}

export function createGraph(ctx: BaseAudioContext, destination: AudioNode): Graph {
  const bus = ctx.createGain();
  bus.gain.value = 0.85;

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 3.5;
  comp.attack.value = 0.004; comp.release.value = 0.2;

  const warm = ctx.createBiquadFilter(); // takes the digital edge off
  warm.type = 'lowpass'; warm.frequency.value = 10500; warm.Q.value = 0.4;

  bus.connect(comp); comp.connect(warm); warm.connect(destination);

  // dotted-eighth echo with a darkening feedback loop
  const echo = ctx.createGain(); echo.gain.value = 1;
  const delay = ctx.createDelay(2); delay.delayTime.value = STEP_SEC * 3;
  const fbLp = ctx.createBiquadFilter(); fbLp.type = 'lowpass'; fbLp.frequency.value = 2800;
  const fb = ctx.createGain(); fb.gain.value = 0.38;
  const wet = ctx.createGain(); wet.gain.value = 0.5;
  echo.connect(delay); delay.connect(fbLp); fbLp.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(bus);

  const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate), ctx.sampleRate);
  const d = noise.getChannelData(0);
  let seed = 1234567; // deterministic so offline renders are repeatable
  for (let i = 0; i < d.length; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; d[i] = (seed / 0x7fffffff) - 1; }

  return { ctx, bus, echo, noise, master: warm };
}

// ── voices ─────────────────────────────────────────────────────────────────

function env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

function kick(g: Graph, t: number, vol = 1) {
  const o = g.ctx.createOscillator(), a = g.ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(150, t);
  o.frequency.exponentialRampToValueAtTime(46, t + 0.12);
  env(a, t, 0.95 * vol, 0.002, 0.34);
  o.connect(a); a.connect(g.bus); o.start(t); o.stop(t + 0.4);
}

function noiseHit(g: Graph, t: number, type: BiquadFilterType, freq: number, peak: number, decay: number, q = 0.7) {
  const s = g.ctx.createBufferSource(); s.buffer = g.noise; s.loop = true;
  const f = g.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const a = g.ctx.createGain(); env(a, t, peak, 0.002, decay);
  s.connect(f); f.connect(a); a.connect(g.bus); s.start(t, Math.random() * 0.5); s.stop(t + decay + 0.05);
}

function snare(g: Graph, t: number, vol = 1) {
  noiseHit(g, t, 'bandpass', 1900, 0.34 * vol, 0.17, 0.8);
  const o = g.ctx.createOscillator(), a = g.ctx.createGain();
  o.type = 'triangle'; o.frequency.setValueAtTime(210, t); o.frequency.exponentialRampToValueAtTime(150, t + 0.08);
  env(a, t, 0.22 * vol, 0.001, 0.1);
  o.connect(a); a.connect(g.bus); o.start(t); o.stop(t + 0.15);
}

const hat = (g: Graph, t: number, vol = 1, open = false) =>
  noiseHit(g, t, 'highpass', 7200, 0.1 * vol, open ? 0.28 : 0.045);

export function crash(g: Graph, t: number) {
  noiseHit(g, t, 'highpass', 3200, 0.2, 1.6, 0.5);
}

function bass(g: Graph, t: number, midi: number, lenSteps: number) {
  const dur = lenSteps * STEP_SEC;
  const o = g.ctx.createOscillator(), sub = g.ctx.createOscillator();
  const f = g.ctx.createBiquadFilter(), a = g.ctx.createGain();
  o.type = 'sawtooth'; o.frequency.value = mtof(midi);
  sub.type = 'sine'; sub.frequency.value = mtof(midi);
  f.type = 'lowpass'; f.Q.value = 5;
  f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(220, t + dur * 0.8);
  a.gain.setValueAtTime(0.0001, t);
  a.gain.linearRampToValueAtTime(0.3, t + 0.01);
  a.gain.setValueAtTime(0.3, t + dur * 0.6);
  a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(f); sub.connect(f); f.connect(a); a.connect(g.bus);
  o.start(t); sub.start(t); o.stop(t + dur + 0.05); sub.stop(t + dur + 0.05);
}

/** Electric-piano-ish chord: soft sine body + brief tine, slow tremolo-free decay. */
function chord(g: Graph, t: number, notes: number[], durSteps: number, vol: number) {
  const dur = durSteps * STEP_SEC;
  const lp = g.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1900; lp.Q.value = 0.5;
  const a = g.ctx.createGain();
  a.gain.setValueAtTime(0.0001, t);
  a.gain.linearRampToValueAtTime(vol, t + 0.02);
  a.gain.exponentialRampToValueAtTime(vol * 0.45, t + dur * 0.6);
  a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  lp.connect(a); a.connect(g.bus);
  notes.forEach((m, i) => {
    const o = g.ctx.createOscillator(), o2 = g.ctx.createOscillator(), n = g.ctx.createGain();
    o.type = 'triangle'; o.frequency.value = mtof(m); o.detune.value = (i % 2 ? 4 : -4);
    o2.type = 'sine'; o2.frequency.value = mtof(m) * 2;
    n.gain.setValueAtTime(0.5, t); n.gain.exponentialRampToValueAtTime(0.02, t + 0.35); // the tine
    o.connect(lp); o2.connect(n); n.connect(lp);
    o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  });
}

function pluck(g: Graph, t: number, midi: number, vol = 1) {
  const o = g.ctx.createOscillator(), a = g.ctx.createGain(), s = g.ctx.createGain();
  o.type = 'triangle'; o.frequency.value = mtof(midi);
  env(a, t, 0.13 * vol, 0.004, 0.32);
  s.gain.value = 0.55; // echo send
  o.connect(a); a.connect(g.bus); a.connect(s); s.connect(g.echo);
  o.start(t); o.stop(t + 0.4);
}

/** Dusty, sparse vinyl surface noise. Returns a stop function. */
export function startCrackle(g: Graph, t: number, level = 1): () => void {
  const sr = g.ctx.sampleRate;
  const buf = g.ctx.createBuffer(1, sr * 3, sr);
  const d = buf.getChannelData(0);
  let seed = 987654321;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 0xffffffff; };
  for (let i = 0; i < d.length; i++) {
    d[i] = (rnd() - 0.5) * 0.012; // hiss
    if (rnd() < 0.00012) { // pop
      const amp = 0.25 + rnd() * 0.6, len = 8 + Math.floor(rnd() * 30);
      for (let k = 0; k < len && i + k < d.length; k++) d[i + k] += (rnd() - 0.5) * amp * (1 - k / len);
    }
  }
  const s = g.ctx.createBufferSource(); s.buffer = buf; s.loop = true;
  const hp = g.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 700;
  const a = g.ctx.createGain(); a.gain.value = 0.55 * level;
  s.connect(hp); hp.connect(a); a.connect(g.bus); s.start(t);
  return () => { try { s.stop(); } catch { /* already stopped */ } };
}

/** The needle landing: a soft thump and a burst of surface noise. */
export function needleDrop(g: Graph, t: number) {
  const o = g.ctx.createOscillator(), a = g.ctx.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.25);
  env(a, t, 0.7, 0.004, 0.5);
  o.connect(a); a.connect(g.bus); o.start(t); o.stop(t + 0.6);
  noiseHit(g, t, 'bandpass', 2600, 0.25, 0.5, 0.6);
}

// ── the score ──────────────────────────────────────────────────────────────

/**
 * Schedule one 16th-note step. `intensity` layers the arrangement:
 * 0 pads · 1 +hats/kick · 2 +bass/snare/stabs · 3 +sparkle arp · 4 +16th hats, extra kick
 */
export function playStep(g: Graph, step: number, time: number, intensity: number) {
  const s = step % STEPS_PER_BAR;
  const bar = Math.floor(step / STEPS_PER_BAR);
  const ci = bar % 4;
  const t = time + (s % 2 === 1 ? SWING * STEP_SEC : 0);
  const notes = CHORDS[ci];

  if (s === 0) chord(g, t, notes, 16, intensity >= 2 ? 0.05 : 0.07);
  if (intensity >= 2 && (s === 6 || s === 11)) chord(g, t, notes.slice(1, 4), 1.4, 0.04);

  if (intensity >= 1) {
    if (s === 0) kick(g, t, intensity >= 2 ? 1 : 0.8);
    if (s === 8 && intensity === 1) kick(g, t, 0.6);
    if (intensity >= 2 && (s === 7 || s === 10)) kick(g, t, 0.85);
    if (intensity >= 4 && s === 3) kick(g, t, 0.5);
    if (s % 2 === 0) hat(g, t, s % 4 === 0 ? 1 : 0.65);
    if (intensity >= 4 && s % 2 === 1) hat(g, t, 0.35);
    if (intensity >= 2 && s === 14) hat(g, t, 0.9, true);
  }
  if (intensity >= 2) {
    if (s === 4 || s === 12) snare(g, t);
    if (intensity >= 3 && s === 15) snare(g, t, 0.3);
    for (const [bs, off, len] of BASS_STEPS) if (bs === s) bass(g, t, BASS_ROOTS[ci] + off, len);
  } else if (intensity >= 1 && s === 0) {
    bass(g, t, BASS_ROOTS[ci], 6);
  }
  if (intensity >= 3) {
    const idx = ARP_A.indexOf(s);
    if (idx >= 0) pluck(g, t, notes[(idx + bar) % notes.length] + 24, 1);
    if (intensity >= 4 && ARP_B.includes(s)) pluck(g, t, notes[(s + bar) % notes.length] + 12, 0.6);
  }
}
