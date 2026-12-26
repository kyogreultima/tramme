// A cascade (plan L3): the chosen layers' animations started one after another, a gap apart, in the order asked (the
// list, left to right, top to bottom, from the centre, shuffled), the gaps even or growing or shrinking. Written as
// times (each layer's keys and start moved, editable after) or laid as a live modifier (the time field) that keeps
// following the layers; for a text alone, its text animations sweep its letters in that order.

import { animatedProps, propPath, shiftKeysOps, pointer, type Op, type TextAnimator, type TrammeDoc, type Vec2 } from '@tramme/core';
import { addModifierOps } from './model.ts';

export type CascadeOrder = 'list' | 'leftToRight' | 'topToBottom' | 'fromCenter' | 'random';
export type CascadeCurve = 'even' | 'speedUp' | 'slowDown';
export const CASCADE_ORDERS: CascadeOrder[] = ['list', 'leftToRight', 'topToBottom', 'fromCenter', 'random'];
export const CASCADE_CURVES: CascadeCurve[] = ['even', 'speedUp', 'slowDown'];

export interface CascadeItem { id: string; at: Vec2 }

/** a number from a seed, the same each time (a shuffle that a preview and its commit agree on) */
function seeded(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
}

/** the layers in the order they start */
export function cascadeOrder(items: readonly CascadeItem[], order: CascadeOrder, o: { center?: Vec2; seed?: number } = {}): string[] {
  const list = [...items];
  if (order === 'leftToRight') list.sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1]);
  else if (order === 'topToBottom') list.sort((a, b) => a.at[1] - b.at[1] || a.at[0] - b.at[0]);
  else if (order === 'fromCenter') {
    const c = o.center ?? [list.reduce((s, x) => s + x.at[0], 0) / Math.max(1, list.length), list.reduce((s, x) => s + x.at[1], 0) / Math.max(1, list.length)];
    list.sort((a, b) => Math.hypot(a.at[0] - c[0], a.at[1] - c[1]) - Math.hypot(b.at[0] - c[0], b.at[1] - c[1]));
  } else if (order === 'random') {
    const r = seeded(o.seed ?? 1);
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  }
  return list.map((x) => x.id);
}

/** each start's delay, s: n starts `gap` s apart on average, the gaps even, shrinking (speeding up) or growing (slowing down) */
export function cascadeOffsets(n: number, gap: number, curve: CascadeCurve = 'even'): number[] {
  if (n < 2) return n ? [0] : [];
  const total = gap * (n - 1), f = (x: number) => (curve === 'speedUp' ? 1 - (1 - x) ** 2 : curve === 'slowDown' ? x * x : x);
  return Array.from({ length: n }, (_, i) => Math.round(total * f(i / (n - 1)) * 1e6) / 1e6);
}

/** written as times: each layer's keys, and its start, moved by its delay (its end kept) */
export function cascadeTimesOps(doc: TrammeDoc, compId: string, ids: readonly string[], offsets: readonly number[]): Op[] {
  const c = doc.compositions[compId];
  return ids.flatMap((id, i) => {
    const dt = offsets[i] ?? 0, l = c.layers[id];
    if (!l || !dt) return [];
    const ops: Op[] = [...shiftKeysOps(doc, compId, id, dt)];
    // a layer that shows from its keys' start begins later too; one whose start is already later keeps it
    if ((l.in ?? 0) < (l.in ?? 0) + dt && (l.in ?? 0) + dt < (l.out ?? c.duration)) ops.push({ op: 'add', path: pointer('compositions', compId, 'layers', id, 'in'), value: Math.round(((l.in ?? 0) + dt) * 1e6) / 1e6 });
    return ops;
  });
}

/** laid live: the time field on every animated property of the layers, its way of ordering read from the order asked */
export function cascadeLiveOps(doc: TrammeDoc, compId: string, ids: readonly string[], order: CascadeOrder, gap: number, o: { seed?: number; count?: number } = {}): Op[] {
  const c = doc.compositions[compId], n = o.count ?? ids.length;
  const field: Record<string, unknown> = order === 'list' ? { mode: 'rank', amount: gap }
    : order === 'leftToRight' ? { mode: 'angle', angle: 0, amount: gap * (n - 1) }
    : order === 'topToBottom' ? { mode: 'angle', angle: 90, amount: gap * (n - 1) }
    : order === 'fromCenter' ? { mode: 'distance', amount: gap * (n - 1) }
    : { mode: 'noise', scale: 0, seed: o.seed ?? 1, amount: gap * (n - 1) };
  // each property its own path: one modifier added to each, as the document has it now
  return ids.flatMap((id) => (c.layers[id] ? animatedProps(c.layers[id]).flatMap(([prop]) => addModifierOps(doc, propPath(compId, id, prop), { type: 'timeField', ...field }, undefined)) : []));
}

/** a text alone: its text animations sweep its letters in the order asked, `gap` s from one letter to the next */
export function cascadeLettersOps(doc: TrammeDoc, compId: string, id: string, order: CascadeOrder, gap: number, letters: number, seed = 1): Op[] {
  const l = doc.compositions[compId]?.layers[id], animators = (l?.props as { animators?: TextAnimator[] } | undefined)?.animators;
  if (!animators?.length) return [];
  const way: TextAnimator['order'] = order === 'fromCenter' ? 'center' : order === 'random' ? 'random' : 'normal';
  const next = animators.map((a) => ({ ...a, order: way, ...(way === 'random' ? { seed } : {}), ...(a.time ? { time: { ...a.time, duration: Math.round(Math.max(gap, gap * Math.max(1, letters - 1)) * 1e4) / 1e4 } } : {}) }));
  return [{ op: 'add', path: pointer('compositions', compId, 'layers', id, 'props', 'animators'), value: next }];
}
