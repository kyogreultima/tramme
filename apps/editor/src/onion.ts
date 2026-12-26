// The onion skin of any animated layer (plan L11): the layer's outline a few frames before and after the playhead,
// fainter further away, and the trace its centre follows through them.

export interface OnionSettings { before: number; after: number; step: number; opacity: number }
export const ONION_DEFAULT: OnionSettings = { before: 2, after: 2, step: 2, opacity: 0.5 };

/** the times of the ghosts around `now`: `step` frames apart, inside the layer's [from, to), each with its side and its opacity */
export function onionTimes(now: number, fps: number, o: OnionSettings, from = 0, to = Infinity): { t: number; side: -1 | 1; opacity: number }[] {
  const out: { t: number; side: -1 | 1; opacity: number }[] = [], dt = Math.max(1, Math.round(o.step)) / fps;
  for (const [side, n] of [[-1, o.before], [1, o.after]] as const) {
    for (let i = 1; i <= Math.max(0, Math.round(n)); i++) {
      const t = +(now + side * i * dt).toFixed(6);
      if (t < from - 1e-9 || t >= to) break;
      out.push({ t, side, opacity: +(o.opacity * (1 - (i - 1) / Math.max(1, Math.round(n)))).toFixed(3) });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

/** the corners of a box [x, y, w, h] through a matrix (a, b, c, d, e, f), as SVG points */
export function boxPoints(m: { a: number; b: number; c: number; d: number; e: number; f: number }, r: { x: number; y: number; w: number; h: number }): [number, number][] {
  return ([[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]] as [number, number][]).map(([x, y]) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]);
}
