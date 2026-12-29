// The vertices chosen on a path in the picture (plan J7.2): several at once (Shift+click), shared by the picture
// and the inspector, which shows the first one's coordinates. What can be done to them: move them together, line
// them up, turn a corner smooth and back, take them out.

import { signal } from '@preact/signals';
import { movePathVertex, removePathVertex, type PathValue, type Vec2 } from '@tramme/core';

/** the chosen vertices: of which layer, which path property (a node's, or a mask's 'masks.<id>.path'), their indices (the last pressed last) */
export const pickedVertices = signal<{ layer: string; prop: string; list: number[] } | null>(null);

/** the indices chosen on this layer's path, none when they are another's */
export const pickedOn = (layer: string, prop: string): number[] => {
  const p = pickedVertices.value;
  return p && p.layer === layer && p.prop === prop ? p.list : [];
};

/** a press on vertex i: it alone, or with Shift added to the others (taken out when it was among them) */
export function pickVertex(layer: string, prop: string, i: number | null, add = false): void {
  if (i === null) { pickedVertices.value = null; return; }
  const was = add ? pickedOn(layer, prop) : [];
  const list = was.includes(i) ? was.filter((k) => k !== i) : [...was, i];
  pickedVertices.value = list.length ? { layer, prop, list } : null;
}

/** the vertices moved together by d */
export const moveVertices = (pv: PathValue, list: readonly number[], d: Vec2): PathValue => list.reduce((p, i) => movePathVertex(p, i, d), pv);

/** vertex i put at (x, y) */
export const placeVertex = (pv: PathValue, i: number, at: Vec2): PathValue => movePathVertex(pv, i, [at[0] - pv.v[i][0], at[1] - pv.v[i][1]]);

export const VERTEX_ALIGN = ['left', 'center', 'right', 'top', 'middle', 'bottom'] as const;
export type VertexAlign = (typeof VERTEX_ALIGN)[number];

/** the vertices lined up: on the leftmost one's x, their middle, the rightmost; the same down */
export function alignVertices(pv: PathValue, list: readonly number[], how: VertexAlign): PathValue {
  if (list.length < 2) return pv;
  const axis = how === 'left' || how === 'center' || how === 'right' ? 0 : 1, vals = list.map((i) => pv.v[i][axis]);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const to = how === 'left' || how === 'top' ? lo : how === 'right' || how === 'bottom' ? hi : (lo + hi) / 2;
  return list.reduce((p, i) => movePathVertex(p, i, axis ? [0, to - p.v[i][1]] : [to - p.v[i][0], 0]), pv);
}

/** whether vertex i is a corner: no tangent either way */
export const isCorner = (pv: PathValue, i: number): boolean => {
  const z = (t?: Vec2) => !t || (t[0] === 0 && t[1] === 0);
  return z(pv.i?.[i]) && z(pv.o?.[i]);
};

/** vertex i turned smooth (its tangents along its neighbours, a sixth of the way: as the pencil rounds) or a corner */
export function toggleSmooth(pv: PathValue, i: number): PathValue {
  const n = pv.v.length, ins = pv.i ? [...pv.i] : pv.v.map((): Vec2 => [0, 0]), outs = pv.o ? [...pv.o] : pv.v.map((): Vec2 => [0, 0]);
  if (!isCorner(pv, i)) { ins[i] = [0, 0]; outs[i] = [0, 0]; return { ...pv, i: ins, o: outs }; }
  const at = (k: number) => pv.v[pv.closed ? (k + n) % n : Math.max(0, Math.min(n - 1, k))];
  const a = at(i - 1), b = at(i + 1), t: Vec2 = [Math.round(((b[0] - a[0]) / 6) * 10) / 10, Math.round(((b[1] - a[1]) / 6) * 10) / 10];
  ins[i] = [-t[0], -t[1]]; outs[i] = t;
  return { ...pv, i: ins, o: outs };
}

/** the vertices taken out (the highest first, so the others keep their places until their turn) */
export const removeVertices = (pv: PathValue, list: readonly number[]): PathValue => [...list].sort((x, y) => y - x).reduce((p, i) => removePathVertex(p, i), pv);
