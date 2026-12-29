// Path modifiers (plan J6): changes to a shape's outline, applied in order before it is drawn, each setting
// animatable: an offset that grows or shrinks it, zigzags, waves, a twist, a bloat or a pucker, a simplification,
// rounded corners, a rough edge, a cut by a line. Each works on every contour; most on the outline flattened, so
// their result is straight between close points.

import polygonClipping from 'polygon-clipping';
import { roundCorners } from './corners.ts';
import { flattenPath } from './path.ts';
import type { PathValue } from './registry.ts';
import type { Vec2 } from './types.ts';
import { hash } from './math.ts';

type Pts = Vec2[];
const r2 = (x: number) => Math.round(x * 100) / 100 + 0;
const each = (pv: PathValue, f: (c: PathValue) => PathValue): PathValue => {
  const out = f({ ...pv, contours: undefined });
  return pv.contours?.length ? { ...out, contours: pv.contours.map((c) => f({ ...c, contours: undefined })) } : out;
};
/** a contour flattened, its points `step` px apart at most */
function dense(c: PathValue, step = 4): Pts {
  const pts = flattenPath(c, 16);
  if (c.closed && pts.length > 1) { const a = pts[0], b = pts[pts.length - 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) pts.pop(); }
  const out: Pts = [], n = pts.length, segs = c.closed ? n : n - 1;
  for (let k = 0; k < segs; k++) {
    const a = pts[k], b = pts[(k + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.ceil(len / step));
    for (let s = 0; s < m; s++) out.push([a[0] + ((b[0] - a[0]) * s) / m, a[1] + ((b[1] - a[1]) * s) / m]);
  }
  if (!c.closed && n) out.push(pts[n - 1]);
  return out;
}
const asPath = (pts: Pts, closed: boolean | undefined): PathValue => ({ v: pts.map(([x, y]) => [r2(x), r2(y)] as Vec2), closed: !!closed });
/** the signed area (positive: clockwise on screen, y down) */
const area = (pts: Pts) => pts.reduce((a, [x, y], k) => { const [x2, y2] = pts[(k + 1) % pts.length]; return a + x * y2 - x2 * y; }, 0) / 2;
/** the outward normal at each point (for a closed contour, outward by its winding; for an open one, to its left) */
function normals(pts: Pts, closed: boolean): Vec2[] {
  const n = pts.length, sign = closed && area(pts) < 0 ? -1 : 1;
  return pts.map((p, k) => {
    const a = pts[closed ? (k - 1 + n) % n : Math.max(0, k - 1)], b = pts[closed ? (k + 1) % n : Math.min(n - 1, k + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    return [(dy / len) * sign, (-dx / len) * sign];
  });
}
const centre = (pts: Pts): Vec2 => { const n = pts.length || 1; return [pts.reduce((a, p) => a + p[0], 0) / n, pts.reduce((a, p) => a + p[1], 0) / n]; };

/** the outline grown (or shrunk, negative) by `amount` px, its corners mitred up to four times the amount */
export function offsetPath(pv: PathValue, amount: number): PathValue {
  if (!amount) return pv;
  return each(pv, (c) => {
    const pts = flattenPath(c, 16);
    if (c.closed && pts.length > 1) { const a = pts[0], b = pts[pts.length - 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) pts.pop(); }
    // points on a straight run left out, so a polygon is offset by its corners alone
    for (let k = c.closed ? pts.length - 1 : pts.length - 2; k >= (c.closed ? 0 : 1) && pts.length > 3; k--) {
      const a = pts[(k - 1 + pts.length) % pts.length], p = pts[k], b = pts[(k + 1) % pts.length];
      if (Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) < 1e-6 * (1 + Math.hypot(b[0] - a[0], b[1] - a[1]) ** 2)) pts.splice(k, 1);
    }
    const n = pts.length, sign = c.closed && area(pts) < 0 ? -1 : 1;
    const out = pts.map((p, k) => {
      const a = pts[c.closed ? (k - 1 + n) % n : Math.max(0, k - 1)], b = pts[c.closed ? (k + 1) % n : Math.min(n - 1, k + 1)];
      const n1 = norm([p[1] - a[1], a[0] - p[0]]), n2 = norm([b[1] - p[1], p[0] - b[0]]);
      const nx = (k === 0 && !c.closed ? n2 : k === n - 1 && !c.closed ? n1 : [(n1[0] + n2[0]) / 2, (n1[1] + n2[1]) / 2]) as Vec2;
      const l = Math.hypot(nx[0], nx[1]) || 1, cos = Math.max(0.25, l);
      return [p[0] + (nx[0] / l) * (amount / cos) * sign, p[1] + (nx[1] / l) * (amount / cos) * sign] as Vec2;
    });
    return asPath(out, c.closed);
  });
}
function norm([x, y]: Vec2): Vec2 { const l = Math.hypot(x, y); return l ? [x / l, y / l] : [0, 0]; }

/** the outline in zigzags (or waves, smooth), `size` px out and in, `ridges` per 100 px, shifted by `phase` degrees */
export function zigzagPath(pv: PathValue, size: number, ridges: number, smooth: boolean, phase = 0): PathValue {
  if (!size || !(ridges > 0)) return pv;
  return each(pv, (c) => {
    const pts = dense(c, Math.max(1, 25 / ridges)), nm = normals(pts, !!c.closed);
    let d = 0;
    const out = pts.map((p, k) => {
      if (k) d += Math.hypot(p[0] - pts[k - 1][0], p[1] - pts[k - 1][1]);
      const u = (d / 100) * ridges * Math.PI * 2 + (phase * Math.PI) / 180;
      const f = smooth ? Math.sin(u) : (2 / Math.PI) * Math.asin(Math.sin(u));
      return [p[0] + nm[k][0] * size * f, p[1] + nm[k][1] * size * f] as Vec2;
    });
    return asPath(out, c.closed);
  });
}

/** the outline twisted: each point turned round `center` by `angle` degrees at the edge, less towards the middle */
export function twistPath(pv: PathValue, angle: number, center: Vec2 = [0, 0]): PathValue {
  if (!angle) return pv;
  const all = [pv, ...(pv.contours ?? [])].flatMap((c) => flattenPath(c, 16));
  const reach = Math.max(1, ...all.map((p) => Math.hypot(p[0] - center[0], p[1] - center[1])));
  return each(pv, (c) => asPath(dense(c, 4).map((p) => {
    const dx = p[0] - center[0], dy = p[1] - center[1], a = ((angle * Math.PI) / 180) * (Math.hypot(dx, dy) / reach);
    return [center[0] + dx * Math.cos(a) - dy * Math.sin(a), center[1] + dx * Math.sin(a) + dy * Math.cos(a)] as Vec2;
  }), c.closed));
}

/** each side bowed out from the shape's middle (a bloat, positive) or in (a pucker, negative), its corners kept */
export function inflatePath(pv: PathValue, amount: number): PathValue {
  if (!amount) return pv;
  return each(pv, (c) => {
    const pts = flattenPath(c, 16);
    if (c.closed && pts.length > 1) { const a = pts[0], b = pts[pts.length - 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) pts.pop(); }
    const ctr = centre(pts), n = pts.length, segs = c.closed ? n : n - 1, out: Pts = [];
    for (let k = 0; k < segs; k++) {
      const a = pts[k], b = pts[(k + 1) % n], m = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
      for (let s = 0; s < m; s++) {
        const u = s / m, p: Vec2 = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], f = Math.sin(Math.PI * u) * amount;
        out.push([p[0] + (p[0] - ctr[0]) * f, p[1] + (p[1] - ctr[1]) * f]);
      }
    }
    if (!c.closed && n) out.push(pts[n - 1]);
    return asPath(out, c.closed);
  });
}

/** fewer points: those within `tolerance` px of the line between their neighbours left out (Douglas-Peucker), the rest smooth */
export function simplifyPath(pv: PathValue, tolerance: number): PathValue {
  if (!(tolerance > 0)) return pv;
  return each(pv, (c) => {
    const pts = flattenPath(c, 16);
    if (c.closed && pts.length > 1) { const a = pts[0], b = pts[pts.length - 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) pts.pop(); }
    const keep = c.closed ? douglas([...pts, pts[0]], tolerance).slice(0, -1) : douglas(pts, tolerance);
    if (keep.length < (c.closed ? 3 : 2)) return c;
    // smooth through what is left: each tangent along its neighbours
    const n = keep.length, v: Vec2[] = [], i: Vec2[] = [], o: Vec2[] = [];
    for (let k = 0; k < n; k++) {
      const a = keep[c.closed ? (k - 1 + n) % n : Math.max(0, k - 1)], b = keep[c.closed ? (k + 1) % n : Math.min(n - 1, k + 1)];
      const t: Vec2 = [(b[0] - a[0]) / 6, (b[1] - a[1]) / 6];
      v.push([r2(keep[k][0]), r2(keep[k][1])]);
      i.push(!c.closed && k === 0 ? [0, 0] : [r2(-t[0]), r2(-t[1])]);
      o.push(!c.closed && k === n - 1 ? [0, 0] : [r2(t[0]), r2(t[1])]);
    }
    return { v, i, o, closed: !!c.closed };
  });
}
function douglas(pts: Pts, tol: number): Pts {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
  let far = 0, at = 0;
  for (let k = 1; k < pts.length - 1; k++) {
    const p = pts[k], d = len ? Math.abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / len : Math.hypot(p[0] - a[0], p[1] - a[1]);
    if (d > far) { far = d; at = k; }
  }
  return far > tol ? [...douglas(pts.slice(0, at + 1), tol).slice(0, -1), ...douglas(pts.slice(at), tol)] : [a, b];
}

/** the sharp corners rounded by `radius` px (the corners' own rounding: plan J2) */
export const roundPath = (pv: PathValue, radius: number): PathValue => roundCorners(pv, radius);

/** a rough edge: each point pushed out or in by up to `size` px, `detail` points per 100 px, drawn from `seed` */
export function roughenPath(pv: PathValue, size: number, detail: number, seed: number): PathValue {
  if (!size || !(detail > 0)) return pv;
  let k0 = 0;
  return each(pv, (c) => {
    const pts = dense(c, 100 / detail), nm = normals(pts, !!c.closed), base = k0;
    k0 += pts.length;
    const s = Math.floor(seed);
    // a seed between two whole numbers: the edge between theirs, so a keyframed seed moves smoothly
    const f = seed - s, jitter = (k: number) => (hash((k + base) * 7919 + s * 104729) * (1 - f) + hash((k + base) * 7919 + (s + 1) * 104729) * f) * 2 - 1;
    return asPath(pts.map((p, k) => [p[0] + nm[k][0] * size * jitter(k), p[1] + nm[k][1] * size * jitter(k)] as Vec2), c.closed);
  });
}

/** the shape cut by a line through `at` (px from the middle along the line's normal) at `angle` degrees: the side the normal points to kept */
export function cutPath(pv: PathValue, angle: number, at: number): PathValue {
  const rings = [pv, ...(pv.contours ?? [])].filter((c) => c.closed !== false && c.v.length >= 3).map((c) => {
    const r = flattenPath({ ...c, contours: undefined }, 12).map(([x, y]) => [x, y] as [number, number]);
    if (r.length) r.push([r[0][0], r[0][1]]);
    return r;
  });
  if (!rings.length) return pv;
  const shape = rings.slice(1).reduce((acc, r) => polygonClipping.xor(acc, [[r]]), [[rings[0]]] as polygonClipping.MultiPolygon);
  // the half plane on the normal's side of the line, as a large square
  const a = (angle * Math.PI) / 180, nx = Math.cos(a), ny = Math.sin(a), tx = -ny, ty = nx, big = 1e5;
  const ox = nx * at, oy = ny * at;
  const half: [number, number][] = [[ox + tx * big, oy + ty * big], [ox + tx * big + nx * big, oy + ty * big + ny * big], [ox - tx * big + nx * big, oy - ty * big + ny * big], [ox - tx * big, oy - ty * big], [ox + tx * big, oy + ty * big]];
  const kept = polygonClipping.intersection(shape, [[half]]);
  const out = kept.flatMap((poly) => poly).map((ring) => ring.slice(0, -1).map(([x, y]) => [r2(x), r2(y)] as Vec2)).filter((r) => r.length >= 3);
  if (!out.length) return { v: [], closed: true };
  return { v: out[0], closed: true, contours: out.slice(1).map((v) => ({ v, closed: true })) };
}
