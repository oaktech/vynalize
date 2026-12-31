/**
 * WebGL renderer for the film's cast: one dot per song played. Every dot always exists; a scene
 * change only gives each one somewhere new to be. A frame is a pure function of (from, to, time),
 * so the film can be paused, scrubbed, and rendered to video frame by frame.
 */
export type Mat = Float32Array; // column-major 4x4

export interface Formation {
  /** x, y, z in CSS px from the screen centre (y down, z toward the viewer), then dot radius in px */
  pos: Float32Array;
  color: Uint8Array;           // rgba per dot
  delay: Float32Array;         // 0-1, when each dot leaves during the move into this formation
  matrix?: (t: number) => Mat; // live rotation, evaluated every frame
  origin?: [number, number];   // where the matrix's origin sits on screen, px from centre
  /** hide dots on the far side (the globe) */
  solid?: boolean;
  twinkle?: number;
}

const VS = `
attribute vec4 aP, bP; attribute vec4 aC, bC; attribute float bD, seed;
uniform mat4 aM, bM; uniform vec2 aO, bO, res; uniform float t, flight, spread, beat, dpr, persp, arc, clock;
uniform vec2 solid, twinkle;
varying vec4 vC; varying float vR;
vec4 place(vec4 p, mat4 m, vec2 o, float isSolid, float tw) {
  vec3 q = (m * vec4(p.xyz, 1.0)).xyz;
  float k = persp / (persp - q.z);
  float r = p.w * k;
  if (isSolid > 0.5) r *= smoothstep(-0.06, 0.10, q.z / persp * 3.0);
  r *= 1.0 + tw * sin(clock * (1.5 + seed * 3.0) + seed * 50.0);
  return vec4(q.xy * k + o, r, q.z);
}
void main() {
  float e = clamp((t - bD * spread) / flight, 0.0, 1.0);
  e = e < 0.5 ? 4.0 * e * e * e : 1.0 - pow(-2.0 * e + 2.0, 3.0) * 0.5;
  vec4 a = place(aP, aM, aO, solid.x, twinkle.x), b = place(bP, bM, bO, solid.y, twinkle.y);
  vec2 d = b.xy - a.xy;
  float s = sin(3.14159 * e);
  vec2 p = mix(a.xy, b.xy, e) + vec2(-d.y, d.x) * s * arc * (0.6 + 0.8 * seed);
  float r = mix(a.z, b.z, e) * (1.0 + beat * (0.10 + 0.18 * seed));
  gl_Position = vec4(p / res * vec2(2.0, -2.0), 0.0, 1.0);
  vR = r * dpr;
  gl_PointSize = r <= 0.02 ? 0.0 : max(vR, 0.5) * 2.0 + 2.0;
  vC = mix(aC, bC, e);
  vC.a *= min(1.0, vR * 2.0);
}`;
const FS = `
precision mediump float; varying vec4 vC; varying float vR;
void main() {
  float r = max(vR, 0.5), d = length(gl_PointCoord - 0.5) * (r * 2.0 + 2.0);
  float a = clamp(r + 0.5 - d, 0.0, 1.0) * vC.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vC.rgb * a, a);
}`;

const ID: Mat = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
export function rotX(a: number): Mat { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); }
export function rotY(a: number): Mat { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); }
export function rotZ(a: number): Mat { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); }
export function mul(a: Mat, b: Mat): Mat {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
  return o;
}

export interface Shot { from: Formation; to: Formation; elapsed: number; flight: number; spread: number; arc: number }

export class Dots {
  private gl: WebGLRenderingContext;
  private prog!: WebGLProgram;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private a: Record<string, number> = {};
  private bufs = new Map<Formation, { pos: WebGLBuffer; color: WebGLBuffer; delay: WebGLBuffer }>();
  private seeds = new Map<number, WebGLBuffer>();
  private w = 1; private h = 1; private dpr = 1;

  constructor(private canvas: HTMLCanvasElement, keep = false) {
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: keep });
    if (!gl) throw new Error('WebGL unavailable');
    this.gl = gl;
    this.init();
    canvas.addEventListener('webglcontextlost', this.onLost);
    canvas.addEventListener('webglcontextrestored', this.onRestored);
  }
  private onLost = (e: Event) => e.preventDefault();
  private onRestored = () => { this.bufs.clear(); this.seeds.clear(); this.init(); };

  private init() {
    const gl = this.gl, p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
      const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      gl.attachShader(p, s);
    }
    gl.linkProgram(p); gl.useProgram(p); this.prog = p;
    for (const n of ['aM', 'bM', 'aO', 'bO', 'res', 't', 'flight', 'spread', 'beat', 'dpr', 'persp', 'arc', 'solid', 'twinkle', 'clock']) this.u[n] = gl.getUniformLocation(p, n);
    for (const n of ['aP', 'bP', 'aC', 'bC', 'bD', 'seed']) { this.a[n] = gl.getAttribLocation(p, n); if (this.a[n] >= 0) gl.enableVertexAttribArray(this.a[n]); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  resize(w: number, h: number, dpr: number) {
    this.w = w; this.h = h; this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  private buf(data: Float32Array | Uint8Array) {
    const gl = this.gl, b = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b;
  }
  private upload(f: Formation) {
    let b = this.bufs.get(f);
    if (!b) { b = { pos: this.buf(f.pos), color: this.buf(f.color), delay: this.buf(f.delay) }; this.bufs.set(f, b); }
    return b;
  }
  /** Upload ahead of time so a scene change never stutters. */
  warm(f: Formation) { if (!this.gl.isContextLost()) this.upload(f); }
  /** Free buffers of formations that are gone (after a resize). */
  forget() { for (const b of this.bufs.values()) { this.gl.deleteBuffer(b.pos); this.gl.deleteBuffer(b.color); this.gl.deleteBuffer(b.delay); } this.bufs.clear(); }

  clear() { this.gl.clearColor(0, 0, 0, 0); this.gl.clear(this.gl.COLOR_BUFFER_BIT); }

  draw(s: Shot, now: number, beat: number) {
    const gl = this.gl, { from, to } = s, n = Math.min(from.delay.length, to.delay.length);
    const A = this.upload(from), B = this.upload(to);
    let sd = this.seeds.get(n);
    if (!sd) { const d = new Float32Array(n); for (let i = 0; i < n; i++) d[i] = (Math.sin(i * 12.9898) * 43758.5453) % 1; sd = this.buf(d.map(Math.abs)); this.seeds.set(n, sd); }
    const attr = (name: string, b: WebGLBuffer, size: number, type: number, norm: boolean) => {
      if (this.a[name] < 0) return; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.vertexAttribPointer(this.a[name], size, type, norm, 0, 0);
    };
    attr('aP', A.pos, 4, gl.FLOAT, false); attr('bP', B.pos, 4, gl.FLOAT, false);
    attr('aC', A.color, 4, gl.UNSIGNED_BYTE, true); attr('bC', B.color, 4, gl.UNSIGNED_BYTE, true);
    attr('bD', B.delay, 1, gl.FLOAT, false); attr('seed', sd, 1, gl.FLOAT, false);
    const u = this.u;
    gl.uniformMatrix4fv(u.aM, false, from.matrix?.(now) ?? ID); gl.uniformMatrix4fv(u.bM, false, to.matrix?.(now) ?? ID);
    gl.uniform2fv(u.aO, from.origin ?? [0, 0]); gl.uniform2fv(u.bO, to.origin ?? [0, 0]);
    gl.uniform2f(u.res, this.w, this.h); gl.uniform1f(u.t, s.elapsed); gl.uniform1f(u.flight, Math.max(s.flight, 0.001)); gl.uniform1f(u.spread, s.spread);
    gl.uniform1f(u.beat, beat); gl.uniform1f(u.dpr, this.dpr); gl.uniform1f(u.persp, Math.max(this.w, this.h) * 1.6); gl.uniform1f(u.arc, s.arc);
    gl.uniform2f(u.solid, from.solid ? 1 : 0, to.solid ? 1 : 0); gl.uniform2f(u.twinkle, from.twinkle ?? 0, to.twinkle ?? 0); gl.uniform1f(u.clock, now % 1000);
    gl.drawArrays(gl.POINTS, 0, n);
  }

  dispose() {
    this.forget(); this.gl.deleteProgram(this.prog);
    this.canvas.removeEventListener('webglcontextlost', this.onLost); this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
  }
}
