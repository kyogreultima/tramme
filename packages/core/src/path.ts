// Editing a path value by hand: moving a vertex, setting a tangent, adding
// and removing vertices. Everything is pure and rounded to a tenth; tangents
// stay relative to their vertex, as the format stores them.

import type { PathValue } from './registry.ts';
import type { Vec2 } from './types.ts';

const r1 = (n: number) => Math.round(n * 10) / 10;

/** the path with vertex i moved by d; its tangents follow, they are relative to it */
export function movePathVertex(p: PathValue, i: number, d: Vec2): PathValue {
  return { ...p, v: p.v.map((q, k) => (k === i ? [r1(q[0] + d[0]), r1(q[1] + d[1])] : q)) };
}

/**
 * Vertex i's in or out tangent set to a new relative offset. Aligned keeps
 * the two tangents mirrored: the opposite one points the other way, as long
 * as the dragged one.
 */
export function setPathTangent(p: PathValue, i: number, which: 'i' | 'o', t: Vec2, aligned = false): PathValue {
  const key = which === 'i' ? 'i' : 'o';
  const other = which === 'i' ? 'o' : 'i';
  const list = [...(p[key] ?? [])];
  while (list.length < p.v.length) list.push([0, 0]);
  list[i] = [r1(t[0]), r1(t[1])];
  const next: PathValue = { ...p, [key]: list };
  if (aligned) {
    const olist = [...(p[other] ?? [])];
    while (olist.length < p.v.length) olist.push([0, 0]);
    olist[i] = [-r1(t[0]), -r1(t[1])];
    next[other] = olist;
  }
  return next;
}

/** the path without vertex i and its tangents; the last vertex removed leaves an empty path */
export function removePathVertex(p: PathValue, i: number): PathValue {
  if (p.v.length < 2) return { v: [] };
  const cut = <T,>(a: T[] | undefined) => (a ? a.filter((_, k) => k !== i) : undefined);
  return { ...p, v: p.v.filter((_, k) => k !== i), i: cut(p.i), o: cut(p.o) };
}

/** the cubic of segment a → b, its control points absolute */
const segment = (p: PathValue, a: number, b: number): [Vec2, Vec2, Vec2, Vec2] => {
  const A = p.v[a], B = p.v[b], o = p.o?.[a] ?? [0, 0], i = p.i?.[b] ?? [0, 0];
  return [A, [A[0] + o[0], A[1] + o[1]], [B[0] + i[0], B[1] + i[1]], B];
};

/**
 * The exact box of a path: each cubic's extrema (the roots of its
 * derivative), not only its points, so an arc keeps its top. With a stroke:
 * half its width all round, the corners of square caps at the open ends,
 * and the tips of mitred corners (as the canvas draws them, a tip longer
 * than `miterLimit` half-widths cut to a bevel). Null for a path without
 * points.
 */
export function pathBounds(pv: PathValue, stroke?: { width: number; join?: CanvasLineJoin; cap?: CanvasLineCap; miterLimit?: number }): { x: number; y: number; w: number; h: number } | null {
  // several contours (plan I7): the box around all of them
  if (pv.contours?.length) {
    const boxes = [{ ...pv, contours: undefined }, ...pv.contours].map((c) => pathBounds(c, stroke)).filter((b): b is NonNullable<typeof b> => !!b);
    if (!boxes.length) return null;
    const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y)), x1 = Math.max(...boxes.map((b) => b.x + b.w)), y1 = Math.max(...boxes.map((b) => b.y + b.h));
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  const n = pv.v.length;
  if (!n) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x: number, y: number) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
  for (const [x, y] of pv.v) add(x, y);
  const count = n < 2 ? 0 : pv.closed ? n : n - 1;
  for (let s = 0; s < count; s++) {
    const [P0, P1, P2, P3] = segment(pv, s, (s + 1) % n);
    const at = (u: number): Vec2 => { const w = 1 - u; return [0, 1].map((k) => w * w * w * P0[k] + 3 * w * w * u * P1[k] + 3 * w * u * u * P2[k] + u * u * u * P3[k]) as Vec2; };
    for (const k of [0, 1]) {
      // B'(u) / 3 = a u² + b u + c
      const a = -P0[k] + 3 * P1[k] - 3 * P2[k] + P3[k], b = 2 * (P0[k] - 2 * P1[k] + P2[k]), c = P1[k] - P0[k];
      const roots: number[] = [];
      if (Math.abs(a) < 1e-12) { if (Math.abs(b) > 1e-12) roots.push(-c / b); }
      else { const d = b * b - 4 * a * c; if (d >= 0) { const r = Math.sqrt(d); roots.push((-b + r) / (2 * a), (-b - r) / (2 * a)); } }
      for (const u of roots) if (u > 0 && u < 1) { const p = at(u); add(p[0], p[1]); }
    }
  }
  const half = stroke && stroke.width > 0 ? stroke.width / 2 : 0;
  if (!half) return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  let pad = half;
  // the direction a segment leaves a point (its tangent, or towards the next distinct control point)
  const leaving = (s: number, from: 'start' | 'end'): Vec2 | null => {
    const [P0, P1, P2, P3] = segment(pv, s, (s + 1) % n);
    const pts = from === 'start' ? [P0, P1, P2, P3] : [P3, P2, P1, P0];
    for (let j = 1; j < 4; j++) { const dx = pts[j][0] - pts[0][0], dy = pts[j][1] - pts[0][1], l = Math.hypot(dx, dy); if (l > 1e-9) return [dx / l, dy / l]; }
    return null;
  };
  if (!pv.closed && stroke!.cap === 'square') pad = Math.max(pad, half * Math.SQRT2);
  if ((stroke!.join ?? 'miter') === 'miter' && count > 0) {
    const limit = stroke!.miterLimit ?? 10;
    for (let k = 0; k < n; k++) {
      // a corner: the segment coming in and the one going out
      const into = k > 0 ? k - 1 : pv.closed ? n - 1 : -1, out = k < count ? k : -1;
      if (into < 0 || out < 0 || into >= count) continue;
      const a = leaving(into, 'end'), b = leaving(out, 'start');
      if (!a || !b) continue;
      // the angle between the two sides at the corner; the tip lies half-width / sin(θ/2) out along its bisector
      const cos = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1])), sinHalf = Math.sqrt((1 - cos) / 2);
      if (sinHalf < 1e-6 || 1 / sinHalf > limit) continue;
      const bx = -(a[0] + b[0]), by = -(a[1] + b[1]), bl = Math.hypot(bx, by);
      if (bl < 1e-9) continue;
      const tip = half / sinHalf, [vx, vy] = pv.v[k];
      add(vx + (bx / bl) * tip, vy + (by / bl) * tip);
    }
  }
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
}

/** where q lands on the path: the segment and the progress along it, by sampling; null when there is no segment */
export function nearestOnPath(p: PathValue, q: Vec2, steps = 40): { seg: number; u: number } | null {
  const n = p.v.length;
  if (n < 2) return null;
  const last = p.closed ? n : n - 1;
  let best: { seg: number; u: number; d: number } | null = null;
  for (let s = 0; s < last; s++) {
    const b = (s + 1) % n;
    const [P0, P1, P2, P3] = segment(p, s, b);
    for (let k = 0; k <= steps; k++) {
      const u = k / steps, w = 1 - u;
      const x = w * w * w * P0[0] + 3 * w * w * u * P1[0] + 3 * w * u * u * P2[0] + u * u * u * P3[0];
      const y = w * w * w * P0[1] + 3 * w * w * u * P1[1] + 3 * w * u * u * P2[1] + u * u * u * P3[1];
      const d = (x - q[0]) ** 2 + (y - q[1]) ** 2;
      if (!best || d < best.d) best = { seg: s, u, d };
    }
  }
  return best ? { seg: best.seg, u: best.u } : null;
}

/** the path as an SVG d string: straight segments where both tangents are zero, cubic curves elsewhere */
export function pathD(pv: PathValue): string {
  const n = pv.v.length;
  if (!n) return '';
  const zero = [0, 0];
  let d = `M${pv.v[0][0]},${pv.v[0][1]}`;
  const seg = (a: number, b: number) => {
    const o = pv.o?.[a] ?? zero, i = pv.i?.[b] ?? zero;
    const [ax, ay] = pv.v[a], [bx, by] = pv.v[b];
    if (!o[0] && !o[1] && !i[0] && !i[1]) d += `L${bx},${by}`;
    else d += `C${ax + o[0]},${ay + o[1]} ${bx + i[0]},${by + i[1]} ${bx},${by}`;
  };
  for (let k = 0; k < n - 1; k++) seg(k, k + 1);
  if (pv.closed) { if (n > 1) seg(n - 1, 0); d += 'Z'; }
  // its other contours, in the same shape (plan I7)
  for (const c of pv.contours ?? []) d += pathD(c);
  return d;
}

/** the path flattened into a chain of points, every segment cut into `steps` runs */
export function flattenPath(pv: PathValue, steps = 24): Vec2[] {
  const n = pv.v.length;
  if (n < 2) return pv.v.slice();
  const pts: Vec2[] = [];
  const push = (p: Vec2) => { const last = pts[pts.length - 1]; if (!last || last[0] !== p[0] || last[1] !== p[1]) pts.push(p); };
  const count = pv.closed ? n : n - 1;
  for (let s = 0; s < count; s++) {
    const b = (s + 1) % n;
    const [P0, P1, P2, P3] = segment(pv, s, b);
    for (let k = s === 0 ? 0 : 1; k <= steps; k++) {
      const u = k / steps, w = 1 - u;
      push([w * w * w * P0[0] + 3 * w * w * u * P1[0] + 3 * w * u * u * P2[0] + u * u * u * P3[0], w * w * w * P0[1] + 3 * w * w * u * P1[1] + 3 * w * u * u * P2[1] + u * u * u * P3[1]]);
    }
  }
  return pts;
}

const flattenCache = new WeakMap<PathValue, Map<number, { pts: Vec2[]; runs: number[]; total: number }>>();

/** the path's cumulative run lengths, from its flattened form (cached per path value and fineness) */
export function pathRuns(pv: PathValue, steps = 24): { pts: Vec2[]; runs: number[]; total: number } {
  let bySteps = flattenCache.get(pv);
  const hit = bySteps?.get(steps);
  if (hit) return hit;
  const pts = flattenPath(pv, steps);
  const runs: number[] = [];
  let total = 0;
  for (let k = 1; k < pts.length; k++) {
    const run = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
    runs.push(run);
    total += run;
  }
  const out = { pts, runs, total };
  if (!bySteps) flattenCache.set(pv, (bySteps = new Map()));
  bySteps.set(steps, out);
  return out;
}

/** the path's length, by the flattened form */
export function pathLength(pv: PathValue, steps = 24): number {
  return pathRuns(pv, steps).total;
}

// ── trim: the stroke that draws itself ───────────────────────

/** the trim of a stroke, as fractions of the path's length */
export interface TrimProps { trimStart: number; trimEnd: number; trimOffset: number }

/** whether a trim leaves anything out (the defaults draw the whole stroke) */
export const isTrimmed = (p: Partial<TrimProps>): boolean =>
  (p.trimStart ?? 0) !== 0 || (p.trimEnd ?? 1) !== 1 || (p.trimOffset ?? 0) !== 0;

/**
 * The trimmed windows of a path, as fractions of its length, by Lottie's
 * rule (lottie-web's trim): start and end clamped to 0..1 and swapped when
 * the end comes before the start, the window then shifted by offset and
 * wrapped past the path's end. Null when the whole stroke shows; an empty
 * list when start meets end and nothing shows; otherwise one run [a, b] or
 * the two of a window that crosses the path's end.
 */
export function trimRuns(p: TrimProps): [number, number][] | null {
  const mod = (x: number) => ((x % 1) + 1) % 1;
  const r9 = (x: number) => Math.round(x * 1e9) / 1e9;
  const clamp = (x: number, d: number) => (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : d);
  let s = clamp(p.trimStart, 0), e = clamp(p.trimEnd, 1);
  if (e < s) [s, e] = [e, s];
  const off = mod(Number.isFinite(p.trimOffset) ? p.trimOffset : 0);
  const len = e - s;
  if (len >= 1) return null; // the whole outline: the whole stroke shows
  if (len === 0) return []; // start meets end: nothing shows
  const a = r9(mod(s + off)), end = a + len;
  return end <= 1 ? [[a, r9(end)]] : [[a, 1], [0, r9(end - 1)]];
}

/** the path with a vertex splitting segment seg at u (de Casteljau): each half keeps its ends' tangents */
export function insertPathVertex(p: PathValue, seg: number, u: number): PathValue {
  const n = p.v.length;
  if (!n) return p;
  const b = (seg + 1) % n;
  const [P0, P1, P2, P3] = segment(p, seg, b);
  const mix = (a: Vec2, c: Vec2): Vec2 => [a[0] + (c[0] - a[0]) * u, a[1] + (c[1] - a[1]) * u];
  const P01 = mix(P0, P1), P12 = mix(P1, P2), P23 = mix(P2, P3);
  const P012 = mix(P01, P12), P123 = mix(P12, P23);
  const V = mix(P012, P123);
  const rel = (from: Vec2, t: Vec2): Vec2 => [r1(t[0] - from[0]), r1(t[1] - from[1])];
  // the new vertex sits at seg+1; on a closed path the last segment's far end is vertex 0, which does not move
  const shift = (list: Vec2[], at: number) => [...list.slice(0, at), [0, 0] as Vec2, ...list.slice(at)];
  const v = shift(p.v, seg + 1).map((q, k) => (k === seg + 1 ? [r1(V[0]), r1(V[1])] as Vec2 : q));
  const wrap = seg === n - 1;
  let i: Vec2[] | undefined, o: Vec2[] | undefined;
  if (p.i || p.o) {
    i = p.i ? (wrap ? [...p.i, [0, 0]] : shift(p.i, seg + 1)) : undefined;
    o = p.o ? (wrap ? [...p.o, [0, 0]] : shift(p.o, seg + 1)) : undefined;
    if (i) {
      // the far end's in tangent is cut back to where the split leaves it
      i[wrap ? 0 : b + 1] = rel(v[wrap ? 0 : b + 1], P23);
      i[seg + 1] = rel(V, P012);
    }
    if (o) {
      o[seg] = rel(v[seg], P01);
      o[seg + 1] = rel(V, P123);
    }
  }
  return { ...p, v, i, o };
}

/** Split every original segment equally with de Casteljau, preserving its cubic outline. */
export function subdividePath(path: PathValue, n: number): PathValue {
  const parts = Math.max(1, Math.min(17, Math.floor(n)));
  if (parts === 1 || path.v.length < 2) return path;
  let out = path;
  const count = path.closed ? path.v.length : path.v.length - 1;
  for (let s = 0; s < count; s++) {
    for (let k = 1; k < parts; k++) out = insertPathVertex(out, s * parts + k - 1, 1 / (parts - k + 1));
  }
  return out;
}

/** a stroke's dashes and where it is drawn (plan J3.1); a dash of 0 draws it whole */
export interface StrokeStyleProps { dash?: number; dashGap?: number; dashOffset?: number; strokeAlign?: 'center' | 'inside' | 'outside'; stroke2?: import('./registry.ts').Paint; stroke2Width?: number; strokeAlong?: boolean; widthProfile?: import('./stroke-along.ts').WidthProfile; widthMin?: number; strokeFixed?: boolean }

/** whether a stroke is dashed */
export const isDashed = (p: StrokeStyleProps): boolean => (p.dash ?? 0) > 0;

/**
 * The runs a dashed stroke draws, as fractions of a path `total` px long: dashes `dash` px long, `gap` apart,
 * the pattern moved forward by `offset` px (keyframed, it marches), kept to the trim's runs when there are some.
 * Null when there are too many dashes to list (the caller then dashes as usual and leaves the trim out).
 */
export function dashRuns(total: number, dash: number, gap: number, offset: number, trim: [number, number][] | null): [number, number][] | null {
  if (!(total > 0) || !(dash > 0)) return trim ?? [[0, 1]];
  const period = (dash + Math.max(0, gap)) / total, on = dash / total;
  if (1 / period > 4000) return null;
  const windows = trim ?? [[0, 1]], out: [number, number][] = [];
  // the first dash that reaches 0: the pattern moved forward by the offset
  let at = ((((offset / total) % period) + period) % period) - period;
  for (; at < 1; at += period) {
    for (const [a, b] of windows) {
      const x = Math.max(a, at), y = Math.min(b, at + on);
      if (y > x) out.push([x, y]);
    }
  }
  return out.sort((p, q) => p[0] - q[0]);
}

/** runs along a path (fractions from 0 to 1) as a dash pattern that starts drawing at 0: on, off, on, off… */
export function runsDash(runs: [number, number][]): number[] {
  if (!runs.length) return [0, 2];
  const out: number[] = [];
  let at = 0;
  for (const [a, b] of runs) {
    if (!out.length) { if (a > 0) out.push(0, a); }
    else out.push(a - at);
    out.push(b - a);
    at = b;
  }
  // past the end, a gap long enough never to start again
  out.push(2 - at);
  return out.map((x) => Math.round(x * 1e6) / 1e6);
}
