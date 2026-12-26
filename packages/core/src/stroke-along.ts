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
