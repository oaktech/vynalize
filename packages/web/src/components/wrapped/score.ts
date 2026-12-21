/**
 * "The First Spin" — the original, procedurally generated soundtrack for Wrapped.
 * Disco-funk at 118 BPM with a warm vinyl-crackle bed. No samples, no licensing.
 *
 * The piece is a 52-bar timeline and every Wrapped slide owns exactly four bars
 * (one "slot"), so the arrangement lands on the story by design:
 *
 *   slides 0-2   intro, layering up
 *   slide  3     build 1 (snare roll, riser) → a silent beat
 *   slides 4-7   DROP 1  (the first drop is on "Song of the year")
 *   slide  8     breakdown
 *   slide  9     build 2 → a silent beat
 *   slides 10-12 DROP 2  (the big one is on "Biggest day"; the last slide loops)
 *
 * Everything takes a BaseAudioContext, so it plays live (AudioContext) or renders
 * offline (OfflineAudioContext) for previews and checks.
 */
export const BPM = 118;
export const STEP_SEC = 60 / BPM / 4; // one 16th note
export const STEPS_PER_BAR = 16;
export const SLOT_BARS = 4; // bars per slide
export const BARS = 52; // 13 slides x 4 bars
export const LOOP_FROM = 48; // the last slide loops its own four bars
/** How long one slide lasts so slides and music stay locked together. */
export const SLOT_MS = Math.round(SLOT_BARS * STEPS_PER_BAR * STEP_SEC * 1000);

/** Bars where a drop slams in (impact + silent beat before). Tests tie these to slides. */
export const DROP_BARS = [16, 40] as const;

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

// Am7 | Dm7 | G7 | Cmaj7  (a vi–ii–V–I turnaround)
const CHORDS = [[57, 60, 64, 67], [57, 60, 62, 65], [55, 59, 62, 65], [55, 59, 60, 64]];
const ROOTS = [45, 50, 43, 48];

// the two-bar hook, played at the end of each four-bar phrase
const HOOK_A: Record<number, number> = { 0: 81, 3: 76, 6: 79, 8: 76, 10: 74, 12: 76 };
const HOOK_B: Record<number, number> = { 0: 81, 3: 84, 6: 81, 8: 79, 10: 76, 12: 79, 14: 81 };
const HOOK_BARS: Record<number, Record<number, number>> = {
  18: HOOK_A, 19: HOOK_B, 26: HOOK_A, 27: HOOK_B, 30: HOOK_A, 31: HOOK_B, // drop 1
  42: HOOK_A, 43: HOOK_B, 46: HOOK_A, 47: HOOK_B, 50: HOOK_A, 51: HOOK_B, // drop 2
};

export type Section = 'intro' | 'build' | 'drop' | 'break';
export function sectionOf(bar: number): Section {
  if (bar < 12) return 'intro';
  if (bar < 16) return 'build';
  if (bar < 32) return 'drop';
  if (bar < 36) return 'break';
  if (bar < 40) return 'build';
  return 'drop';
}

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

/** Accelerating snare roll across the last two bars of a build. */
function snareRoll(g: Graph, t: number, bar: number, s: number, rollFrom: number) {
  if (bar === rollFrom && s % 4 === 0) snare(g, t, 0.45);
  if (bar === rollFrom + 1) {
    if (s < 8 && s % 2 === 0) snare(g, t, 0.63);
    else if (s >= 8 && s < 12) snare(g, t, 0.68 + (s - 8) * 0.07);
  }
}

/** Pull the whole mix down for the final beat of a build, then slam it back at the drop. */
function suckBack(g: Graph, t: number) {
  const dropAt = t + 4 * STEP_SEC;
  const p = g.bus.gain;
  p.setValueAtTime(0.9, t - 0.01);
  p.linearRampToValueAtTime(0.05, t + 0.02);
  p.setValueAtTime(0.05, dropAt - 0.004);
  p.setValueAtTime(0.9, dropAt - 0.002);
}

/**
 * Schedule one 16th-note step of the timeline. `bar` is the global bar (0..51),
 * `s` the step inside it (0..15), `t` the audio-clock time to play it.
 */
export function playStep(g: Graph, bar: number, s: number, t: number) {
  const step = STEP_SEC;
  const sect = sectionOf(bar);
  const ci = bar % 4, ch = CHORDS[ci], root = ROOTS[ci];
  const drop2 = bar >= 40;

  const pad = (vol: number, lp0: number, lp1: number, len: number) =>
    ch.forEach((m, i) => tone(g, t, len, mtof(m), { vol, lp0, lp1, detune: [-7, 7], pan: i % 2 ? 0.3 : -0.3, atk: 0.2, rel: 0.4 }));
  const bass = (off: number, lenSteps: number, vol: number, lp0 = 1100) =>
    tone(g, t, step * lenSteps, mtof(root + off), { vol, lp0, lp1: 260, q: 4, atk: 0.005, rel: 0.05 });

  // ── intro: 12 bars, three layers of rising energy
  if (sect === 'intro') {
    if (s === 0) pad(0.026 + bar * 0.002, 500, 900 + bar * 90, 16 * step);
    if (bar >= 4 && s % 4 === 2) hat(g, t, 0.35 + (bar - 4) * 0.05, true);
    if (bar >= 6 && (s === 0 || s === 8)) kick(g, t, 0.5 + (bar - 6) * 0.08);
    if (bar >= 8 && s % 2 === 1) hat(g, t, 0.18, false, -0.2);
    if (bar >= 8 && s === 0) bass(0, 6, 0.1, 700);
    if (bar >= 10 && (s === 3 || s === 10)) ch.forEach((m, i) => tone(g, t, step * 0.9, mtof(m + 12), { type: 'square', vol: 0.012, lp0: 2600, lp1: 1300, atk: 0.003, rel: 0.1, pan: i % 2 ? 0.4 : -0.4, send: 0.3 }));
    return;
  }

  // ── breakdown: the drums drop out, pads and stabs breathe
  if (sect === 'break') {
    if (s === 0) {
      pad(0.03, 1400, 2200, 16 * step);
      ch.forEach((m) => tone(g, t, 16 * step, mtof(m + 12), { vol: 0.012, lp0: 1800, detune: [-9, 9], atk: 0.3, rel: 0.4, pan: 0.4 }));
      bass(0, 8, 0.12, 700);
    }
    if (s % 4 === 2) hat(g, t, 0.5, true, 0.25);
    if (s % 2 === 1) hat(g, t, 0.16, false, -0.2);
    if (s === 3 || s === 10) ch.forEach((m) => tone(g, t, step * 0.9, mtof(m + 12), { type: 'square', vol: 0.016, lp0: 2600, lp1: 1300, atk: 0.003, rel: 0.1, send: 0.45, pan: s === 3 ? -0.3 : 0.3 }));
    if (bar === 35 && s >= 8) { // kicks creeping back in
      if (s % 4 === 0) kick(g, t, 0.55 + (s - 8) * 0.06);
      if (s >= 12) snare(g, t, 0.35, 230, 0.07);
    }
    return;
  }

  // ── builds: two quiet bars of groove, then a two-bar roll and a silent beat
  if (sect === 'build') {
    const rollFrom = bar >= 36 ? 38 : 14;
    const pre = bar < rollFrom;
    const gap = bar === rollFrom + 1 && s >= 12;
    if (s === 0) pad(0.03, pre ? 700 : 1800, pre ? 1800 : 5600, 16 * step);
    // the riser climbs so it peaks right as the silent beat begins
    if (s === 0 && bar === 12) riser(g, t, 60 * step); // long climb through build 1
    if (s === 0 && bar === 38) riser(g, t, 28 * step); // shorter one into the final drop
    if (gap) { if (s === 12) suckBack(g, t); return; }
    if (pre) {
      if (s % 8 === 0) kick(g, t, 0.75 + (bar - (rollFrom - 2)) * 0.1);
      if (s % 2 === 0) hat(g, t, 0.4 + (bar - (rollFrom - 2)) * 0.12 + s * 0.008);
      if (s % 4 === 2) hat(g, t, 0.5, true);
    } else {
      if (bar === rollFrom + 1 && s % 4 === 0) kick(g, t, 0.9);
      if (bar === rollFrom && s % 8 === 0) kick(g, t, 0.8);
      if (s % 2 === 0) hat(g, t, 0.5 + (bar - rollFrom) * 0.2 + s * 0.008);
      snareRoll(g, t, bar, s, rollFrom);
    }
    return;
  }

  // ── DROP
  if (s === 0 && (bar === DROP_BARS[0] || bar === DROP_BARS[1])) impact(g, t, bar === DROP_BARS[1] ? 1.1 : 1);
  const phraseEnd = bar % 4 === 3;
  if (s % 4 === 0) kick(g, t, 1);
  if (s === 4 || s === 12) clap(g, t, 1);
  if (phraseEnd && s > 12) snare(g, t, 0.3 + (s - 12) * 0.14, 230, 0.08); // fill into the next phrase
  if (s % 4 === 2) hat(g, t, 0.9, true, 0.25);
  if (s % 2 === 1) hat(g, t, 0.28, false, -0.2);

  // octave-jumping disco bass
  const o8 = s % 4 === 0 ? 0 : s % 4 === 2 ? 12 : null;
  if (o8 !== null) bass(o8, 1.6, 0.2);
  if (s === 7 || s === 15) bass(7, 0.8, 0.12, 900);
  if (drop2 && phraseEnd && s === 13) bass(10, 0.7, 0.14, 900); // walk-up

  // bright stabs + string bed
  if (s === 3 || s === 6 || s === 10 || s === 14)
    ch.forEach((m, i) => tone(g, t, step * 0.9, mtof(m + 12), { type: 'square', vol: drop2 ? 0.032 : 0.028, lp0: 3400, lp1: 1400, atk: 0.003, rel: 0.05, pan: i % 2 ? 0.4 : -0.4, send: 0.25 }));
  if (s === 0)
    ch.forEach((m, i) => tone(g, t, 16 * step, mtof(m + 12), { vol: drop2 ? 0.02 : 0.016, lp0: 2600, detune: [-9, 9], atk: 0.15, rel: 0.3, pan: i % 2 ? 0.5 : -0.5 }));

  // the hook, doubled an octave up in the final drop
  const note = HOOK_BARS[bar]?.[s];
  if (note !== undefined) {
    tone(g, t, step * 1.5, mtof(note), { vol: 0.07, lp0: 4800, lp1: 1800, atk: 0.004, rel: 0.12, send: 0.5, detune: [-5, 5] });
    if (drop2) tone(g, t, step * 1.5, mtof(note + 12), { type: 'square', vol: 0.02, lp0: 5200, lp1: 2200, atk: 0.004, rel: 0.1, send: 0.5, pan: 0.3 });
  }
}
