// A gradient along a stroke (plan J3.2): the stroke's colour changes with the distance along its path, from the
// gradient's first stop at its start to its last at its end. Drawn as short pieces each of its own colour, kept to
// the runs a trim or dashes leave; shared by the canvas and the SVG export.

import { mixColor } from './color.ts';
import type { ColorSpace } from './types.ts';
import { pathLength } from './path.ts';
import type { PathValue } from './registry.ts';
import { pathPointAt } from './text-path.ts';
import type { Vec2 } from './types.ts';

/** a gradient's colour at `t` (0 to 1) */
export function stopColor(stops: [number, string][], t: number, space: ColorSpace = 'srgb'): string {
  if (!stops.length) return '#000000';
  const sorted = [...stops].sort((a, b) => a[0] - b[0]);
  if (t <= sorted[0][0]) return sorted[0][1];
  for (let k = 1; k < sorted.length; k++) {
    const [b, cb] = sorted[k], [a, ca] = sorted[k - 1];
    if (t <= b) return mixColor(ca, cb, b > a ? (t - a) / (b - a) : 1, space);
  }
  return sorted[sorted.length - 1][1];
}

/** the pieces of a path's main contour, `step` px long at most (400 at most), inside the runs, each with its colour */
export function alongPieces(pv: PathValue, stops: [number, string][], runs: [number, number][] | null, space: ColorSpace = 'srgb', step = 4): { a: Vec2; b: Vec2; color: string }[] {
  const main: PathValue = { ...pv, contours: undefined }, total = pathLength(main);
  if (!(total > 0)) return [];
  const n = Math.min(400, Math.max(8, Math.ceil(total / step))), out: { a: Vec2; b: Vec2; color: string }[] = [];
  for (const [r0, r1] of runs ?? [[0, 1]]) {
    const k0 = Math.floor(r0 * n), k1 = Math.ceil(r1 * n);
    for (let k = k0; k < k1; k++) {
      const u0 = Math.max(r0, k / n), u1 = Math.min(r1, (k + 1) / n);
      if (u1 <= u0) continue;
      out.push({ a: pathPointAt(main, u0 * total).p, b: pathPointAt(main, u1 * total).p, color: stopColor(stops, (u0 + u1) / 2, space) });
    }
  }
  return out;
}

export type WidthProfile = 'even' | 'start' | 'end' | 'both' | 'middle';
export const WIDTH_PROFILES: readonly WidthProfile[] = ['even', 'start', 'end', 'both', 'middle'];

/** a stroke's width at `u` (0 to 1 along it), as a share of its full width: thin at the start, the end, both ends or the middle */
export function profileAt(profile: WidthProfile, u: number, min: number): number {
  const m = Math.min(1, Math.max(0, min));
  const f = profile === 'start' ? u : profile === 'end' ? 1 - u : profile === 'both' ? Math.sin(Math.PI * u) : profile === 'middle' ? Math.abs(Math.cos(Math.PI * u)) : 1;
  return m + (1 - m) * f;
}

/**
 * A stroke whose width changes along the path (plan J3.3), as a shape to fill: each run's two sides, the width
 * given by the profile at each point (`min` the thinnest share of `width`), one closed contour per run.
 */
export function taperedStroke(pv: PathValue, width: number, profile: WidthProfile, min: number, runs: [number, number][] | null): PathValue | null {
  const main: PathValue = { ...pv, contours: undefined }, total = pathLength(main);
  if (!(total > 0) || !(width > 0)) return null;
  const n = Math.min(240, Math.max(16, Math.ceil(total / 3)));
  const shapes: PathValue[] = [];
  for (const [r0, r1] of runs ?? [[0, 1]]) {
    const steps = Math.max(2, Math.ceil((r1 - r0) * n)), left: Vec2[] = [], right: Vec2[] = [];
    for (let k = 0; k <= steps; k++) {
      const u = r0 + ((r1 - r0) * k) / steps, { p, angle } = pathPointAt(main, u * total);
      const w = (width * profileAt(profile, u, min)) / 2, nx = -Math.sin(angle), ny = Math.cos(angle);
      const r = (x: number) => Math.round(x * 100) / 100 + 0;
      left.push([r(p[0] + nx * w), r(p[1] + ny * w)]); right.push([r(p[0] - nx * w), r(p[1] - ny * w)]);
    }
    shapes.push({ v: [...left, ...right.reverse()], closed: true });
  }
  if (!shapes.length) return null;
  return { ...shapes[0], contours: shapes.slice(1) };
}
