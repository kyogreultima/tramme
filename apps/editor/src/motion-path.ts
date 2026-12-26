// A layer's path in the picture (plan K8.2): its position keys as points, a small dot at each frame between them
// (closer together where it goes slowly), each key dragged, its tangents pulled out (and taken back) by a double
// click, a key added by a click on the path. Pure: the gestures in the viewport call these.

import { getAt, propKind, type Keyframe, type Op, type TrammeDoc, type Vec2 } from '@tramme/core';
import { addModifierOps, editAtOps, propPath } from './model.ts';

/** a layer's position keys, when its position is keyed (not linked or driven by an expression) */
export function positionKeys(doc: TrammeDoc, compId: string, id: string): Keyframe<Vec2>[] | null {
  const raw = getAt(doc, propPath(compId, id, 'transform.position'));
  if (raw === undefined || propKind(raw) !== 'keyframes' || (raw as { $expr?: unknown }).$expr) return null;
  const keys = (raw as { $k: Keyframe<Vec2>[] }).$k;
  return keys.length >= 2 && keys.every((k) => Array.isArray(k.v) && k.v.length === 2) ? keys : null;
}

/** the frames between the first key and the last: the times the path's dots are drawn at */
export function pathTimes(keys: Keyframe[], fps: number): number[] {
  const a = keys[0].t, b = keys[keys.length - 1].t, out: number[] = [];
  for (let f = Math.ceil(a * fps - 1e-9); f / fps <= b + 1e-9; f++) out.push(f / fps);
  return out;
}

const keyPath = (compId: string, id: string, i: number) => `${propPath(compId, id, 'transform.position')}/$k/${i}`;
const r1 = (v: number) => Math.round(v * 10) / 10;

/** a key moved to `v` (its parent's space) */
export const moveKeyOps = (compId: string, id: string, i: number, v: Vec2): Op[] => [{ op: 'replace', path: `${keyPath(compId, id, i)}/v`, value: [r1(v[0]), r1(v[1])] }];

/** a key's tangents set (`null`: taken away, the path straight again through it) */
export function bendOps(doc: TrammeDoc, compId: string, id: string, i: number, bend: Keyframe['bend'] | null): Op[] {
  const p = `${keyPath(compId, id, i)}/bend`, had = (getAt(doc, keyPath(compId, id, i)) as Keyframe | undefined)?.bend !== undefined;
  if (!bend) return had ? [{ op: 'remove', path: p }] : [];
  const clean = { ...(bend.in ? { in: [r1(bend.in[0]), r1(bend.in[1])] as Vec2 } : {}), ...(bend.out ? { out: [r1(bend.out[0]), r1(bend.out[1])] as Vec2 } : {}) };
  return [{ op: had ? 'replace' : 'add', path: p, value: clean }];
}

/**
 * The tangents a double click pulls out of a key: along the line from the key before to the key after, a third of
 * the way to each (the ends: towards their one neighbour), so the path stays where it was at the key and rounds out.
 */
export function defaultBend(keys: Keyframe<Vec2>[], i: number): NonNullable<Keyframe['bend']> {
  const prev = keys[i - 1]?.v, next = keys[i + 1]?.v, v = keys[i].v;
  const dir: Vec2 = prev && next ? [next[0] - prev[0], next[1] - prev[1]] : next ? [next[0] - v[0], next[1] - v[1]] : [v[0] - prev![0], v[1] - prev![1]];
  const n = Math.hypot(dir[0], dir[1]) || 1, u: Vec2 = [dir[0] / n, dir[1] / n];
  const toPrev = prev ? Math.hypot(v[0] - prev[0], v[1] - prev[1]) / 3 : 0, toNext = next ? Math.hypot(next[0] - v[0], next[1] - v[1]) / 3 : 0;
  return { ...(prev ? { in: [-u[0] * toPrev, -u[1] * toPrev] as Vec2 } : {}), ...(next ? { out: [u[0] * toNext, u[1] * toNext] as Vec2 } : {}) };
}

/** a tangent's handle dragged to `at` (relative to its key): that side set, the other side kept opposite (a smooth key) unless `broken` */
export function draggedBend(bend: Keyframe['bend'] | undefined, side: 'in' | 'out', at: Vec2, broken = false): NonNullable<Keyframe['bend']> {
  const other = side === 'in' ? 'out' : 'in', b = { ...(bend ?? {}) } as NonNullable<Keyframe['bend']>;
  b[side] = at;
  if (!broken && b[other]) { const len = Math.hypot(b[other]![0], b[other]![1]), n = Math.hypot(at[0], at[1]) || 1; b[other] = [-at[0] / n * len, -at[1] / n * len]; }
  return b;
}

/** a key added on the path at time t, where the layer is then: the path keeps its shape */
export const addKeyOps = (doc: TrammeDoc, compId: string, id: string, t: number, v: Vec2): Op[] =>
  editAtOps(doc, propPath(compId, id, 'transform.position'), [r1(v[0]), r1(v[1])], t, doc.compositions[compId].fps);

/** the dot of the path nearest a point (in the same space), and how far: a click near the path adds a key there */
export function nearestDot(dots: { t: number; p: Vec2 }[], at: Vec2): { t: number; p: Vec2; d: number } | null {
  let best: { t: number; p: Vec2; d: number } | null = null;
  for (const x of dots) { const d = Math.hypot(x.p[0] - at[0], x.p[1] - at[1]); if (!best || d < best.d) best = { ...x, d }; }
  return best;
}

/** the layer set to follow another layer's path (plan K8.3): the modifier on its position, in place of one there was */
export function followPathOps(doc: TrammeDoc, compId: string, id: string, path: string): Op[] {
  const at = propPath(compId, id, 'transform.position'), cur = getAt(doc, at) as { $mod?: { type: string }[] } | undefined;
  const i = Array.isArray(cur?.$mod) ? cur!.$mod.findIndex((m) => m.type === 'path') : -1;
  if (i >= 0) return [{ op: 'replace', path: `${at}/$mod/${i}/along`, value: path }];
  const l = doc.compositions[compId].layers[id];
  return addModifierOps(doc, at, { type: 'path', along: path }, l.transform?.position ?? [0, 0]);
}
