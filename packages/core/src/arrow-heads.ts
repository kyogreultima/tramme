// Arrow heads (plan J1, J3.2): the heads an arrow, or any open path, ends with, as more contours of its path, so
// they are drawn and exported with it. Shared by the shape nodes and the exports.

import type { PathValue } from './registry.ts';
import { roundCorners } from './corners.ts';
import type { Vec2 } from './types.ts';

export type ArrowHead = 'none' | 'open' | 'triangle' | 'circle' | 'bar';
export const ARROW_HEADS: readonly ArrowHead[] = ['none', 'open', 'triangle', 'circle', 'bar'];

const rad = (deg: number) => ((deg - 90) * Math.PI) / 180;
const r3 = (x: number) => Math.round(x * 1000) / 1000 + 0;
const pt = (p: Vec2): Vec2 => [r3(p[0]), r3(p[1])];

/** an elliptic arc from `a0` to `a1` (degrees, clockwise from the top), as cubic curves of a quarter turn at most */
export function arcPoints(rx: number, ry: number, a0: number, a1: number, cx = 0, cy = 0): { v: Vec2[]; i: Vec2[]; o: Vec2[] } {
  const turn = a1 - a0, n = Math.max(1, Math.ceil(Math.abs(turn) / 90 - 1e-9)), step = turn / n;
  const h = (4 / 3) * Math.tan((Math.abs(step) * Math.PI) / 180 / 4) * Math.sign(step);
  const at = (deg: number): Vec2 => [cx + rx * Math.cos(rad(deg)), cy + ry * Math.sin(rad(deg))];
  const tan = (deg: number): Vec2 => [-rx * Math.sin(rad(deg)), ry * Math.cos(rad(deg))];
  const v: Vec2[] = [], i: Vec2[] = [], o: Vec2[] = [];
  for (let k = 0; k <= n; k++) {
    const deg = a0 + step * k, t = tan(deg);
    v.push(pt(at(deg)));
    i.push(k === 0 ? [0, 0] : pt([-t[0] * h, -t[1] * h]));
    o.push(k === n ? [0, 0] : pt([t[0] * h, t[1] * h]));
  }
  return { v, i, o };
}

/** a closed run whose last point repeats its first: the repeat left out, its incoming tangent kept on the first */
export function trimLast(p: { v: Vec2[]; i: Vec2[]; o: Vec2[] }) {
  const n = p.v.length - 1;
  return { v: p.v.slice(0, n), i: [p.i[n], ...p.i.slice(1, n)], o: p.o.slice(0, n) };
}

/** an ellipse of this size, centred, as a closed path from its top, clockwise */
export const ellipseOutline = ([w, h]: Vec2): PathValue => ({ ...trimLast(arcPoints(Math.abs(w) / 2, Math.abs(h) / 2, 0, 360)), closed: true });

/** an arrow's head at `tip`, pointing along `dir`, `size` px long */
export function arrowHead(tip: Vec2, dir: Vec2, head: ArrowHead, size: number): PathValue | null {
  if (head === 'none' || !(size > 0)) return null;
  const len = Math.hypot(dir[0], dir[1]) || 1, ux = dir[0] / len, uy = dir[1] / len, nx = -uy, ny = ux;
  const back = (k: number, side: number): Vec2 => pt([tip[0] - ux * size * k + nx * size * side, tip[1] - uy * size * k + ny * size * side]);
  if (head === 'open') return { v: [back(1, 0.6), pt(tip), back(1, -0.6)], closed: false };
  if (head === 'triangle') return { v: [pt(tip), back(1, 0.6), back(1, -0.6)], closed: true };
  if (head === 'bar') return { v: [back(0, 0.6), back(0, -0.6)], closed: false };
  const r = size / 2, c = back(0.5, 0);
  return { ...trimLast(arcPoints(r, r, 0, 360, c[0], c[1])), closed: true };
}

/** an open path with heads at its start and its end, as more contours, each pointing along the path's end there */
export function withHeads(line: PathValue, start: ArrowHead, end: ArrowHead, size: number): PathValue {
  const n = line.v?.length ?? 0;
  if (n < 2 || line.closed || (start === 'none' && end === 'none')) return line;
  // each end's direction: along the last bit of the line (its tangent when it curves)
  const dirAt = (k: 0 | 1): Vec2 => {
    if (k === 1) { const t = line.i?.[n - 1]; const from = t && (t[0] || t[1]) ? [line.v[n - 1][0] + t[0], line.v[n - 1][1] + t[1]] : line.v[n - 2]; return [line.v[n - 1][0] - from[0], line.v[n - 1][1] - from[1]]; }
    const t = line.o?.[0]; const to = t && (t[0] || t[1]) ? [line.v[0][0] + t[0], line.v[0][1] + t[1]] : line.v[1]; return [line.v[0][0] - to[0], line.v[0][1] - to[1]];
  };
  const heads = [arrowHead(line.v[0], dirAt(0), start, size), arrowHead(line.v[n - 1], dirAt(1), end, size)].filter((x): x is PathValue => !!x);
  return { ...line, contours: [...(line.contours ?? []), ...heads] };
}

/** a `shape.path` as it is drawn: its sharp points rounded by its corner (plan J2), then its heads (plan J3.2) */
export function drawnPathOf(p: { path: PathValue; corner?: number; startHead?: ArrowHead; endHead?: ArrowHead; headSize?: number }): PathValue {
  const rounded = (p.corner ?? 0) > 0 ? roundCorners(p.path, p.corner!) : p.path;
  return withHeads(rounded, p.startHead ?? 'none', p.endHead ?? 'none', p.headSize ?? 0);
}
