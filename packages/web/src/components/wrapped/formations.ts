/** Where every dot goes in every scene. Counts are exact: 516 spins for an artist means 516 dots in the lane. */
import type { WrappedData } from './types';
import { BAR, BEAT, CREAM, INK, PAPER, SONG_PAPER, pulse, start } from './timeline';
import { mul, rotX, rotY, rotZ, type Formation } from './dots';
import { CENTERS, LAND_CODES, LAND_IDS, LAND_N } from './land';
import { clockFacts, loudestMonth, worldStops } from './facts';

/** One dot per spin up to here; past it the film stays smooth and each dot stands for a few. */
export const MAX_DOTS = 40000;

export interface Layout {
  w: number; h: number; wide: boolean;
  cx: number; cy: number; R: number;                      // the picture: centre (px from screen centre) and radius
  type: { left: number; top: number; width: number };     // the type column, px from the top-left
  fs: number;                                             // headline size
}
export function layoutFor(w: number, h: number): Layout {
  const wide = w / h > 1.05;
  if (wide) {
    const fs = Math.min(w * 0.064, h * 0.118), left = Math.max(28, w * 0.06);
    return { w, h, wide, cx: w * 0.225, cy: h * 0.015, R: Math.min(w * 0.235, h * 0.4), type: { left, top: h * 0.5, width: w * 0.355 }, fs };
  }
  const fs = Math.min(w * 0.132, h * 0.072);
  return { w, h, wide, cx: 0, cy: h * 0.155, R: Math.min(w * 0.42, h * 0.265), type: { left: Math.max(22, w * 0.062), top: h * 0.105, width: w * 0.876 }, fs };
}

const hex = (c: string): [number, number, number] => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
function rand(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

class Build {
  pos: Float32Array; color: Uint8Array; delay: Float32Array; i = 0;
  constructor(public n: number) { this.pos = new Float32Array(n * 4); this.color = new Uint8Array(n * 4); this.delay = new Float32Array(n); }
  add(x: number, y: number, z: number, r: number, c: [number, number, number], a = 1, delay = 0) {
    if (this.i >= this.n) return;
    const k = this.i * 4;
    this.pos[k] = x; this.pos[k + 1] = y; this.pos[k + 2] = z; this.pos[k + 3] = r;
    this.color[k] = c[0]; this.color[k + 1] = c[1]; this.color[k + 2] = c[2]; this.color[k + 3] = Math.round(a * 255);
    this.delay[this.i++] = delay;
  }
  get left() { return this.n - this.i; }
  /**
   * Give neighbouring dots neighbouring indices in every formation (Hilbert order), so a scene change
   * reads as one body flowing into another instead of static.
   */
  done(extra: Partial<Formation> = {}, order: number[] | null = this.order()): Formation {
    while (this.i < this.n) this.add(0, 0, 0, 0, [0, 0, 0], 0);
    if (!order) return { pos: this.pos, color: this.color, delay: this.delay, ...extra };
    const pos = new Float32Array(this.n * 4), color = new Uint8Array(this.n * 4), delay = new Float32Array(this.n);
    order.forEach((o, i) => { pos.set(this.pos.subarray(o * 4, o * 4 + 4), i * 4); color.set(this.color.subarray(o * 4, o * 4 + 4), i * 4); delay[i] = this.delay[o]; });
    return { pos, color, delay, ...extra };
  }
  /** Formations that are variations of one another share an order, so only the dots that should move do. */
  order(): number[] {
    let m = 1; for (let i = 0; i < this.n; i++) m = Math.max(m, Math.abs(this.pos[i * 4]), Math.abs(this.pos[i * 4 + 1]));
    const key = new Float64Array(this.n);
    for (let i = 0; i < this.n; i++) key[i] = hilbert(((this.pos[i * 4] / m + 1) / 2) * 1023, ((this.pos[i * 4 + 1] / m + 1) / 2) * 1023);
    return Array.from({ length: this.n }, (_, i) => i).sort((a, b) => key[a] - key[b]);
  }
}
function hilbert(fx: number, fy: number): number {
  let x = fx | 0, y = fy | 0, d = 0;
  for (let s = 512; s > 0; s >>= 1) {
    const rx = (x & s) > 0 ? 1 : 0, ry = (y & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    if (ry === 0) { if (rx === 1) { x = 1023 - x; y = 1023 - y; } const t = x; x = y; y = t; }
  }
  return d;
}

const cream = hex(CREAM), ink = hex(INK), marigold = hex(PAPER.marigold), tomato = hex(PAPER.tomato), rose = hex(PAPER.rose), teal = hex(PAPER.teal);
export const GENRE_INK = [PAPER.tomato, INK, '#0b8f8c', PAPER.rose, '#ff9d00', '#3d5afe', '#6a9a1f', '#8a4b2a'];
const spin = (t: number) => rotZ(t * ((Math.PI * 2) / (BAR * 1.5)));

/** The dots cut as a record: grooves that wobble like real ones, a two-tone label, a spindle hole. */
function record(n: number, L: Layout, R: number, c: { groove: string; label: [string, string] }, cx = L.cx, cy = L.cy, labelShare = 0.13): Formation {
  const b = new Build(n), r = rand(3), g = hex(c.groove), la = hex(c.label[0]), lb = hex(c.label[1]);
  const nl = Math.round(n * labelShare), rl = R * 0.33, hole = R * 0.035;
  for (let i = 0; i < nl; i++) {
    const rr = Math.sqrt(hole * hole + (rl * rl - hole * hole) * ((i + 0.5) / nl)), a = i * 2.39996;
    b.add(rr * Math.cos(a), rr * Math.sin(a), 0, (R / 160) * 1.25, Math.sin(a) > 0 ? la : lb);
  }
  const ng = n - nl, rings = 34; const radii: number[] = []; let sum = 0;
  for (let k = 0; k < rings; k++) { const u = k / (rings - 1); if ([8, 9, 17, 25].includes(k)) continue; const rr = R * (0.38 + 0.62 * u); radii.push(rr); sum += rr; }
  radii.forEach((rr, k) => {
    const m = k === radii.length - 1 ? ng - (b.i - nl) : Math.round((ng * rr) / sum);
    for (let i = 0; i < m; i++) {
      const a = (i / m) * Math.PI * 2 + k * 0.7;
      const loud = 0.5 + 0.5 * Math.sin(a * 3 + k * 0.45) * Math.sin(a * 7 - k * 0.8);
      const wob = (r() - 0.5) * R * 0.012 * loud;
      b.add((rr + wob) * Math.cos(a), (rr + wob) * Math.sin(a), 0, (R / 160) * (0.45 + 0.75 * loud), g, 1);
    }
  });
  return b.done({ origin: [cx, cy], matrix: spin });
}

function gridCells(area: { x: number; y: number; w: number; h: number }, n: number) {
  const s = Math.sqrt((area.w * area.h) / Math.max(n, 1)), cols = Math.max(1, Math.round(area.w / s)), rows = Math.ceil(n / cols);
  return { s: Math.min(area.w / cols, area.h / rows), cols, rows };
}

/** Text or a picture as dots: `draw` paints into a small canvas and dots land on what it painted. */
function sampled(n: number, box: { x: number; y: number; w: number; h: number }, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, fill: number, tint?: (x: number, y: number) => [number, number, number]) {
  const W = 480, H = Math.max(8, Math.round((W * box.h) / box.w)), c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true })!; draw(g, W, H);
  const px = g.getImageData(0, 0, W, H).data, on = (x: number, y: number) => px[((y | 0) * W + (x | 0)) * 4 + 3] > 110;
  let area = 0; for (let i = 3; i < px.length; i += 4) if (px[i] > 110) area++;
  const spots: [number, number][] = [];
  if (area > 0) {
    let s = Math.sqrt(area / n); // open the lattice until it has no more places than dots
    for (let tries = 0; tries < 60; tries++) {
      spots.length = 0; let row = 0;
      for (let y = s / 2; y < H; y += s * 0.866, row++) for (let x = (row % 2 ? s : s / 2); x < W; x += s) if (on(x, y)) spots.push([x, y]);
      if (spots.length <= n) break; s *= 1.006;
    }
    const r = rand(9), places = spots.length; if (places) while (spots.length < n) spots.push(spots[(r() * places) | 0]); // the last few double up rather than leave holes
    const k = box.w / W, b = new Build(n);
    for (const [x, y] of spots) {
      const o = ((y | 0) * W + (x | 0)) * 4;
      b.add(box.x + x * k, box.y + y * k, 0, s * k * fill, tint ? tint(x / W, y / H) : [px[o], px[o + 1], px[o + 2]], 1, 0);
    }
    return b;
  }
  return new Build(n);
}

/* ---- geometry the type layer needs too (axis labels, artist names) ---- */

export function yearGrid(d: WrappedData, L: Layout) {
  const m = d.months.length || 1, max = Math.max(1, ...d.months.map((x) => x.plays));
  const w = L.wide ? L.w * 0.47 : L.w * 0.876, h = L.wide ? L.h * 0.68 : L.h * 0.46;
  const x0 = (L.wide ? L.w * 0.47 - 0 : L.w * 0.062) - L.w / 2, base = (L.wide ? L.h * 0.84 : L.h * 0.885) - L.h / 2;
  const pitch = w / m, cw = pitch * 0.8;
  // the tallest column fills the height; everyone shares its dot spacing, so height is count
  let cols = 1; for (let c = 1; c < 80; c++) if ((max / c) * (cw / c) <= h) { cols = c; break; }
  return { x0, base, pitch, cw, cols, s: cw / cols, w, h };
}

export function lanes(d: WrappedData, L: Layout) {
  const n = Math.min(5, d.topArtists.length), max = Math.max(1, d.topArtists[0]?.plays ?? 1);
  const x0 = (L.wide ? L.w * 0.47 : L.w * 0.062) - L.w / 2, w = L.wide ? L.w * 0.47 : L.w * 0.876;
  const top = (L.wide ? L.h * 0.13 : L.h * 0.335) - L.h / 2, gap = (L.wide ? L.h * 0.58 : L.h * 0.45) / n;
  const rows = 6, s = Math.min(w / Math.ceil(max / rows), (gap * 0.52) / rows);
  return { x0, top, gap, rows, s, n };
}

export function clockGeom(L: Layout) { return { r0: L.R * 0.30, r1: L.R * 1.0 }; }

/** Where the globe is looking at a given film time. */
function globeAim(d: WrappedData, t: number): [number, number] {
  const stops = worldStops(d).map((c) => CENTERS[c.country] ?? [0, 20]);
  const t0 = start('world'), first = stops[0] ?? [0, 20];
  if (t < t0 + STOP_AT * BAR) { const u = (t - t0) / (STOP_AT * BAR), e = 1 - Math.pow(1 - Math.min(Math.max(u, 0), 1), 2.2); return [first[0] - 200 * (1 - e), 14 + (first[1] * 0.6 - 14) * e]; }
  const k = Math.min(stops.length - 1, Math.floor((t - t0) / BAR / STOP_BARS - STOP_AT / STOP_BARS)), here = stops[k], next = stops[Math.min(k + 1, stops.length - 1)];
  const local = ((t - t0) / BAR - STOP_AT - k * STOP_BARS) / STOP_BARS;
  const u = Math.min(Math.max((local - 0.72) / 0.28, 0), 1), e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
  let dl = next[0] - here[0]; if (dl > 180) dl -= 360; if (dl < -180) dl += 360;
  const last = k === stops.length - 1 ? Math.min(local, 1) * 6 : 0;
  return [here[0] + dl * e + Math.sin(local * 2) * 3 + last, (here[1] + (next[1] - here[1]) * e) * 0.6];
}
/** The globe holds on each country for this many bars, starting this many bars into the scene. */
export const STOP_AT = 2, STOP_BARS = 1.5;

export interface Art { image: HTMLImageElement | null }

export function buildFormations(d: WrappedData, L: Layout, art: { top: HTMLImageElement | null; logo: HTMLImageElement | null }, offset: number) {
  const N = Math.max(200, Math.min(d.totals.plays, MAX_DOTS)), scale = N / Math.max(1, d.totals.plays); // scale is 1 until MAX_DOTS
  const cnt = (n: number) => Math.round(n * scale);
  const { w, h, cx, cy, R } = L, diag = Math.hypot(w, h) / 2;
  const make: Record<string, () => Formation> = {
    title: () => record(N, L, L.wide ? Math.min(h * 0.56, w * 0.33) : Math.min(w * 0.62, h * 0.36), { groove: INK, label: [PAPER.marigold, CREAM] }, L.wide ? w * 0.24 : w * 0.10, L.wide ? 0 : h * 0.17),

    // a single dot; the other 17,119 are waiting underneath it
    one: () => {
      const b = new Build(N); const u = Math.min(w, h);
      b.add(0, 0, 0, Math.max(7, u * 0.02), marigold);
      for (let i = 1; i < N; i++) b.add(0, 0, 0, 0, marigold, 1, (i % 97) / 97);
      return b.done({ origin: [cx, cy] }, null);
    },

    // the burst: a sunflower that fills the screen and leaves a clearing for the number
    count: () => {
      const b = new Build(N), r = rand(11), hole = L.wide ? Math.min(w * 0.30, h * 0.52) : w * 0.545, out = diag * 1.03;
      const sp = Math.sqrt((Math.PI * (out * out - hole * hole)) / N);
      for (let i = 0; i < N; i++) {
        const rr = Math.sqrt(hole * hole + (out * out - hole * hole) * ((i + 0.5) / N)), a = i * 2.399963, q = r();
        b.add(rr * Math.cos(a), rr * Math.sin(a), 0, sp * (0.22 + 0.14 * q), q < 0.08 ? marigold : q < 0.22 ? ink : cream, 1, (rr - hole) / (out - hole));
      }
      return b.done({ matrix: (t) => rotZ((t - start('count')) * 0.05) });
    },

    year: () => { const b = yearDots(false); return b.done({}, (orders.year ??= b.order())); },
    peak: () => { orders.year ??= yearDots(false).order(); return yearDots(true).done({}, orders.year); },

    // 24 hours around a dial, one dot per spin, midnight at the top
    clock: () => {
      const { hours, best } = clockFacts(d, offset), max = Math.max(...hours), { r0, r1 } = clockGeom(L), b = new Build(N);
      const wedge = ((Math.PI * 2) / 24) * 0.8;
      const area = (wedge / 2) * (r1 * r1 - r0 * r0), s = Math.sqrt(area / Math.max(1, cnt(max)));
      hours.forEach((p, hr) => {
        let left = cnt(p); const mid = (hr / 24) * Math.PI * 2 - Math.PI / 2;
        const day = hr >= 7 && hr < 19, c = hr === best.hour ? rose : day ? marigold : cream;
        for (let rr = r0 + s / 2; left > 0; rr += s) {
          const m = Math.min(left, Math.max(1, Math.round((wedge * rr) / s)));
          for (let i = 0; i < m; i++) { const a = mid + ((i + 0.5) / m - 0.5) * wedge * (m / Math.max(1, (wedge * rr) / s)); b.add(rr * Math.cos(a), rr * Math.sin(a), 0, s * 0.45, c, 1, (hr / 24) * 0.7 + ((rr - r0) / r1) * 0.3); }
          left -= m;
        }
      });
      return b.done({ origin: [cx, cy] });
    },

    // every spin stands on its country; busy places pile up into towers
    world: () => {
      const b = new Build(N), r = rand(21), G = R * 0.98, ids = atob(LAND_IDS), by: Record<string, number[]> = {};
      for (let i = 0; i < LAND_N; i++) { const k = ids.charCodeAt(i); if (k) (by[LAND_CODES[k]] ??= []).push(i); }
      const list = d.countries?.length ? d.countries : d.topCountries;
      for (const c of list) {
        const pts = by[c.country] ?? [], n = cnt(c.plays), at = CENTERS[c.country]; if (!pts.length && !at) continue;
        const few = pts.length < 6, per = few ? 1 : n / pts.length, col: [number, number, number] = cream;
        for (let i = 0; i < n; i++) {
          let v: [number, number, number], up: number;
          if (few) { // small country: a fountain rising from where it is
            const q = i / n, a = r() * Math.PI * 2, sr = Math.min(0.10, 0.012 * Math.sqrt(n / 30)) * Math.sqrt(r()) * (1 - q * 0.75), la = (at![1] * Math.PI) / 180;
            v = ll(at![0] + ((sr * Math.cos(a)) * 57.3) / Math.max(0.3, Math.cos(la)), at![1] + sr * Math.sin(a) * 57.3); up = q * Math.min(0.30, 0.02 + n / 7000);
          } else { const p = fib(pts[i % pts.length]), k = Math.floor(i / pts.length); v = jitter(p, 0.010, r); up = (k / Math.max(1, per)) * Math.min(0.17, per * 0.0042) * (0.3 + 1.4 * hash(pts[i % pts.length])); }
          const m = G * (1 + up); b.add(v[0] * m, v[1] * m, v[2] * m, Math.max(0.55, R / 190) * (0.75 + 0.35 * r()), up > 0.085 ? marigold : col, 1, r());
        }
      }
      // spins without a known country drift in orbit
      while (b.left > 0) { const a = r() * Math.PI * 2, m = G * (1.32 + 0.10 * r()); b.add(m * Math.cos(a), (r() - 0.5) * G * 0.05, m * Math.sin(a), Math.max(0.6, R / 200), cream, 0.7, r()); }
      return b.done({ origin: [cx, cy], solid: true, matrix: (t) => { const [lon, lat] = globeAim(d, t); return mul(rotX((-lat * Math.PI) / 180), rotY((-lon * Math.PI) / 180)); } });
    },

    // the record again, now cut by genre: each band's area is its share of the year
    genres: () => {
      const b = new Build(N), r = rand(5), RR = R * 1.02, g = d.topGenres.slice(0, 8).map((x) => cnt(x.plays)), rest = Math.max(0, N - g.reduce((a, x) => a + x, 0));
      const inner = RR * 0.17, bands = [...g.map((n, i) => ({ n, c: hex(GENRE_INK[i % GENRE_INK.length]) })), { n: rest, c: hex('#cdb994') }];
      const gapN = 0.012 * RR; let ro = RR; const usable = Math.PI * (RR * RR - inner * inner) * 0.86, sp = Math.sqrt(usable / N);
      bands.forEach((q, bi) => {
        const ri = Math.sqrt(Math.max(0, ro * ro - (q.n * sp * sp) / Math.PI));
        for (let i = 0; i < q.n; i++) {
          const rr = Math.sqrt(ri * ri + (ro * ro - ri * ri) * ((i + 0.5) / q.n)), a = i * 2.399963;
          b.add(rr * Math.cos(a), rr * Math.sin(a), 0, sp * (0.34 + 0.14 * Math.sin(a * 2 + bi) * Math.sin(a * 5) + 0.05 * r()), q.c, 1, bi / bands.length);
        }
        ro = Math.max(inner * 0.4, ri - gapN);
      });
      const t0 = start('genres');
      return b.done({ origin: [cx, cy], matrix: (t) => { const u = Math.min(Math.max((t - t0) / (BAR * 4), 0), 1); return mul(rotX(0.95 - 0.75 * u), rotZ(t * 0.9)); } });
    },

    crowd: () => raceForm('crowd'),
    artists: () => raceForm('race'),
    win: () => raceForm('win'),

    song5: () => numeral('5', 0), song4: () => numeral('4', 1), song3: () => numeral('3', 2), song2: () => numeral('2', 3),

    // the most played song's cover, printed as a halftone with every spin of the year
    top: () => {
      const side = L.wide ? Math.min(h * 0.76, w * 0.44) : Math.min(w * 0.876, h * 0.46), n = Math.floor(Math.sqrt(N)), px = artPixels(art.top, n), s = side / n, b = new Build(N);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const o = (y * n + x) * 4, c: [number, number, number] = [px[o], px[o + 1], px[o + 2]], lum = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255;
        b.add((x - n / 2 + 0.5) * s, (y - n / 2 + 0.5) * s, 0, s * (0.24 + 0.34 * Math.sqrt(lum)), lift(c), 1, (x + y) / (2 * n));
      }
      const m = b.left; for (let i = 0; i < m; i++) { const a = (i / m) * Math.PI * 2; b.add(Math.cos(a) * side * 0.4, Math.sin(a) * side * 0.4, 0, 0, cream, 0, 0); }
      return b.done({ origin: [L.wide ? w * 0.235 : 0, L.wide ? 0 : cy + h * 0.02] });
    },
    topRecord: () => {
      const n = 60, px = artPixels(art.top, n), f = record(N, L, R * 1.06, { groove: CREAM, label: [PAPER.marigold, PAPER.tomato] }, cx, cy, 0.02);
      for (let i = 0; i < N; i++) { // grooves pick up the cover's colours
        const a = Math.atan2(f.pos[i * 4 + 1], f.pos[i * 4]), k = ((((a / Math.PI + 1) / 2) * n) | 0) % n, o = (((i * 7919) % n) * n + k) * 4, c = lift([px[o], px[o + 1], px[o + 2]], 0.55);
        f.color[i * 4] = c[0]; f.color[i * 4 + 1] = c[1]; f.color[i * 4 + 2] = c[2];
      }
      return f;
    },

    // a sky with one star per song that was played exactly once, over hills made of everything else
    once: () => {
      const b = new Build(N), r = rand(77), ns = Math.min(cnt(d.oneSpinWonders), N), rest = N - ns, hz = h * 0.5 - h * (L.wide ? 0.13 : 0.15), top = -h / 2;
      const lean = L.wide ? 0.35 : -0.9;
      for (let i = 0; i < ns; i++) {
        // half are scattered, half gather into a milky way
        let x = (r() - 0.5) * w, y = top + r() * (hz + h * 0.03 - top);
        if (i % 2) { const g3 = (r() + r() + r()) / 1.5 - 1; y = top + (hz - top) * 0.60 + x * lean + g3 * h * 0.20; if (y > hz || y < top) y = top + r() * (hz - top); }
        const q = r(), k = 1 - 0.85 * quiet(x, y);
        b.add(x, y, 0, q > 0.985 ? 2.7 : q > 0.9 ? 1.5 : 0.6 + q * 0.5, q > 0.92 ? marigold : cream, k * (0.5 + 0.5 * r()), r());
      }
      for (let i = 0; i < rest; i++) {
        const x = (r() - 0.5) * w * 1.04, u = (x / w) * 6, ridge = hz + h * 0.022 * (Math.sin(u * 0.9 + 1) + 0.45 * Math.sin(u * 2.1 + 2)), y = ridge + Math.pow(r(), 0.8) * (h / 2 - ridge + 6);
        b.add(x, y, 0, 1.15, hex('#2b4a86'), 0.35 + 0.65 * (1 - (y - ridge) / (h / 2 - ridge + 6)), r());
      }
      return b.done({ twinkle: 0.45 });
    },

    face: () => faceForm(false), wink: () => faceForm(true),
  };
  const orders: Record<string, number[]> = {};

  // stars dim behind the type so the words stay readable
  function quiet(x: number, y: number): number {
    const X = x + w / 2, Y = y + h / 2, soft = (v: number, lo: number, hi: number, f: number) => Math.min(1, Math.max(0, Math.min(v - lo, hi - v) / f + 1));
    return L.wide ? soft(X, L.type.left, L.type.left + L.type.width * 0.95, w * 0.07) * soft(Y, h * 0.3, h * 0.7, h * 0.12) : soft(Y, L.type.top, L.type.top + L.fs * 3.4, h * 0.07);
  }

  function yearDots(peak: boolean): Build {
    const g = yearGrid(d, L), b = new Build(N), r = rand(2), pk = d.months.findIndex((m) => d.peak.day.startsWith(m.month)), squash = peak ? 0.42 : 1, max = loudestMonth(d).index;
    let hot = 0; const nHot = peak ? cnt(d.peak.plays) : 0;
    const Rb = Math.min(w * 0.40, h * (L.wide ? 0.25 : 0.125)), bx = L.wide ? L.cx : 0, by = L.wide ? -h * 0.16 : h * 0.05, rb = Rb / Math.sqrt(Math.max(1, nHot));
    d.months.forEach((m, k) => {
      const n = cnt(m.plays);
      for (let i = 0; i < n; i++) {
        if (peak && k === pk && i >= n - nHot) { // the biggest day steps out of its month
          const rr = Rb * Math.sqrt((Math.min(hot, nHot - 1) + 0.5) / nHot), a = hot * 2.399963; hot++;
          b.add(bx + rr * Math.cos(a), by + rr * Math.sin(a), 0, rb * 0.80, tomato, 1, r() * 0.4); continue;
        }
        const col = i % g.cols, row = Math.floor(i / g.cols);
        b.add(g.x0 + k * g.pitch + (col + 0.5) * g.s, g.base - (row + 0.5) * g.s * squash, 0, g.s * (peak ? 0.36 : 0.46), !peak && k === max ? tomato : ink, peak ? (k === pk ? 0.9 : 0.32) : 1,
          peak ? 0 : (k + (row / Math.max(1, n / g.cols)) * 0.55) / d.months.length);
      }
    });
    return b;
  }

  function raceForm(stage: 'crowd' | 'race' | 'win'): Formation {
    const done = stage === 'win', g = lanes(d, L), b = new Build(N), r = rand(31), y0 = h / 2 - h * (L.wide ? 0.15 : 0.135), max = d.topArtists[0]?.plays ?? 1, gap = max - (d.topArtists[1]?.plays ?? 0);
    d.topArtists.slice(0, g.n).forEach((a, k) => {
      const n = cnt(a.plays);
      for (let i = 0; i < n; i++) {
        const u = i / Math.max(1, cnt(max)), col = Math.floor(i / g.rows), row = i % g.rows, margin = done && k === 0 && i >= n - cnt(gap);
        if (stage === 'crowd') { b.add((hash(i * 7 + k) - 0.5) * w * 1.04, y0 + Math.pow(hash(i * 3 + k * 11), 0.75) * h * 0.16, 0, 2, ink, 0.8, 0); continue; }
        // everyone runs their own race: the runner-up leads for most of it
        const pace = k === 1 ? Math.pow(u / Math.max(0.01, a.plays / max), 1.35) * 0.93 : k === 0 ? Math.pow(u, 0.92) : Math.pow(u / Math.max(0.01, a.plays / max), 0.8 + k * 0.07) * (0.98 - k * 0.05);
        b.add(g.x0 + (col + 0.5) * g.s, g.top + k * g.gap + g.gap * 0.40 + (row + 0.5) * g.s, 0, g.s * (margin ? 0.62 : 0.42), done && k > 0 ? ink : margin ? marigold : k === 0 ? cream : ink, done && k > 0 ? 0.45 : 1, done ? 0 : pace);
      }
    });
    // everybody else's spins are the crowd
    const m = b.left;
    for (let i = 0; i < m; i++) { const q = Math.pow(r(), 0.75), x = (r() - 0.5) * w * 1.04; b.add(x, y0 + q * (h * 0.16) + Math.sin(x * 0.05) * 5, 0, 1.3 + r() * 1.1, ink, 0.25 + 0.6 * q, 0); }
    if (stage === 'crowd') orders.race = b.order(); else if (!orders.race) raceForm('crowd');
    return b.done({}, orders.race);
  }

  function numeral(ch: string, k: number): Formation {
    const side = L.wide ? Math.min(h * 1.0, w * 0.5) : Math.min(w * 1.06, h * 0.56);
    const box = L.wide ? { x: w * 0.235 - side / 2, y: -side / 2, w: side, h: side } : { x: -side / 2, y: -h * 0.44, w: side, h: side }, c = hex(SONG_PAPER[k].dot);
    const b = sampled(N, box, (g, W, H) => { g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = `${H * 1.08}px "Bagel Fat One", Inter, sans-serif`; const m = g.measureText(ch); g.fillText(ch, W / 2, H / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2); }, 0.44, () => c);
    return b.done();
  }

  // the payoff: two records for eyes. It's the Vynalize face, drawn by everyone.
  function faceForm(wink: boolean): Formation {
    const lw = L.wide ? Math.min(w * 0.50, h * 1.05) : Math.min(w * 0.94, h * 0.62), img = art.logo, lh = lw * (672 / 1112), ox = L.wide ? w * 0.215 : 0, oy = L.wide ? 0 : h * 0.10;
    const b = sampled(N, { x: -lw / 2, y: -lh / 2, w: lw, h: lh }, (g, W, H) => { if (img) g.drawImage(img, 0, 0, W, H); else { g.fillStyle = INK; for (const x of [0.34, 0.67]) { g.beginPath(); g.arc(W * x, H * 0.44, H * 0.26, 0, 7); g.fill(); } } }, 0.55);
    orders.face ??= b.order();
    if (wink) for (let i = 0; i < b.i; i++) { // the right record folds shut into a lash line
      const X = b.pos[i * 4], Y = b.pos[i * 4 + 1], er = lw * 0.158, u = (X - lw * 0.1697) / er, v = (Y + lh * 0.0752) / er;
      if (u * u + v * v < 1) {
        b.pos[i * 4] = lw * 0.1697 + u * er * 0.92; b.pos[i * 4 + 1] = lh * 0.03 - er * 0.42 * (1 - u * u) + v * er * 0.115;
        for (let c = 0; c < 3; c++) b.color[i * 4 + c] = ink[c];
      } else if (X > lw * 0.08 && Y < -lh * 0.29) b.pos[i * 4 + 1] += lh * 0.05; // and the brow comes down with it
    }
    return b.done({ origin: [ox, oy], matrix: (t) => { const a = Math.sin((t / BEAT) * Math.PI * 0.5) * 0.035, m = rotZ(a), k = 1 + pulse(t) * 0.02; for (let i = 0; i < 8; i++) m[i] *= k; return m; } }, orders.face);
  }

  const cache = new Map<string, Formation>();
  return { n: N, get(name: string): Formation { let f = cache.get(name); if (!f) { f = make[name](); cache.set(name, f); } return f; }, names: Object.keys(make) };
}
export type Formations = ReturnType<typeof buildFormations>;

/** Land under the spins on the globe, drawn as its own faint set of dots. */
export function landFormation(L: Layout, matrixOf: Formation): Formation {
  const ids = atob(LAND_IDS), pts: number[] = []; for (let i = 0; i < LAND_N; i++) if (ids.charCodeAt(i)) pts.push(i);
  const b = new Build(pts.length), G = L.R * 0.97, c = hex(PAPER.globe);
  for (const i of pts) { const v = fib(i); b.add(v[0] * G, v[1] * G, v[2] * G, L.R / 88, c, 0.75); }
  return b.done({ origin: matrixOf.origin, matrix: matrixOf.matrix, solid: true }, null);
}

const GA = Math.PI * (3 - Math.sqrt(5));
/** Point i of the Fibonacci sphere in globe space: x right, y down, z toward the viewer at lon 0. */
function fib(i: number): [number, number, number] { const y = 1 - (2 * (i + 0.5)) / LAND_N, lat = (Math.asin(y) * 180) / Math.PI, lon = ((i * GA * 180) / Math.PI) % 360; return ll(lon, lat); }
function ll(lon: number, lat: number): [number, number, number] { const a = (lon * Math.PI) / 180, b = (lat * Math.PI) / 180; return [Math.cos(b) * Math.sin(a), -Math.sin(b), Math.cos(b) * Math.cos(a)]; }
function jitter(v: [number, number, number], s: number, r: () => number): [number, number, number] { const o: [number, number, number] = [v[0] + (r() - 0.5) * s, v[1] + (r() - 0.5) * s, v[2] + (r() - 0.5) * s], m = Math.hypot(...o); return [o[0] / m, o[1] / m, o[2] / m]; }
const hash = (i: number) => { const x = Math.sin(i * 78.233) * 43758.5453; return x - Math.floor(x); };

/** Keep dark cover colours visible on a dark page. */
function lift(c: [number, number, number], min = 0.30): [number, number, number] {
  const m = Math.max(c[0], c[1], c[2]) / 255; if (m >= min) return c;
  const k = (min - m) * 255; return [Math.min(255, c[0] + k), Math.min(255, c[1] + k * 0.9), Math.min(255, c[2] + k * 0.95)];
}

/** The cover as n x n pixels, or a warm sunburst when it can't be read. */
function artPixels(img: HTMLImageElement | null, n: number): Uint8ClampedArray {
  const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true })!;
  const fallback = () => {
    g.fillStyle = PAPER.tomato; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 24; i++) { g.fillStyle = i % 2 ? PAPER.marigold : PAPER.rose; g.beginPath(); g.moveTo(n / 2, n * 0.62); g.arc(n / 2, n * 0.62, n * 1.2, (i / 24) * 6.2832, ((i + 1) / 24) * 6.2832); g.fill(); }
    g.fillStyle = CREAM; g.beginPath(); g.arc(n / 2, n * 0.62, n * 0.24, 0, 7); g.fill();
  };
  try { if (img) { const s = Math.min(img.naturalWidth, img.naturalHeight); g.imageSmoothingQuality = 'high'; g.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, n, n); } else fallback(); return g.getImageData(0, 0, n, n).data; }
  catch { c.width = n; fallback(); return g.getImageData(0, 0, n, n).data; } // tainted by a missing CORS header
}

export interface Key { at: number; form: string; flight: number; spread: number; arc: number }
/** When the dots move, and how. `spread` staggers departures by each dot's delay. */
export const KEYS: Key[] = [
  { at: -99, form: 'title', flight: 0.01, spread: 0, arc: 0 },
  { at: 0, form: 'one', flight: 0.9, spread: 0.5, arc: 0.5 },
  { at: start('count') - 0.05, form: 'count', flight: 0.75, spread: 0.35, arc: 0.35 },
  { at: start('year') - 0.55, form: 'year', flight: 0.55, spread: BEAT * 0.5 * 11, arc: 0.12 },
  { at: start('year') + BAR * 4 - 0.45, form: 'peak', flight: 0.6, spread: 0.3, arc: 0.25 },
  { at: start('clock') - 0.35, form: 'clock', flight: 0.7, spread: BAR * 0.75, arc: 0.3 },
  { at: start('world') - 0.45, form: 'world', flight: 1.0, spread: 0.7, arc: 0.35 },
  { at: start('genres') - 0.4, form: 'genres', flight: 0.8, spread: 0.9, arc: 0.3 },
  { at: start('artists') - 0.4, form: 'crowd', flight: 0.75, spread: 0, arc: 0.2 },
  { at: start('artists') + BAR * 0.5 - 0.3, form: 'artists', flight: 0.5, spread: BAR * 3.4, arc: 0.12 },
  { at: start('artists') + BAR * 4 - 0.12, form: 'win', flight: 0.3, spread: 0, arc: 0 },
  ...['song5', 'song4', 'song3', 'song2'].map((form, i) => ({ at: start('songs') + BAR * i - 0.3, form, flight: 0.5, spread: 0, arc: 0.18 })),
  { at: start('top') - 0.35, form: 'top', flight: 0.8, spread: 0.8, arc: 0.25 },
  { at: start('top') + BAR * 3.75, form: 'topRecord', flight: 0.9, spread: 0.2, arc: 0.45 },
  { at: start('once') - 0.3, form: 'once', flight: 1.6, spread: 0.9, arc: 0.2 },
  { at: start('face') - 0.45, form: 'face', flight: 1.0, spread: 0, arc: 0.4 },
  { at: start('face') + BAR * 2 - 0.1, form: 'wink', flight: 0.14, spread: 0, arc: 0 },
  { at: start('face') + BAR * 2 + 0.42, form: 'face', flight: 0.18, spread: 0, arc: 0 },
];
export function keyAt(t: number): number { let k = 0; for (let i = 0; i < KEYS.length; i++) if (t >= KEYS[i].at) k = i; return k; }
