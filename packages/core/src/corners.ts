// Corners (plan J2): a rectangle's corners each with its own radius, in px or as a share of the half of its shorter
// side, and drawn round, continuous (a squircle), turned in, bevelled or notched; and any path's sharp vertices
// rounded. Shared by the shape nodes, which draw them, and the exports, which write them.

import type { PathValue } from './registry.ts';
import type { Vec2 } from './types.ts';

export type CornerStyle = 'round' | 'smooth' | 'inverted' | 'bevel' | 'notch';
export const CORNER_STYLES: readonly CornerStyle[] = ['round', 'smooth', 'inverted', 'bevel', 'notch'];

export interface CornerProps {
  size: Vec2;
  radius: number;
  radiusTopLeft?: number | null;
  radiusTopRight?: number | null;
  radiusBottomRight?: number | null;
  radiusBottomLeft?: number | null;
  cornerStyle?: CornerStyle;
  radiusUnit?: 'px' | '%';
}

const K = 0.5523;
/** how much farther along its sides a continuous corner starts than a round one, and its handles' share of that */
const SMOOTH_REACH = 1.528, SMOOTH_HANDLE = 0.78;

/** whether a rectangle asks for more than one round radius (else it is drawn and exported as it always was) */
export function cornersAsked(p: Partial<CornerProps>): boolean {
  return (!!p.cornerStyle && p.cornerStyle !== 'round') || p.radiusUnit === '%'
    || [p.radiusTopLeft, p.radiusTopRight, p.radiusBottomRight, p.radiusBottomLeft].some((r) => r !== undefined && r !== null);
}

/** each corner's radius in px, top left then clockwise; each at most half the shorter side */
export function cornerRadii(p: CornerProps): [number, number, number, number] {
  const w = Math.abs(p.size[0]), h = Math.abs(p.size[1]), most = Math.min(w, h) / 2;
  const px = (r: number | null | undefined) => {
    const v = r ?? p.radius ?? 0;
    return Math.max(0, Math.min(most, p.radiusUnit === '%' ? (v / 100) * most : v));
  };
  return [px(p.radiusTopLeft), px(p.radiusTopRight), px(p.radiusBottomRight), px(p.radiusBottomLeft)];
}

/** one corner's points: `c` the corner, `back` along the side that comes in, `on` along the side that goes out */
function corner(c: Vec2, back: Vec2, on: Vec2, r: number, style: CornerStyle, side: number): { v: Vec2[]; i: Vec2[]; o: Vec2[] } {
  const at = (d: number, dir: Vec2, e = 0, dir2: Vec2 = [0, 0]): Vec2 => [c[0] + dir[0] * d + dir2[0] * e, c[1] + dir[1] * d + dir2[1] * e];
  const z: Vec2 = [0, 0];
  if (!(r > 0)) return { v: [c], i: [z], o: [z] };
  if (style === 'bevel') return { v: [at(r, back), at(r, on)], i: [z, z], o: [z, z] };
  if (style === 'notch') return { v: [at(r, back), at(r, back, r, on), at(r, on)], i: [z, z, z], o: [z, z, z] };
  if (style === 'inverted') {
    // a quarter circle round the corner itself, bowed into the shape
    return { v: [at(r, back), at(r, on)], i: [z, [back[0] * r * K, back[1] * r * K]], o: [[on[0] * r * K, on[1] * r * K], z] };
  }
  // round, or continuous: starting farther along each side, with longer handles, so the bend eases in
  const d = style === 'smooth' ? Math.min(r * SMOOTH_REACH, side / 2) : r, k = style === 'smooth' ? SMOOTH_HANDLE : K;
  return { v: [at(d, back), at(d, on)], i: [z, [-on[0] * d * k, -on[1] * d * k]], o: [[-back[0] * d * k, -back[1] * d * k], z] };
}

/**
 * A rectangle's outline with its corners: centred, starting where Lottie's rectangle does (the right side, under
 * the top right corner) and running clockwise, so a trim draws the same stretch everywhere.
 */
export function rectCornersOutline(p: CornerProps): PathValue {
  const w = Math.abs(p.size[0]), h = Math.abs(p.size[1]), x0 = -w / 2, x1 = w / 2, y0 = -h / 2, y1 = h / 2;
  const [tl, tr, br, bl] = cornerRadii(p), style = p.cornerStyle ?? 'round', side = Math.min(w, h);
  const parts = [
    corner([x1, y0], [-1, 0], [0, 1], tr, style, side),
    corner([x1, y1], [0, -1], [-1, 0], br, style, side),
    corner([x0, y1], [1, 0], [0, -1], bl, style, side),
    corner([x0, y0], [0, 1], [1, 0], tl, style, side),
  ];
  const v = parts.flatMap((q) => q.v), i = parts.flatMap((q) => q.i), o = parts.flatMap((q) => q.o);
  // begun at the top right corner's last point
  const s = parts[0].v.length - 1, turn = <T>(xs: T[]) => [...xs.slice(s), ...xs.slice(0, s)];
  const r3 = (q: Vec2): Vec2 => [Math.round(q[0] * 1000) / 1000 + 0, Math.round(q[1] * 1000) / 1000 + 0];
  return { v: turn(v).map(r3), i: turn(i).map(r3), o: turn(o).map(r3), closed: true };
}

/** a path with its sharp vertices (no tangent either side) rounded by `radius` px, at most half of each side */
export function roundCorners(pv: PathValue, radius: number): PathValue {
  if (!(radius > 0) || !pv?.v?.length) return pv;
  const one = (c: PathValue): PathValue => {
    const n = c.v.length;
    if (n < 3 && !c.closed) return c;
    const vi = (k: number): Vec2 => c.i?.[k] ?? [0, 0], vo = (k: number): Vec2 => c.o?.[k] ?? [0, 0];
    const sharp = (k: number) => !vi(k)[0] && !vi(k)[1] && !vo(k)[0] && !vo(k)[1];
    const v: Vec2[] = [], i: Vec2[] = [], o: Vec2[] = [];
    for (let k = 0; k < n; k++) {
      const p = c.v[k];
      const ends = !c.closed && (k === 0 || k === n - 1);
      if (ends || !sharp(k)) { v.push(p); i.push(vi(k)); o.push(vo(k)); continue; }
      const kp = (k - 1 + n) % n, kn = (k + 1) % n;
      // towards each neighbour along its own handle when it has one
      const a: Vec2 = [c.v[kp][0] + vo(kp)[0], c.v[kp][1] + vo(kp)[1]], b: Vec2 = [c.v[kn][0] + vi(kn)[0], c.v[kn][1] + vi(kn)[1]];
      const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
      const d = Math.min(radius, Math.hypot(c.v[kp][0] - p[0], c.v[kp][1] - p[1]) / 2, Math.hypot(c.v[kn][0] - p[0], c.v[kn][1] - p[1]) / 2);
      if (!(d > 0) || !la || !lb) { v.push(p); i.push([0, 0]); o.push([0, 0]); continue; }
      const pa: Vec2 = [p[0] + ((a[0] - p[0]) / la) * d, p[1] + ((a[1] - p[1]) / la) * d];
      const pb: Vec2 = [p[0] + ((b[0] - p[0]) / lb) * d, p[1] + ((b[1] - p[1]) / lb) * d];
      v.push(pa); i.push([0, 0]); o.push([(p[0] - pa[0]) * K, (p[1] - pa[1]) * K]);
      v.push(pb); i.push([(p[0] - pb[0]) * K, (p[1] - pb[1]) * K]); o.push([0, 0]);
    }
    return { ...c, v, i, o };
  };
  const out = one(pv);
  return pv.contours?.length ? { ...out, contours: pv.contours.map(one) } : out;
}
