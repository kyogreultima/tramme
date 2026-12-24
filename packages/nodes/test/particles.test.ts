// Where particles can go (plan B13): every particle drawn, at any instant, stays inside the box
// the node gives for its ink, so a glow or a blur on the layer runs over all of them.

import { describe, expect, it } from 'vitest';
import { particles, particleReach } from '../src/particles.ts';

/** a context that only notes where each particle lands, with its size */
function recorder() {
  const marks: { x: number; y: number; r: number }[] = [];
  let at = { x: 0, y: 0 };
  const ctx = {
    globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt',
    beginPath() {}, fill() {}, stroke() {}, save() {}, restore() {}, rotate() {},
    arc(x: number, y: number, r: number) { marks.push({ x, y, r }); },
    translate(x: number, y: number) { at = { x, y }; },
    fillRect(_x: number, _y: number, s: number) { marks.push({ x: at.x, y: at.y, r: Math.abs(s) * Math.SQRT1_2 }); },
    moveTo(x: number, y: number) { marks.push({ x, y, r: 0 }); },
    lineTo(x: number, y: number) { marks.push({ x, y, r: 0 }); },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, marks };
}
function rng(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }

describe('particles', () => {
  it('stay inside their ink box, whatever the settings', () => {
    const r = rng(3), defaults = Object.fromEntries(Object.entries(particles.props).map(([k, d]) => [k, d.default]));
    for (let n = 0; n < 60; n++) {
      const p = {
        ...defaults,
        rate: 20 + r() * 200, life: 0.3 + r() * 3, lifeVar: r() * 0.8, direction: r() * 360 - 180, spread: r() * 360,
        speed: r() * 900, speedVar: r(), gravity: [(r() - 0.5) * 1500, (r() - 0.5) * 1500], drag: r() * 2,
        size: 2 + r() * 40, sizeEnd: r() * 40, sizeVar: r(), emitter: ['point', 'line', 'rect', 'circle'][Math.floor(r() * 4)],
        emitterSize: [r() * 400, r() * 300], shape: ['circle', 'square', 'streak'][Math.floor(r() * 3)], seed: n,
      } as never;
      const box = particleReach(p)!;
      for (const t of [0.2, 0.9, 1.7, 3.1]) {
        const { ctx, marks } = recorder();
        particles.render.canvas2d!(ctx, p, { t, layerIn: 0 } as never);
        for (const m of marks) {
          expect(m.x - m.r, `case ${n} at ${t}`).toBeGreaterThanOrEqual(box.x);
          expect(m.x + m.r).toBeLessThanOrEqual(box.x + box.w);
          expect(m.y - m.r).toBeGreaterThanOrEqual(box.y);
          expect(m.y + m.r).toBeLessThanOrEqual(box.y + box.h);
        }
      }
    }
  });

  it('keep the emitter as the selection box', () => {
    const defaults = Object.fromEntries(Object.entries(particles.props).map(([k, d]) => [k, d.default])) as never;
    expect(particles.bounds!(defaults, {} as never)).toEqual({ x: -40, y: -40, w: 80, h: 80 });
    expect(particles.inkBounds!(defaults, {} as never)!.h).toBeGreaterThan(200);
  });

  /** a still emitter along a line: particle i stays where it is born (speed 0), so its place names it */
  const still = (rate: (t: number) => number, t: number) => {
    const defaults = Object.fromEntries(Object.entries(particles.props).map(([k, d]) => [k, d.default]));
    const p = { ...defaults, emitter: 'line', emitterSize: [1000, 0], speed: 0, gravity: [0, 0], drag: 0, life: 5, lifeVar: 0, fadeIn: 0, fadeOut: 0, size: 4, sizeVar: 0, sizeEnd: 4 } as Record<string, unknown>;
    // its count emitted, the rate integrated finely, as the evaluator does
    let n = 0;
    for (let k = 0; k < 2000; k++) n += rate(((k + 0.5) / 2000) * t) * (t / 2000);
    p.rate = rate(t); p.rateElapsed = n;
    const host = { t, layerIn: 0, fps: 30, valueAt: (prop: string, at: number) => (prop === 'rate' ? rate(Math.max(0, at)) : p[prop]) };
    const { ctx, marks } = recorder();
    particles.render.canvas2d!(ctx, p as never, host as never);
    return new Set(marks.map((m) => m.x.toFixed(6)));
  };

  it('do not move when the rate is animated', () => {
    // 20 per second, then 200 from t = 1 (a ramp over one frame)
    const rate = (t: number) => (t < 1 ? 20 : t < 1 + 1 / 30 ? 20 + 180 * (t - 1) * 30 : 200);
    for (const t of [1.0, 1.02, 1.1, 1.5]) {
      const before = still(rate, t), after = still(rate, t + 1 / 30);
      for (const x of before) expect(after.has(x), `a particle moved between ${t} and ${t + 1 / 30} s`).toBe(true);
      expect(after.size).toBeGreaterThanOrEqual(before.size);
    }
    // and falling: 200 a second, then 20 (they used to vanish by the hundred)
    const falling = (t: number) => (t < 1 ? 200 : 20);
    for (const t of [0.98, 1.2]) {
      const before = still(falling, t), after = still(falling, t + 1 / 30);
      for (const x of before) expect(after.has(x), `a particle went between ${t} and ${t + 1 / 30} s`).toBe(true);
    }
  });

  it('take a burst: 0, then 500 a second for three frames, then 0', () => {
    const rate = (t: number) => (t >= 1 && t < 1.1 ? 500 : 0);
    expect(still(rate, 0.9).size).toBe(0);
    const after = still(rate, 1.2);
    expect(after.size).toBeGreaterThan(40);
    expect(after.size).toBeLessThan(60);
    // and they stay, each where it was
    for (const x of after) expect(still(rate, 1.5).has(x)).toBe(true);
  });
});
