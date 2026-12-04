// The rows of a time field's volume, read through the Evaluator so they are
// what plays: for a timeField modifier, the property of each sibling the
// modifier ranks (the layer's own, its brothers' the same address); for a
// distribution with a time field, the component's first animated property in
// each instance, at that instance's own time. The view (ui/TimeVolume.tsx)
// draws them.

import { asKeyframed, distributionCount, fieldDelays, instanceTime, layoutPlacements, modsOf, propKind, staticValue, volumeNumber, type Evaluator, type TimeField, type TrammeDoc, type Vec2 } from '@tramme/core';
import type { VolumeRows } from './ui/TimeVolume.tsx';

/** the elements shown at most: past them the rows are thinner than a pixel */
const MOST = 160;

const instants = (from: number, to: number, n: number) => Array.from({ length: n }, (_, k) => from + ((to - from) * k) / (n - 1));

const read = (ev: Evaluator, address: string, t: number, compId: string) => {
  try { return volumeNumber(ev.value(address, t, compId)); } catch { return NaN; }
};

/** the siblings of a layer, in the order the Evaluator ranks them (the composition's order, or its group's children) */
export function siblingsOf(doc: TrammeDoc, compId: string, id: string): string[] {
  const comp = doc.compositions[compId];
  if (comp.order.includes(id)) return comp.order;
  return Object.values(comp.layers).find((l) => l.children?.includes(id))?.children ?? [id];
}

/** a layer's raw property at an address's tail ('.transform.scale', '.size') */
const rawAt = (doc: TrammeDoc, compId: string, lid: string, rest: string): unknown => {
  const l = doc.compositions[compId].layers[lid], [head, key] = rest.slice(1).split('.');
  return head === 'transform' ? (l?.transform as Record<string, unknown> | undefined)?.[key] : (l?.props as Record<string, unknown> | undefined)?.[head];
};

/**
 * A timeField modifier's volume: `address` is the property it sits on
 * ('layer.size', 'layer.transform.scale'), `f` its parameters. The rows are
 * the siblings whose same property carries a time field (their ranks among
 * all the siblings, as the Evaluator counts them), across the animation and
 * the field's spread.
 */
export function modifierVolume(ev: Evaluator, doc: TrammeDoc, compId: string, address: string, f: TimeField & { source?: string | null }, columns = 64): VolumeRows {
  const comp = doc.compositions[compId], id = address.slice(0, address.indexOf('.')), rest = address.slice(id.length);
  const all = siblingsOf(doc, compId, id);
  const pos = (lid: string): Vec2 => { try { const p = ev.value(`${lid}.transform.position`, 0, compId); return Array.isArray(p) ? [Number(p[0]) || 0, Number(p[1]) || 0] : [0, 0]; } catch { return [0, 0]; } };
  const corners: Vec2[] = [[0, 0], [comp.width, 0], [comp.width, comp.height], [0, comp.height]];
  const center: Vec2 = f.source ? pos(f.source) : (f.center as Vec2 | undefined) ?? [comp.width / 2, comp.height / 2];
  const delayOf = fieldDelays(f, all.map((lid, index) => ({ id: lid, pos: pos(lid), index })), corners, center);
  const fielded = all.map((lid, k) => ({ lid, d: delayOf[k], raw: rawAt(doc, compId, lid, rest) }))
    .filter((x) => x.lid === id || modsOf(x.raw as never)?.some((m) => m.type === 'timeField')).slice(0, MOST);
  // the time the animation and the field take: the last key of the property, plus the latest delay, and a little after
  const keys = propKind(rawAt(doc, compId, id, rest) as never) === 'keyframes' ? asKeyframed(rawAt(doc, compId, id, rest) as never).$k : [];
  const start = comp.layers[id]?.in ?? 0, span = keys.length ? (keys[keys.length - 1].t + Math.max(0, ...fielded.map((x) => x.d))) * 1.15 : comp.duration;
  const times = instants(start, Math.min(comp.duration, start + Math.max(0.1, span)), columns);
  const rows = fielded.map(({ lid }) => times.map((t) => read(ev, `${lid}${rest}`, t, compId)));
  return { rows, delays: fielded.map((x) => x.d), times };
}

/** the first animated property of a composition's layers, as an address ('title.transform.position') */
export function firstAnimated(doc: TrammeDoc, compId: string): string | null {
  const comp = doc.compositions[compId];
  for (const lid of [...comp.order, ...Object.keys(comp.layers)]) {
    const l = comp.layers[lid];
    if (!l) continue;
    for (const [k, v] of Object.entries(l.transform ?? {})) if (propKind(v) === 'keyframes') return `${lid}.transform.${k}`;
    for (const [k, v] of Object.entries(l.props ?? {})) if (propKind(v) === 'keyframes') return `${lid}.${k}`;
  }
  return null;
}

/** a distribution's volume: each instance's component at its own time, the delays its time field gives; null when it has none to show */
export function distributionVolume(ev: Evaluator, doc: TrammeDoc, compId: string, layerId: string, columns = 64): (VolumeRows & { address: string }) | null {
  const comp = doc.compositions[compId], layer = comp.layers[layerId], d = layer?.distribute;
  const innerId = layer ? staticValue(layer.props?.comp) : null;
  if (!d?.time || typeof innerId !== 'string' || !doc.compositions[innerId] || d.layout.type === 'points' || d.rows) return null;
  const address = firstAnimated(doc, innerId);
  if (!address) return null;
  const n = Math.min(MOST, distributionCount(d, null, null)), places = layoutPlacements(d.layout, n);
  const f = { ...d.time, amount: Number(staticValue(d.time.amount)) || 0, seed: Number(staticValue(d.time.seed)) || 0 } as TimeField;
  const delays = fieldDelays(f, places.map((p, index) => ({ id: String(index), pos: p.at, index })), places.map((p) => p.at), d.time.center ?? [0, 0]);
  const inner = doc.compositions[innerId], start = layer.in ?? 0;
  const times = instants(start, Math.min(comp.duration, start + inner.duration + Math.max(0, ...delays)), columns);
  const rows = places.map((p, i) => times.map((t) => read(ev, address, instanceTime(t - start, { ...p, delay: delays[i], loop: d.time!.loop }, inner.duration), innerId)));
  return { rows, delays, times, address };
}
