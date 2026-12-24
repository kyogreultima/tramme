// Deterministic particles. Particle i is born at i / rate (layer time, after
// an optional pre-roll), draws its randomness from hash(i, seed), and moves
// along a closed-form path (initial velocity, gravity, linear drag), so a
// frame is a pure function of t: no simulation state, any frame in any order.

import { hash, mixColor, type NodeType, type Vec2 } from '@tramme/core';

interface ParticleProps {
  rate: number; life: number; lifeVar: number; duration: number; preroll: number;
  emitter: 'point' | 'line' | 'rect' | 'circle'; emitterSize: Vec2;
  direction: number; spread: number; speed: number; speedVar: number;
  gravity: Vec2; drag: number;
  size: number; sizeEnd: number; sizeVar: number;
  shape: 'circle' | 'square' | 'streak';
  color: string; colorEnd: string | null; opacity: number; fadeIn: number; fadeOut: number;
  spin: number; seed: number; max: number;
  /** particles emitted since the in point when the rate moves (its integral, PropDef.integral) */
  rateElapsed?: number;
}

/** what a particle takes from the emitter at its birth */
const AT_BIRTH = ['life', 'lifeVar', 'direction', 'spread', 'speed', 'speedVar', 'size', 'sizeEnd', 'sizeVar', 'opacity', 'spin'] as const;
type Birth = Pick<ParticleProps, (typeof AT_BIRTH)[number] | 'color' | 'colorEnd'>;
/** the most samples of the emitter's history read for one frame */
const MAX_SAMPLES = 400;

/**
 * The particles alive at layer time `now`, each with its index (its
 * randomness), its birth time and the emitter's settings at that moment.
 * Particle i is born when the count emitted reaches i: the integral of the
 * rate, so animating the rate never moves a particle already in flight; and
 * it keeps the speed, size, colour and direction it was born with. The
 * emitter is read back over the longest life (Host.valueAt); without that
 * the settings are the present ones and particle i is born at i / rate.
 */
function alive(p: ParticleProps, host: { t: number; layerIn?: number; fps?: number; valueAt?(prop: string, t: number): unknown }, now: number): { i: number; born: number; b: Birth }[] {
  const out: { i: number; born: number; b: Birth }[] = [];
  const present: Birth = Object.fromEntries([...AT_BIRTH, 'color', 'colorEnd'].map((k) => [k, p[k as keyof ParticleProps]])) as Birth;
  const valueAt = host.valueAt;
  if (!valueAt) {
    if (p.rate <= 0) return out;
    const maxLife = p.life * (1 + p.lifeVar);
    const last = Math.floor(Math.min(now, p.duration > 0 ? p.duration : Infinity) * p.rate);
    for (let i = Math.max(0, Math.floor((now - maxLife) * p.rate)); i <= last && out.length < p.max * 2; i++) out.push({ i, born: i / p.rate, b: present });
    return out;
  }
  const layerIn = host.layerIn ?? 0, comp = (tau: number) => tau - p.preroll + layerIn, fps = host.fps || 30;
  const num = (prop: string, tau: number, fallback: number) => { const v = Number(valueAt(prop, comp(tau))); return Number.isFinite(v) ? v : fallback; };
  const birthAt = (tau: number): Birth => {
    const b = { ...present } as Record<string, unknown>;
    for (const k of AT_BIRTH) b[k] = num(k, tau, p[k]);
    const c = valueAt('color', comp(tau)), e = valueAt('colorEnd', comp(tau));
    if (typeof c === 'string') b.color = c;
    b.colorEnd = typeof e === 'string' ? e : e === null ? null : p.colorEnd;
    return b as Birth;
  };
  // The count emitted by layer time τ, N(τ). The rate is read on a grid fixed in the layer's time (not
  // from now), so every frame counts the same births at the same times: a particle keeps its index.
  const moving = typeof p.rateElapsed === 'number';
  const step = 1 / (fps * 4);
  const rateAt = (tau: number) => Math.max(0, moving ? num('rate', Math.max(p.preroll, tau), p.rate) : p.rate);
  let N: (tau: number) => number, birthTime: (i: number, from: number, to: number) => number;
  if (!moving) {
    N = (tau) => p.rate * tau;
    birthTime = (i) => i / p.rate;
  } else {
    const k1 = Math.min(Math.floor(now / step), 200_000), counts = [0];
    let prev = rateAt(0);
    for (let k = 1; k <= k1; k++) { const r = rateAt(k * step); counts.push(counts[k - 1] + ((prev + r) / 2) * step); prev = r; }
    N = (tau) => {
      if (tau <= 0) return rateAt(0) * tau;
      const k = Math.min(k1, Math.floor(tau / step)), f = tau - k * step;
      return counts[k] + ((rateAt(k * step) + rateAt(tau)) / 2) * f;
    };
    birthTime = (i, from, to) => {
      // the count rises with time: the first instant it reaches i, by halving [from, to]
      let a = from, b = to;
      for (let n = 0; n < 40; n++) { const m = (a + b) / 2; if (N(m) >= i) b = m; else a = m; }
      return b;
    };
  }
  // the emitter's settings, read on a grid fixed in the layer's time, over the longest life it gives
  let span = p.life * (1 + p.lifeVar);
  const grid = (sp: number) => { let st = 1 / (fps * 2); while (sp / st > MAX_SAMPLES) st *= 2; return st; };
  const settings = new Map<number, Birth>();
  const settingsAt = (tau: number, st: number): Birth => {
    const k = Math.floor(tau / st), f = tau / st - k;
    const get = (j: number) => { let b = settings.get(j); if (!b) { b = birthAt(j * st); settings.set(j, b); } return b; };
    const A = get(k), B = f > 1e-9 ? get(k + 1) : A;
    if (A === B) return A;
    const b = { ...A } as Record<string, unknown>;
    for (const key of AT_BIRTH) b[key] = A[key] + (B[key] - A[key]) * f;
    if (A.color !== B.color) b.color = mixColor(A.color, B.color, f);
    return b as Birth;
  };
  const longest = birthAt(now);
  span = Math.max(span, longest.life * (1 + longest.lifeVar));
  const st = grid(span);
  const end = p.duration > 0 ? Math.min(now, p.duration) : now, start = now - span;
  // a still rate (particle i at i / rate) counts the particle born right now; a moving one counts those the count has passed, so a rate held at 0 emits none
  const first = Math.max(0, Math.ceil(N(start) - 1e-9)), last = moving ? Math.ceil(N(end) - 1e-9) - 1 : Math.floor(N(end) + 1e-9);
  for (let i = first; i <= last && out.length < p.max * 2; i++) {
    const born = birthTime(i, start, end);
    out.push({ i, born, b: settingsAt(born, st) });
  }
  return out;
}

const DEG = Math.PI / 180;

/** position along the closed-form path after tau seconds */
function travel(p0: number, v: number, g: number, k: number, tau: number): number {
  if (k <= 1e-6) return p0 + v * tau + 0.5 * g * tau * tau;
  const e = 1 - Math.exp(-k * tau);
  return p0 + (v * e) / k + g * (tau / k - e / (k * k));
}

/** the lowest and highest of cos (or sin, `phase` −π/2) over [a, b] radians */
function cosRange(a: number, b: number, phase = 0): [number, number] {
  const f = (x: number) => Math.cos(x + phase);
  let lo = Math.min(f(a), f(b)), hi = Math.max(f(a), f(b));
  if (b - a >= 2 * Math.PI) return [-1, 1];
  // the peaks and troughs inside the interval
  for (let k = Math.ceil((a + phase) / Math.PI); k * Math.PI <= b + phase; k++) { const v = k % 2 === 0 ? 1 : -1; lo = Math.min(lo, v); hi = Math.max(hi, v); }
  return [lo, hi];
}

/**
 * The box every particle stays in (local space): the emitter, the farthest
 * each axis can travel over the longest life (the extreme speeds and
 * directions the opening allows, gravity and drag, sampled along the way),
 * and the largest size; null when it is not finite.
 */
export function particleReach(p: ParticleProps): { x: number; y: number; w: number; h: number } | null {
  const maxLife = p.life * (1 + p.lifeVar), lo = p.speed * (1 - p.speedVar), hi = p.speed * (1 + p.speedVar);
  const from = (p.direction - p.spread / 2) * DEG, to = (p.direction + p.spread / 2) * DEG;
  const axis = (range: [number, number], g: number, half: number): [number, number] => {
    const vs = [range[0] * lo, range[0] * hi, range[1] * lo, range[1] * hi];
    const vmin = Math.min(...vs), vmax = Math.max(...vs);
    let a = 0, b = 0;
    for (let i = 0; i <= 64; i++) {
      const tau = (i / 64) * maxLife;
      for (const v of [vmin, vmax]) { const x = travel(0, v, g, p.drag, tau); a = Math.min(a, x); b = Math.max(b, x); }
    }
    return [a - half, b + half];
  };
  const [ew, eh] = p.emitterSize;
  const size = Math.max(p.size, p.sizeEnd) * (1 + p.sizeVar);
  const [x0, x1] = axis(cosRange(from, to), p.gravity[0], Math.abs(ew) / 2);
  const [y0, y1] = axis(cosRange(from, to, -Math.PI / 2), p.gravity[1], Math.abs(eh) / 2);
  // between samples a path bends a little further: 3 % and the particle's size
  const m = size + 0.03 * Math.max(x1 - x0, y1 - y0);
  const box = { x: x0 - m, y: y0 - m, w: x1 - x0 + 2 * m, h: y1 - y0 + 2 * m };
  return [box.x, box.y, box.w, box.h].every(Number.isFinite) ? box : null;
}

export const particles: NodeType<ParticleProps> = {
  type: 'particles', title: 'Particles', category: 'Generative',
  description: 'deterministic emitter: each frame is a pure function of time',
  props: {
    rate: { type: 'number', default: 40, min: 0, step: 1, label: 'Rate (per s)', group: 'Emission', integral: 'rateElapsed' },
    life: { type: 'number', default: 1.6, min: 0.01, step: 0.05, unit: 's', label: 'Lifetime', group: 'Emission' },
    lifeVar: { type: 'number', default: 0.3, min: 0, max: 1, step: 0.05, label: 'Life variation', group: 'Emission' },
    duration: { type: 'number', default: 0, min: 0, step: 0.1, unit: 's', label: "Emission duration", description: '0: endless', group: 'Emission' },
    preroll: { type: 'number', default: 0, min: 0, step: 0.1, unit: 's', label: 'Pre-roll', description: 'particles already present at the in point', group: 'Emission' },
    emitter: { type: 'enum', default: 'point', options: ['point', 'line', 'rect', 'circle'], label: 'Emitter', group: 'Emission' },
    emitterSize: { type: 'vec2', default: [0, 0], unit: 'px', label: "Emitter size", group: 'Emission' },
    direction: { type: 'number', default: -90, step: 1, unit: 'deg', label: 'Direction', group: 'Motion' },
    spread: { type: 'number', default: 40, min: 0, max: 360, step: 1, unit: 'deg', label: 'Opening', group: 'Motion' },
    speed: { type: 'number', default: 420, min: 0, step: 5, unit: 'px', label: 'Speed (px/s)', group: 'Motion' },
    speedVar: { type: 'number', default: 0.35, min: 0, max: 1, step: 0.05, label: 'Speed variation', group: 'Motion' },
    gravity: { type: 'vec2', default: [0, 520], unit: 'px', label: 'Gravity (px/s²)', group: 'Motion' },
    drag: { type: 'number', default: 0.6, min: 0, step: 0.05, label: 'Drag', group: 'Motion' },
    spin: { type: 'number', default: 0, step: 5, unit: 'deg', label: 'Rotation (°/s)', group: 'Motion' },
    size: { type: 'number', default: 14, min: 0, step: 0.5, unit: 'px', label: 'Size', group: 'Appearance' },
    sizeEnd: { type: 'number', default: 0, min: 0, step: 0.5, unit: 'px', label: 'End size', group: 'Appearance' },
    sizeVar: { type: 'number', default: 0.4, min: 0, max: 1, step: 0.05, label: 'Size variation', group: 'Appearance' },
    shape: { type: 'enum', default: 'circle', options: ['circle', 'square', 'streak'], label: 'Shape', group: 'Appearance' },
    color: { type: 'color', default: '#FFFFFF', label: 'Color', group: 'Appearance' },
    colorEnd: { type: 'color', default: null, nullable: true, label: 'End color', group: 'Appearance' },
    opacity: { type: 'number', default: 1, min: 0, max: 1, step: 0.01, label: 'Opacity', group: 'Appearance' },
    fadeIn: { type: 'number', default: 0.08, min: 0, step: 0.01, unit: 's', label: 'Reveal', group: 'Appearance' },
    fadeOut: { type: 'number', default: 0.35, min: 0, max: 1, step: 0.05, label: 'Fade out (share of life)', group: 'Appearance' },
    seed: { type: 'number', default: 1, step: 1, label: 'Seed', animatable: false, group: 'Emission' },
    max: { type: 'number', default: 4000, min: 1, step: 100, label: 'Max particles', animatable: false, group: 'Emission' },
  },
  bounds: (p) => ({ x: -Math.max(40, p.emitterSize[0] / 2), y: -Math.max(40, p.emitterSize[1] / 2), w: Math.max(80, p.emitterSize[0]), h: Math.max(80, p.emitterSize[1]) }),
  // where its particles can be, over their longest life: effects (a glow) run over all of it, the selection keeps the emitter
  inkBounds: (p) => particleReach(p),
  render: {
    canvas2d(ctx, p, host) {
      const now = host.t - (host.layerIn ?? 0) + p.preroll;
      if (now < 0) return;
      const seed = (p.seed | 0) * 7919;
      const rnd = (i: number, k: number) => hash(i * 97 + k * 7 + seed);
      let drawn = 0;
      for (const { i, born, b } of alive(p, host, now)) {
        if (drawn >= p.max) break;
        const life = b.life * (1 + b.lifeVar * (rnd(i, 1) * 2 - 1));
        const tau = now - born;
        if (tau < 0 || tau >= life) continue;
        const k = tau / life;
        // emitter offset
        let ox = 0, oy = 0;
        const [ew, eh] = p.emitterSize;
        if (p.emitter === 'line') ox = (rnd(i, 2) - 0.5) * ew;
        else if (p.emitter === 'rect') { ox = (rnd(i, 2) - 0.5) * ew; oy = (rnd(i, 3) - 0.5) * eh; }
        else if (p.emitter === 'circle') { const a = rnd(i, 2) * Math.PI * 2, r = Math.sqrt(rnd(i, 3)); ox = Math.cos(a) * r * ew / 2; oy = Math.sin(a) * r * eh / 2; }
        const dir = (b.direction + (rnd(i, 4) - 0.5) * b.spread) * DEG;
        const sp = b.speed * (1 + b.speedVar * (rnd(i, 5) * 2 - 1));
        const vx = Math.cos(dir) * sp, vy = Math.sin(dir) * sp;
        const x = travel(ox, vx, p.gravity[0], p.drag, tau), y = travel(oy, vy, p.gravity[1], p.drag, tau);
        const s = (b.size + (b.sizeEnd - b.size) * k) * (1 + b.sizeVar * (rnd(i, 6) * 2 - 1));
        if (s <= 0.05) continue;
        let a = b.opacity;
        if (p.fadeIn > 0) a *= Math.min(1, tau / p.fadeIn);
        if (p.fadeOut > 0 && k > 1 - p.fadeOut) a *= (1 - k) / p.fadeOut;
        if (a <= 0.002) continue;
        ctx.globalAlpha = a;
        ctx.fillStyle = b.colorEnd ? mixColor(b.color, b.colorEnd, k) : b.color;
        if (p.shape === 'circle') { ctx.beginPath(); ctx.arc(x, y, s / 2, 0, Math.PI * 2); ctx.fill(); }
        else if (p.shape === 'square') {
          const rot = (b.spin * tau + rnd(i, 7) * 360) * DEG;
          ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.fillRect(-s / 2, -s / 2, s, s); ctx.restore();
        } else {
          // a streak along the velocity, as long as a twentieth of a second of travel
          const dt = 1 / 20, x2 = travel(ox, vx, p.gravity[0], p.drag, Math.max(0, tau - dt)), y2 = travel(oy, vy, p.gravity[1], p.drag, Math.max(0, tau - dt));
          ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = s / 2; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(x2, y2); ctx.lineTo(x, y); ctx.stroke();
        }
        drawn++;
      }
    },
  },
};

