// Deforming in the picture (plan K16): a layer resized by a corner about its anchor or about its middle (Alt), its
// sides kept in proportion by its kind (a picture always, a shape with Shift), and flipped across one axis.

import type { Vec2 } from '@tramme/core';

/** kinds whose sides stay in proportion when resized, unless Shift says otherwise */
const KEEP_SHAPE = new Set(['image', 'video', 'sequence', 'comp', 'model.3d', 'webscene']);
export const keepsProportion = (type: string, shift: boolean) => (KEEP_SHAPE.has(type) ? !shift : shift);

/**
 * The scale (and position) a corner dragged to `q` gives. `q` is the pointer in the layer's parent space, moved to the
 * layer's position and turned back by its rotation; `corner` and `centre` are in the layer's own space, as is the
 * anchor. About the anchor the position stays; about the middle (`fromCentre`) the middle stays where it is.
 */
export function cornerResize(o: { q: Vec2; corner: Vec2; centre: Vec2; anchor: Vec2; scale: Vec2; rotation: number; position: Vec2; fromCentre: boolean; proportional: boolean }): { scale: Vec2; position: Vec2 } {
  const { q, corner: k, centre: c, anchor: a, scale: s } = o;
  let sx: number, sy: number;
  if (!o.fromCentre) {
    const ref: Vec2 = [k[0] - a[0], k[1] - a[1]];
    sx = ref[0] ? q[0] / ref[0] : s[0]; sy = ref[1] ? q[1] / ref[1] : s[1];
  } else {
    // the middle kept: the corner's offset from it, scaled, reaches the pointer
    const m: Vec2 = [s[0] * (c[0] - a[0]), s[1] * (c[1] - a[1])], d: Vec2 = [k[0] - c[0], k[1] - c[1]];
    sx = d[0] ? (q[0] - m[0]) / d[0] : s[0]; sy = d[1] ? (q[1] - m[1]) / d[1] : s[1];
  }
  if (o.proportional) {
    const kx = s[0] ? sx / s[0] : 1, ky = s[1] ? sy / s[1] : 1, k1 = Math.abs(kx) > Math.abs(ky) ? kx : ky;
    sx = s[0] * k1; sy = s[1] * k1;
  }
  const scale: Vec2 = [Math.round(sx * 1000) / 1000, Math.round(sy * 1000) / 1000];
  if (!o.fromCentre) return { scale, position: o.position };
  // the middle back where it was: p' = p + R·(S - S')·(c - a)
  const r = (o.rotation * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r);
  const dx = (s[0] - scale[0]) * (c[0] - a[0]), dy = (s[1] - scale[1]) * (c[1] - a[1]);
  return { scale, position: [Math.round((o.position[0] + cos * dx - sin * dy) * 100) / 100, Math.round((o.position[1] + sin * dx + cos * dy) * 100) / 100] };
}

/** a scale flipped across one axis */
export const flipped = (scale: Vec2, axis: 'x' | 'y'): Vec2 => (axis === 'x' ? [-scale[0], scale[1]] : [scale[0], -scale[1]]);
