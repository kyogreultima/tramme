// Small browser-side contract for a seekable web scene. Every adapter moves to
// absolute scene time; none advances from the previous frame or starts a loop.
/** the values of the scene's parameters at the instant being drawn: plain numbers, strings and booleans */
export type SceneParams = Readonly<Record<string, number | string | boolean>>;
export interface SeekableScene {
  duration: number;
  /** the parameters as the host last set them (empty until it does) */
  readonly params: SceneParams;
  seek(t: number): void;
  /** the host sets the parameters for the instant it is about to seek to; the scene draws again at the current time */
  setParams(values: SceneParams): void;
  /** resolves once what the current seek asked for (a video frame) has arrived; the capture waits for it before taking the picture */
  ready(): Promise<void>;
}
type Seek = (t: number, params: SceneParams) => void;

// What the scene's video element and its stand-in need, as structures: this file also builds for the worker, which has no DOM types.
interface ImageLike { naturalWidth: number; naturalHeight: number; onload: (() => void) | null; onerror: (() => void) | null; src: string }
interface VideoLike {
  dataset: Record<string, string | undefined>;
  muted: boolean; currentTime: number; duration: number;
  poster: string;
  pause(): void; load(): void; removeAttribute(name: string): void;
}

const MAX_PARAMS = 64;
function checkedParams(values: unknown): SceneParams {
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('scene parameters must be an object');
  const entries = Object.entries(values);
  if (entries.length > MAX_PARAMS) throw new Error('too many scene parameters');
  for (const [name, value] of entries) {
    const ok = (typeof value === 'number' && Number.isFinite(value)) || typeof value === 'boolean' || (typeof value === 'string' && value.length <= 4096);
    if (!ok) throw new Error(`scene parameter "${name}" must be a finite number, a string or a boolean`);
  }
  return Object.freeze({ ...(values as Record<string, number | string | boolean>) });
}

export function sceneController(duration: number) {
  if (!Number.isFinite(duration) || duration <= 0) throw new Error('scene duration must be positive and finite');
  const adapters: Seek[] = [];
  let current = 0;
  let params: SceneParams = Object.freeze({});
  const waits = new Set<Promise<unknown>>();
  const track = (p: Promise<unknown>) => { waits.add(p); void p.finally(() => waits.delete(p)); };
  const ready = async () => { while (waits.size) await Promise.allSettled([...waits]); };
  const invoke = (adapter: Seek, t: number) => {
    const result = adapter(t, params) as unknown;
    if (result && typeof (result as { then?: unknown }).then === 'function') throw new Error('scene seek adapters must be synchronous');
  };
  const add = (adapter: Seek) => {
    adapters.push(adapter);
    try { invoke(adapter, current); } catch (error) { adapters.pop(); throw error; }
    return () => { const index = adapters.indexOf(adapter); if (index >= 0) adapters.splice(index, 1); };
  };
  const contract: SeekableScene = {
    duration,
    get params() { return params; },
    ready,
    setParams(values) {
      params = checkedParams(values);
      for (const adapter of adapters) invoke(adapter, current);
    },
    seek(t) {
      if (!Number.isFinite(t)) throw new Error('scene time must be finite');
      current = Math.max(0, Math.min(duration, t));
      for (const adapter of adapters) invoke(adapter, current);
    },
  };
  const css = (root: { getAnimations(): { pause(): void; currentTime: number | null }[] }) =>
    add((t) => { for (const animation of root.getAnimations()) { animation.pause(); animation.currentTime = t * 1000; } });
  return {
    duration,
    get params() { return params; },
    seek: contract.seek,
    setParams: contract.setParams,
    ready,
    /**
     * A video of the scene, shown for the time asked. The export extracts its frames beforehand and
     * serves them (the element carries data-frames, data-fps and data-frame-count): the element then
     * has no source and shows the picture of the time as its poster, so the scene's own CSS (size,
     * object-fit, filters) applies to it as to any video. Without them, as in the editor's preview, the
     * browser's own decoder is seeked. `data-start` (s) is when the video begins in the scene.
     */
    video(el: VideoLike) {
      const start = Number(el.dataset.start ?? 0) || 0;
      const base = el.dataset.frames;
      if (!base) {
        el.muted = true; el.pause();
        return add((t) => {
          const at = Math.max(0, t - start);
          if (Math.abs(el.currentTime - at) > 1e-3) el.currentTime = Number.isFinite(el.duration) ? Math.min(at, el.duration) : at;
        });
      }
      const fps = Number(el.dataset.fps), count = Number(el.dataset.frameCount);
      if (!(fps > 0) || !(count > 0)) throw new Error('scene video: data-fps and data-frame-count are needed with data-frames');
      el.removeAttribute('src'); el.removeAttribute('autoplay'); el.muted = true; el.load();
      const images = new Map<number, ImageLike>();
      const frame = (i: number) => `${base}${String(i).padStart(6, '0')}.jpg`;
      const later = (globalThis as unknown as { requestAnimationFrame?: (cb: () => void) => unknown }).requestAnimationFrame ?? ((cb: () => void) => setTimeout(cb, 16));
      let wanted = 0, shown = -1;
      const show = (i: number) => {
        if (shown === i) return;
        shown = i;
        el.poster = frame(i);
        // the browser paints the poster a frame or two after it is set: the capture waits for it
        track(new Promise<void>((resolve) => later(() => later(() => resolve()))));
      };
      return add((t) => {
        const i = Math.max(0, Math.min(count - 1, Math.floor((t - start) * fps + 1e-6)));
        wanted = i;
        const img = images.get(i);
        if (img) { if (img.naturalWidth) show(i); return; }
        const made = new (globalThis as unknown as { Image: new () => ImageLike }).Image();
        images.set(i, made);
        track(new Promise<void>((resolve) => {
          made.onload = () => { if (wanted === i) show(i); resolve(); };
          made.onerror = () => resolve();
          made.src = frame(i);
        }));
      });
    },
    /** a function of the scene time and its parameters, called on every seek and whenever the parameters change */
    register: add,
    /** CSS animations and WAAPI animations share the browser's Animation clock (milliseconds). */
    css,
    waapi: css,
    /** SVG SMIL uses seconds, and its own clock must stay paused. */
    svg(root: { pauseAnimations(): void; setCurrentTime(t: number): void }) {
      return add((t) => { root.pauseAnimations(); root.setCurrentTime(t); });
    },
    gsap(timeline: { pause(): unknown; time(t: number, suppressEvents?: boolean): unknown }) {
      return add((t) => { timeline.pause(); timeline.time(t, true); });
    },
    /** Lottie's time-valued goToAndStop uses milliseconds, unlike its frame option. */
    lottie(animation: { goToAndStop(t: number, isFrame?: boolean): void; setSubframe?(enabled: boolean): void }) {
      animation.setSubframe?.(true);
      return add((t) => animation.goToAndStop(t * 1000, false));
    },
    three(mixer: { setTime(t: number): unknown }, render: () => void) {
      return add((t) => { mixer.setTime(t); render(); });
    },
    /** The low-level capture engine and the iframe preview both call this contract. */
    install(target: { __hf?: SeekableScene }) { target.__hf = contract; return contract; },
  };
}

// ── Studio Kit: deterministic, seekable creative helpers ─────────────────────

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const invLerp = (a: number, b: number, v: number): number => (a === b ? 0 : (v - a) / (b - a));
export const remap = (v: number, inLo: number, inHi: number, outLo: number, outHi: number, doClamp = true): number => {
  const u = invLerp(inLo, inHi, v);
  return lerp(outLo, outHi, doClamp ? clamp(u, 0, 1) : u);
};
export const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp(invLerp(edge0, edge1, x), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Exact cubic-bezier easing solver (Newton-Raphson + bisection fallback). */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sampleX = (u: number) => ((ax * u + bx) * u + cx) * u;
  const sampleY = (u: number) => ((ay * u + by) * u + cy) * u;
  const derivX = (u: number) => (3 * ax * u + 2 * bx) * u + cx;
  return (t: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let u = t;
    for (let i = 0; i < 6; i++) {
      const dx = derivX(u);
      if (Math.abs(dx) < 1e-6) break;
      const err = sampleX(u) - t;
      if (Math.abs(err) < 1e-6) return sampleY(u);
      u = clamp(u - err / dx, 0, 1);
    }
    let lo = 0, hi = 1;
    u = t;
    for (let i = 0; i < 14; i++) {
      const x = sampleX(u);
      if (Math.abs(x - t) < 1e-6) break;
      if (t > x) lo = u; else hi = u;
      u = 0.5 * (lo + hi);
    }
    return sampleY(u);
  };
}

export const ease = {
  linear: (t: number): number => clamp(t, 0, 1),
  out: cubicBezier(0.16, 1, 0.3, 1),
  in: cubicBezier(0.7, 0, 0.84, 0),
  inOut: cubicBezier(0.42, 0, 0.58, 1),
  emphasized: cubicBezier(0.2, 0, 0, 1),
  overshoot: cubicBezier(0.22, 1.16, 0.36, 1),
  snap: cubicBezier(0.08, 0.96, 0.2, 1),
};

/** Analytic damped harmonic spring settling from 0 (at t <= 0) to 1. */
export function spring(t: number, opts?: { freq?: number; damping?: number }): number {
  if (t <= 0) return 0;
  const freq = Math.max(0.05, opts?.freq ?? 2.4);
  const zeta = Math.max(0.01, opts?.damping ?? 0.55);
  const w = 2 * Math.PI * freq;
  if (zeta < 1 - 1e-6) {
    const wd = w * Math.sqrt(1 - zeta * zeta);
    return 1 - Math.exp(-zeta * w * t) * (Math.cos(wd * t) + ((zeta * w) / wd) * Math.sin(wd * t));
  }
  if (zeta <= 1 + 1e-6) {
    return 1 - Math.exp(-w * t) * (1 + w * t);
  }
  const r = w * Math.sqrt(zeta * zeta - 1);
  const r1 = -w * zeta + r, r2 = -w * zeta - r;
  return 1 - (r1 * Math.exp(r2 * t) - r2 * Math.exp(r1 * t)) / (r1 - r2);
}

/** Deterministic musical beat/bar grid at time t (s) for a given BPM. */
export function beatGrid(t: number, bpm: number, beatsPerBar = 4) {
  const safeBpm = Math.max(1, bpm);
  const safeBar = Math.max(1, Math.round(beatsPerBar));
  const beat = Math.max(0, t) * (safeBpm / 60);
  const bar = beat / safeBar;
  const beatIndex = Math.floor(beat);
  const barIndex = Math.floor(bar);
  const beatPhase = beat - beatIndex;
  const barPhase = bar - barIndex;
  const pulse = Math.exp(-beatPhase * 5);
  return { beat, bar, beatIndex, barIndex, beatPhase, barPhase, pulse };
}

/** Deterministic Mulberry32 PRNG returning values in [0, 1). */
export function seededRandom(seed: number): () => number {
  let state = (seed | 0) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = Math.imul(state ^ (state >>> 15), 1 | state);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export function fitCanvas<T extends { width: number; height: number }>(canvas: T, width: number, height: number): T {
  const w = Math.max(1, Math.round(width)), h = Math.max(1, Math.round(height));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  return canvas;
}

const FULLSCREEN_VERT = `#version 300 es
precision highp float;
const vec2 P[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vec2 p = P[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

interface CanvasLike {
  width: number;
  height: number;
  getContext(id: string, opts?: unknown): unknown;
  addEventListener?(type: string, listener: (ev: { preventDefault(): void }) => void): void;
}

export interface ShaderPass {
  render(uniforms?: Record<string, number | boolean | readonly number[]>): void;
  dispose(): void;
}

/** Minimal WebGL2 fullscreen shader runner for seekable web scenes. */
export function createShaderPass(canvas: CanvasLike, fragSource: string): ShaderPass {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }) as any;
  if (!gl) throw new Error('WebGL2 unavailable for webscene shader pass');
  canvas.addEventListener?.('webglcontextlost', (e) => e.preventDefault());

  const compile = (type: number, src: string) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh) || 'compile error';
      gl.deleteShader(sh);
      throw new Error(`GLSL: ${log.trim()}`);
    }
    return sh;
  };
  const vs = compile(gl.VERTEX_SHADER, FULLSCREEN_VERT);
  const fs = compile(gl.FRAGMENT_SHADER, fragSource);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) || 'link error';
    gl.deleteProgram(prog);
    throw new Error(`GLSL link: ${log.trim()}`);
  }
  const vao = gl.createVertexArray();
  const uniformInfo = new Map<string, { loc: unknown; type: number }>();
  const count = Number(gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS)) || 0;
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(prog, i);
    if (!info) continue;
    const loc = gl.getUniformLocation(prog, info.name);
    if (loc) uniformInfo.set(info.name, { loc, type: info.type });
  }

  return {
    render(uniforms = {}) {
      if (gl.isContextLost?.()) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(prog);
      const res = uniformInfo.get('uRes');
      if (res) gl.uniform2f(res.loc, canvas.width, canvas.height);
      for (const [name, value] of Object.entries(uniforms)) {
        const u = uniformInfo.get(name);
        if (!u) continue;
        if (typeof value === 'boolean') gl.uniform1i(u.loc, value ? 1 : 0);
        else if (typeof value === 'number') {
          if (u.type === gl.INT || u.type === gl.BOOL) gl.uniform1i(u.loc, Math.round(value));
          else gl.uniform1f(u.loc, value);
        } else if (Array.isArray(value) || ArrayBuffer.isView(value)) {
          const a = value as readonly number[];
          const isInt = u.type === gl.INT_VEC2 || u.type === gl.INT_VEC3 || u.type === gl.INT_VEC4;
          if (a.length === 2) isInt ? gl.uniform2i(u.loc, a[0], a[1]) : gl.uniform2f(u.loc, a[0], a[1]);
          else if (a.length === 3) isInt ? gl.uniform3i(u.loc, a[0], a[1], a[2]) : gl.uniform3f(u.loc, a[0], a[1], a[2]);
          else if (a.length >= 4) isInt ? gl.uniform4i(u.loc, a[0], a[1], a[2], a[3]) : gl.uniform4f(u.loc, a[0], a[1], a[2], a[3]);
        }
      }
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
    },
  };
}
