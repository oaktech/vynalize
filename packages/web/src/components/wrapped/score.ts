/**
 * "The First Spin" — the original, procedurally generated soundtrack for Wrapped.
 * Swung funk at 112 BPM with a warm vinyl-crackle bed. No samples, no licensing.
 *
 * The piece is a 52-bar timeline and every Wrapped slide owns exactly four bars
 * (one "slot"). The groove starts in the very first bar and never stops: each slot
 * has an energy level (1-6) that adds or removes layers, and slide changes are
 * marked with crashes, risers and snare fills — never silence.
 *
 * Everything takes a BaseAudioContext, so it plays live (AudioContext) or renders
 * offline (OfflineAudioContext) for previews and checks.
 */
export const BPM = 112;
export const STEP_SEC = 60 / BPM / 4; // one 16th note
export const STEPS_PER_BAR = 16;
export const SLOT_BARS = 4; // bars per slide
export const BARS = 52; // 13 slides x 4 bars
export const LOOP_FROM = 48; // the last slide loops its own four bars
/** How long one slide lasts so slides and music stay locked together. */
export const SLOT_MS = Math.round(SLOT_BARS * STEPS_PER_BAR * STEP_SEC * 1000);
/** The first spin starts two bars in, so the title slide lasts ~4s instead of ~8.5s. */
export const INTRO_SKIP_BARS = 2;
const SWING = 0.2; // off-beat 16ths land a fifth of a step late

/**
 * Energy per slide (1-6). 1 pad+shaker · 2 +kick, bass · 3 +clap, wah, open hats ·
 * 4 +ghost snares · 5 +brass hits · 6 full band. Peaks on "Song of the year" and "Biggest day".
 */
export const LEVELS = [2, 2, 3, 3, 5, 4, 4, 5, 3, 4, 6, 5, 5] as const;
export const levelOf = (bar: number) => LEVELS[Math.min(LEVELS.length - 1, Math.floor(bar / SLOT_BARS))];

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

// A7 | F#7 | A7 | G#dim — a funky vamp, one chord per bar
const CHORDS = [[57, 60, 64, 67], [54, 57, 60, 64], [57, 60, 64, 67], [56, 59, 62, 64]];
const ROOTS = [45, 50, 45, 40];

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
  bus.gain.value = 0.9;

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4;
  comp.attack.value = 0.003; comp.release.value = 0.18;

  const lim = ctx.createDynamicsCompressor(); // brick-wall-ish ceiling so drops never clip
  lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20;
  lim.attack.value = 0.001; lim.release.value = 0.08;

  const warm = ctx.createBiquadFilter(); // takes the digital edge off
  warm.type = 'lowpass'; warm.frequency.value = 10500; warm.Q.value = 0.4;

  bus.connect(comp); comp.connect(lim); lim.connect(warm); warm.connect(destination);

  // dotted-eighth echo with a darkening feedback loop
  const echo = ctx.createGain();
  const delay = ctx.createDelay(2); delay.delayTime.value = STEP_SEC * 3;
  const fbLp = ctx.createBiquadFilter(); fbLp.type = 'lowpass'; fbLp.frequency.value = 3000;
  const fb = ctx.createGain(); fb.gain.value = 0.4;
  const wet = ctx.createGain(); wet.gain.value = 0.5;
  echo.connect(delay); delay.connect(fbLp); fbLp.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(bus);

  const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate), ctx.sampleRate);
  const d = noise.getChannelData(0);
  let seed = 1234567; // deterministic so offline renders are repeatable
  for (let i = 0; i < d.length; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; d[i] = (seed / 0x7fffffff) - 1; }

  return { ctx, bus, echo, noise, master: warm };
}

// ── voices ─────────────────────────────────────────────────────────────────

function route(g: Graph, node: AudioNode, o: { pan?: number; send?: number } = {}) {
  let last: AudioNode = node;
  if (o.pan) { const p = g.ctx.createStereoPanner(); p.pan.value = o.pan; node.connect(p); last = p; }
  last.connect(g.bus);
  if (o.send) { const s = g.ctx.createGain(); s.gain.value = o.send; last.connect(s); s.connect(g.echo); }
}

function env(a: GainNode, t: number, peak: number, atk: number, decay: number) {
  a.gain.setValueAtTime(0.0001, t);
  a.gain.linearRampToValueAtTime(peak, t + atk);
  a.gain.exponentialRampToValueAtTime(0.0001, t + atk + decay);
}

interface ToneOpts {
  type?: OscillatorType; vol?: number; atk?: number; rel?: number;
  lp0?: number; lp1?: number; q?: number; detune?: number[]; pan?: number; send?: number;
}

/** A filtered, enveloped, optionally-detuned synth note. */
function tone(g: Graph, t: number, dur: number, freq: number, o: ToneOpts = {}) {
  const { type = 'sawtooth', vol = 0.1, atk = 0.01, rel = 0.1, lp0 = 4000, lp1 = lp0, q = 0.7, detune = [0], pan = 0, send = 0 } = o;
  const f = g.ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = q;
  f.frequency.setValueAtTime(lp0, t);
  if (lp1 !== lp0) f.frequency.exponentialRampToValueAtTime(lp1, t + dur);
  const a = g.ctx.createGain();
  a.gain.setValueAtTime(0.0001, t);
  a.gain.linearRampToValueAtTime(vol, t + atk);
  a.gain.setValueAtTime(vol, t + Math.max(atk, dur - rel));
  a.gain.exponentialRampToValueAtTime(0.0001, t + dur + rel);
  for (const dt of detune) {
    const os = g.ctx.createOscillator(); os.type = type; os.frequency.value = freq; os.detune.value = dt;
    os.connect(f); os.start(t); os.stop(t + dur + rel + 0.05);
  }
  f.connect(a); route(g, a, { pan, send });
}

function kick(g: Graph, t: number, vol = 1) {
  const o = g.ctx.createOscillator(), a = g.ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(150, t);
  o.frequency.exponentialRampToValueAtTime(46, t + 0.11);
  env(a, t, 0.95 * vol, 0.002, 0.34);
  o.connect(a); route(g, a); o.start(t); o.stop(t + 0.44);
}

function noiseHit(g: Graph, t: number, type: BiquadFilterType, freq: number, peak: number, decay: number, q = 0.7, pan = 0) {
  const s = g.ctx.createBufferSource(); s.buffer = g.noise; s.loop = true;
  const f = g.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const a = g.ctx.createGain(); env(a, t, peak, 0.002, decay);
  s.connect(f); f.connect(a); route(g, a, { pan });
  s.start(t, (t * 7.13) % 0.5); s.stop(t + decay + 0.06);
}

function snare(g: Graph, t: number, vol = 1, toneHz = 210, len = 0.17) {
  noiseHit(g, t, 'bandpass', 1900, 0.34 * vol, len, 0.8);
  const o = g.ctx.createOscillator(), a = g.ctx.createGain();
  o.type = 'triangle';
  o.frequency.setValueAtTime(toneHz, t); o.frequency.exponentialRampToValueAtTime(toneHz * 0.7, t + 0.08);
  env(a, t, 0.22 * vol, 0.001, 0.1);
  o.connect(a); route(g, a); o.start(t); o.stop(t + 0.16);
}

function clap(g: Graph, t: number, vol = 1) {
  [0, 0.011, 0.023].forEach((d, i) => noiseHit(g, t + d, 'bandpass', 1300, 0.2 * vol, i === 2 ? 0.2 : 0.03, 1.1));
}

const hat = (g: Graph, t: number, vol = 1, open = false, pan = 0) =>
  noiseHit(g, t, 'highpass', 7200, 0.1 * vol, open ? 0.28 : 0.045, 0.7, pan);

/** Rising noise + saw sweep through a build. */
function riser(g: Graph, t: number, dur: number) {
  const s = g.ctx.createBufferSource(); s.buffer = g.noise; s.loop = true;
  const f = g.ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4;
  f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(10000, t + dur);
  const a = g.ctx.createGain();
  a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(0.28, t + dur);
  s.connect(f); f.connect(a); route(g, a); s.start(t); s.stop(t + dur + 0.05);

  const os = g.ctx.createOscillator(), og = g.ctx.createGain(), of = g.ctx.createBiquadFilter();
  os.type = 'sawtooth';
  os.frequency.setValueAtTime(110, t); os.frequency.exponentialRampToValueAtTime(880, t + dur);
  of.type = 'lowpass'; of.frequency.setValueAtTime(400, t); of.frequency.exponentialRampToValueAtTime(5000, t + dur);
  og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.08, t + dur);
  os.connect(of); of.connect(og); route(g, og); os.start(t); os.stop(t + dur + 0.05);
}

/** The drop slamming in: sub boom, low thud and a long crash. */
function impact(g: Graph, t: number, vol = 1) {
  const os = g.ctx.createOscillator(), a = g.ctx.createGain();
  os.type = 'sine';
  os.frequency.setValueAtTime(90, t); os.frequency.exponentialRampToValueAtTime(30, t + 0.9);
  env(a, t, 0.9 * vol, 0.003, 1.3);
  os.connect(a); route(g, a); os.start(t); os.stop(t + 1.5);
  noiseHit(g, t, 'highpass', 3000, 0.22 * vol, 1.7, 0.5);
  noiseHit(g, t, 'lowpass', 600, 0.3 * vol, 0.5, 0.7);
}

/** Dusty, sparse vinyl surface noise. Returns a stop function. */
export function startCrackle(g: Graph, t: number, level = 0.8): () => void {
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
  s.connect(hp); hp.connect(a); route(g, a); s.start(t);
  return () => { try { s.stop(); } catch { /* already stopped */ } };
}

/** The needle landing: a soft thump and a burst of surface noise. */
export function needleDrop(g: Graph, t: number) {
  const o = g.ctx.createOscillator(), a = g.ctx.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.25);
  env(a, t, 0.7, 0.004, 0.5);
  o.connect(a); route(g, a); o.start(t); o.stop(t + 0.6);
  noiseHit(g, t, 'bandpass', 2600, 0.25, 0.5, 0.6);
}

// ── the score ──────────────────────────────────────────────────────────────

function tom(g: Graph, t: number, f: number, vol = 1) {
  const o = g.ctx.createOscillator(), a = g.ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(f * 1.6, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.12);
  env(a, t, 0.7 * vol, 0.002, 0.28);
  o.connect(a); route(g, a); o.start(t); o.stop(t + 0.4);
}

const crash = (g: Graph, t: number) => noiseHit(g, t, 'highpass', 5500, 0.26, 1.5, 0.6);

// slap-bass line: [step, semitones above root, length in steps, volume]
const BASS_LINE: [number, number, number, number][] = [
  [0, 0, 2.2, 0.26], [2, 12, 0.6, 0.15], [3, 0, 0.5, 0.1], [6, 7, 1, 0.17],
  [8, 0, 1.6, 0.24], [10, 12, 0.6, 0.15], [11, 10, 0.5, 0.12], [14, 7, 1.2, 0.17],
];

/**
 * Schedule one 16th-note step of the timeline. `bar` is the global bar (0..51),
 * `s` the step inside it (0..15), `t` the audio-clock time of the (unswung) step.
 */
export function playStep(g: Graph, bar: number, s: number, t0: number) {
  const step = STEP_SEC;
  const t = t0 + (s % 2 === 1 ? SWING * step : 0);
  const lv = levelOf(bar);
  const prev = bar >= SLOT_BARS ? levelOf(bar - SLOT_BARS) : lv;
  const next = levelOf(Math.min(BARS - 1, bar + SLOT_BARS));
  const firstBar = bar % SLOT_BARS === 0, lastBar = bar % SLOT_BARS === SLOT_BARS - 1;
  const ci = bar % 4, ch = CHORDS[ci], root = ROOTS[ci];
  const pick = (i: number) => ch[((i % ch.length) + ch.length) % ch.length];

  // ── slide changes: a crash (and a thump or a boom) when the energy lifts, a riser into it
  if (firstBar && s === 0 && bar > 0 && lv > prev) {
    crash(g, t0);
    if (lv - prev >= 2) impact(g, t0, 0.8); else kick(g, t0, 1);
  }
  if (lastBar && s === 8 && next > lv) riser(g, t0, 8 * step);
  if (lastBar && s >= 12) snare(g, t, next < lv ? 0.18 : 0.3 + (s - 12) * 0.14, 230, 0.08); // fill, never silence
  if (lastBar && s === 14 && next - lv >= 2) tom(g, t, 200, 0.7);

  const rhodes = (vol: number, len: number) => ch.forEach((m, i) => {
    tone(g, t, len, mtof(m), { type: 'triangle', vol, lp0: 2600, atk: 0.01, rel: 0.5, detune: [-5, 5], pan: (i - 1.5) * 0.25 });
    tone(g, t, 0.35, mtof(m + 12), { type: 'sine', vol: vol * 0.5, atk: 0.002, rel: 0.2 });
  });
  const wah = (m: number, vol: number) =>
    tone(g, t, step * 0.55, mtof(m), { vol, lp0: 500, lp1: 3400, q: 7, atk: 0.003, rel: 0.04, pan: -0.3, detune: [-3, 3] });

  if (s === 0) rhodes(lv >= 3 ? 0.028 : 0.034, 16 * step);
  if (s % 2 === 1) noiseHit(g, t, 'highpass', 9500, 0.06 + lv * 0.004, 0.05, 0.7, 0.35); // tambourine

  if (lv >= 2) {
    hat(g, t, s % 4 === 0 ? 0.7 : s % 2 === 0 ? 0.48 : 0.26, false, s % 2 ? -0.25 : 0.25);
    if (s === 0 || s === 8 || (s === 6 && bar % 2 === 0) || (s === 11 && bar % 2 === 1)) kick(g, t, 1);
    for (const [bs, off, len, v] of BASS_LINE)
      if (bs === s && (lv >= 3 || off === 0 || off === 7))
        tone(g, t, step * len, mtof(root + off), { vol: v, lp0: 1900, lp1: 240, q: 5, atk: 0.003, rel: 0.04 });
  } else if (s % 4 === 0) kick(g, t, 0.6);

  if (lv >= 3 && (s === 4 || s === 12)) clap(g, t, 1.05);
  if (lv >= 4 && (s === 7 || s === 10 || s === 15)) snare(g, t, 0.2, 240, 0.07);
  if (lv >= 3 && s === 14) hat(g, t, 0.9, true);
  if (lv >= 3 && !(lastBar && s >= 12) && (s === 2 || s === 5 || s === 7 || s === 10 || s === 13 || s === 15)) wah(pick(s) + 12, 0.024 + lv * 0.003);
  if (lv >= 5 && (s === 0 || s === 6 || s === 9))
    [0, 12].forEach((o, i) => ch.slice(1).forEach((m) =>
      tone(g, t, step * 1.1, mtof(m + 12 + o), { vol: i ? 0.014 : 0.028, lp0: 3000, lp1: 1100, atk: 0.008, rel: 0.1, detune: [-10, 10], send: 0.3, pan: 0.15 })));
}
