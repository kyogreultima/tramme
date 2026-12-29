// One shape into another (plan J8): two paths keyed one after the other need not have as many points. The one with
// fewer gets more, each new one splitting its longest stretch so its shape does not change; a closed outline's points
// are then turned round, and the outline reversed if need be, so each point goes to the nearest of the other's; and
// the contours of a shape with holes or several parts are paired by how near they are, one without a pair growing
// from (or shrinking to) the middle of its nearest. The idea of flubber (MIT), without the dependency.

import { insertPathVertex } from './path.ts';
import type { PathValue } from './registry.ts';
import type { Vec2 } from './types.ts';

const Z: Vec2 = [0, 0];
/** one contour alone (its other contours left out) */
const one = (c: PathValue): PathValue => ({ v: c.v, ...(c.i ? { i: c.i } : {}), ...(c.o ? { o: c.o } : {}), closed: c.closed });
const middle = (c: PathValue): Vec2 => { const n = c.v.length || 1; return [c.v.reduce((s, p) => s + p[0], 0) / n, c.v.reduce((s, p) => s + p[1], 0) / n]; };
const d2 = (a: Vec2, b: Vec2) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

/** about how long stretch k is (the mean of its chord and its control polygon: enough to find the longest) */
function stretch(c: PathValue, k: number): number {
  const n = c.v.length, b = (k + 1) % n, A = c.v[k], B = c.v[b], o = c.o?.[k] ?? Z, i = c.i?.[b] ?? Z;
  const P1: Vec2 = [A[0] + o[0], A[1] + o[1]], P2: Vec2 = [B[0] + i[0], B[1] + i[1]];
  return (Math.sqrt(d2(A, P1)) + Math.sqrt(d2(P1, P2)) + Math.sqrt(d2(P2, B)) + Math.sqrt(d2(A, B))) / 2;
}

/** the contour with `count` points and the same shape: its longest stretch split in two, again and again */
export function withPoints(c: PathValue, count: number): PathValue {
  let out = one(c);
  while (out.v.length < count && out.v.length) {
    const segs = out.closed ? out.v.length : out.v.length - 1;
    // a single point: copies of it
    if (segs < 1 || out.v.length < 2) { out = { ...out, v: [...out.v, out.v[out.v.length - 1]], ...(out.i ? { i: [...out.i, Z] } : {}), ...(out.o ? { o: [...out.o, Z] } : {}) }; continue; }
    let k = 0, best = -1;
    for (let s = 0; s < segs; s++) { const l = stretch(out, s); if (l > best) { best = l; k = s; } }
    out = insertPathVertex(out, k, 0.5);
  }
  return out;
}

/** the contour drawn the other way round (its tangents swapped) */
export function reversedPath(c: PathValue): PathValue {
  const v = [...c.v].reverse(), i = c.o ? [...c.o].reverse() : undefined, o = c.i ? [...c.i].reverse() : undefined;
  return { v, ...(i ? { i } : {}), ...(o ? { o } : {}), closed: c.closed };
}

/** a closed contour started at its point r */
function turned(c: PathValue, r: number): PathValue {
  if (!r) return c;
  const rot = <T,>(a: T[] | undefined) => (a ? [...a.slice(r), ...a.slice(0, r)] : undefined);
  return { v: rot(c.v)!, ...(c.i ? { i: rot(c.i) } : {}), ...(c.o ? { o: rot(c.o) } : {}), closed: c.closed };
}

/** b (as many points as a) turned and maybe reversed so its points lie nearest a's, in order; an open one maybe reversed */
function aligned(a: PathValue, b: PathValue): PathValue {
  const n = a.v.length, score = (c: PathValue, r: number, limit: number) => { let s = 0; for (let k = 0; k < n && s < limit; k++) s += d2(a.v[k], c.v[(k + r) % n]); return s; };
  if (!a.closed || !b.closed) { const back = reversedPath(b); return score(back, 0, Infinity) < score(b, 0, Infinity) ? back : b; }
  let best = b, low = Infinity;
  for (const cand of [b, reversedPath(b)]) for (let r = 0; r < n; r++) { const s = score(cand, r, low); if (s < low) { low = s; best = turned(cand, r); } }
  return best;
}

/** a contour folded into the point p, as many points as `like`: where a part with no pair grows from or shrinks to */
const folded = (like: PathValue, p: Vec2): PathValue => ({ v: like.v.map(() => [p[0], p[1]] as Vec2), closed: like.closed });

/** two single contours made alike: as many points, the second turned to follow the first */
function pairUp(a: PathValue, b: PathValue): [PathValue, PathValue] {
  const n = Math.max(a.v.length, b.v.length), A = withPoints(a, n);
  return [A, aligned(A, withPoints(b, n))];
}

const cache = new WeakMap<PathValue, WeakMap<PathValue, [PathValue, PathValue]>>();

/** whether two paths already mix point by point: as many contours, as many points in each */
export const pathsMatch = (a: PathValue, b: PathValue): boolean => {
  const ca = [a, ...(a.contours ?? [])], cb = [b, ...(b.contours ?? [])];
  return ca.length === cb.length && ca.every((c, k) => c.v.length === cb[k].v.length);
};

/**
 * Two paths made ready to be mixed point by point (plan J8): each contour of one paired with the nearest of the
 * other's, as many points each, the second's turned to follow the first's. Paths that already match come back as
 * they are, so a shape drawn with the same points on both keys moves as it always did.
 */
export function matchPaths(a: PathValue, b: PathValue): [PathValue, PathValue] {
  if (pathsMatch(a, b)) return [a, b];
  const hit = cache.get(a)?.get(b);
  if (hit) return hit;
  const ca = [a, ...(a.contours ?? [])].filter((c) => c.v.length), cb = [b, ...(b.contours ?? [])].filter((c) => c.v.length);
  let out: [PathValue, PathValue] = [a, b];
  if (ca.length && cb.length) {
    // the pairs, the nearest middles first; a contour left over grows from (or shrinks to) the middle of its nearest
    const ma = ca.map(middle), mb = cb.map(middle), usedB = new Set<number>(), pairs: [PathValue, PathValue][] = [];
    const nearest = (p: Vec2, list: Vec2[], skip?: Set<number>) => list.reduce((bi, m, x) => (skip?.has(x) ? bi : bi < 0 || d2(p, m) < d2(p, list[bi]) ? x : bi), -1);
    const order = ca.map((_, k) => k).sort((x, y) => d2(ma[x], mb[nearest(ma[x], mb)]) - d2(ma[y], mb[nearest(ma[y], mb)]));
    for (const k of order) {
      const j = nearest(ma[k], mb, usedB);
      if (j < 0) { pairs[k] = [ca[k], folded(ca[k], mb[nearest(ma[k], mb)])]; continue; }
      usedB.add(j);
      pairs[k] = pairUp(ca[k], cb[j]);
    }
    const extra = cb.flatMap((c, q): [PathValue, PathValue][] => (usedB.has(q) ? [] : [[folded(c, ma[nearest(mb[q], ma)]), c]]));
    const all = [...pairs, ...extra];
    const join = (side: 0 | 1): PathValue => ({ ...all[0][side], ...(all.length > 1 ? { contours: all.slice(1).map((p) => one(p[side])) } : {}) });
    out = [join(0), join(1)];
  }
  if (!cache.has(a)) cache.set(a, new WeakMap());
  cache.get(a)!.set(b, out);
  return out;
}
