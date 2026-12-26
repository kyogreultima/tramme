// Nested compositions (plan L12): an instance's composition made its own, swapped for another one (never one that would
// hold itself), and compositions whose length follows their content.

import { applyOps, pointer, staticValue, type Composition, type Op, type TrammeDoc } from '@tramme/core';
import { freshId } from './model.ts';

/** the compositions a composition holds, through its instances, however deep */
export function heldComps(doc: TrammeDoc, compId: string, seen = new Set<string>()): Set<string> {
  for (const l of Object.values(doc.compositions[compId]?.layers ?? {})) {
    const inner = l.type === 'comp' ? staticValue(l.props?.comp) : undefined;
    if (typeof inner === 'string' && doc.compositions[inner] && !seen.has(inner)) { seen.add(inner); heldComps(doc, inner, seen); }
  }
  return seen;
}

/** the compositions an instance in `compId` can show instead of its own: neither `compId` nor one that holds it */
export function swappableComps(doc: TrammeDoc, compId: string, current?: string): string[] {
  return Object.keys(doc.compositions).filter((id) => id !== compId && id !== current && !heldComps(doc, id).has(compId));
}

/** an instance's composition copied for it alone: a new composition, the instance showing it */
export function makeUniqueOps(doc: TrammeDoc, compId: string, layerId: string, copyName: (name: string) => string): { ops: Op[]; id: string } | null {
  const l = doc.compositions[compId]?.layers[layerId], from = l?.type === 'comp' ? staticValue(l.props?.comp) : undefined;
  if (typeof from !== 'string' || !doc.compositions[from]) return null;
  const id = freshId(doc.compositions, `${from}-copy`), src = doc.compositions[from];
  const copy = { ...JSON.parse(JSON.stringify(src)) as Composition, name: copyName(src.name ?? from) };
  return { id, ops: [{ op: 'add', path: pointer('compositions', id), value: copy }, { op: 'replace', path: pointer('compositions', compId, 'layers', layerId, 'props', 'comp'), value: id }] };
}

/** an instance showing another composition, its timing kept; nothing for one that would hold itself */
export function swapCompOps(doc: TrammeDoc, compId: string, layerId: string, to: string): Op[] {
  const l = doc.compositions[compId]?.layers[layerId];
  if (l?.type !== 'comp' || !swappableComps(doc, compId).includes(to)) return [];
  return [{ op: 'replace', path: pointer('compositions', compId, 'layers', layerId, 'props', 'comp'), value: to }];
}

/** where the last layer that ends ends (its out point); null when none says where it ends */
export function contentLength(c: Composition): number | null {
  const outs = Object.values(c.layers).map((l) => l.out).filter((x): x is number => typeof x === 'number');
  return outs.length ? Math.max(...outs) : null;
}

/** the durations of the compositions that follow their content (`fitContent`), set to where their content ends */
export function fitContentOps(doc: TrammeDoc): Op[] {
  return Object.entries(doc.compositions).flatMap(([id, c]): Op[] => {
    if (!c.fitContent) return [];
    const end = contentLength(c);
    return end !== null && end > 0 && Math.abs(end - c.duration) > 1e-6 ? [{ op: 'replace', path: pointer('compositions', id, 'duration'), value: +end.toFixed(4) }] : [];
  });
}

/** an edit with the durations that follow from it, in one step */
export function withFitContent(doc: TrammeDoc, ops: Op[]): Op[] {
  if (!Object.values(doc.compositions).some((c) => c.fitContent) && !ops.some((o) => o.path.endsWith('/fitContent'))) return ops;
  try { return [...ops, ...fitContentOps(applyOps(doc, ops).doc)]; } catch { return ops; }
}

// ── opened in place (plan L12.2) ─────────────────────────────

/** the time of the composition holding an instance at which the instance shows `inner` of its composition: the first such frame in the instance's span; null when it never does */
export function parentTimeOf(doc: TrammeDoc, parent: string, layerId: string, inner: number, timing: (t: number) => number | null): number | null {
  const c = doc.compositions[parent], l = c?.layers[layerId];
  if (!c || !l) return null;
  const from = l.in ?? 0, to = l.out ?? c.duration, step = 1 / c.fps;
  // the nearest frame, kept only within half the stride the inner time makes from one frame to the next
  let best: number | null = null, gap = Infinity, stride = step, last: number | null = null;
  for (let t = from; t < to - 1e-9 && t <= from + 7200; t += step) {
    const lt = timing(+t.toFixed(6));
    if (lt === null) continue;
    if (last !== null) stride = Math.max(stride, Math.abs(lt - last));
    last = lt;
    const d = Math.abs(lt - inner);
    if (d < gap) { gap = d; best = +t.toFixed(4); if (d < 1e-6) break; }
  }
  return best !== null && gap <= stride / 2 + 1e-6 ? best : null;
}

/** the matrix that takes a point of the composition opened in place to the picture of the one holding it: the instance's own, its centre on the inner composition's centre */
export function innerToParent(m: { a: number; b: number; c: number; d: number; e: number; f: number }, w: number, h: number) {
  return { a: m.a, b: m.b, c: m.c, d: m.d, e: m.a * -w / 2 + m.c * -h / 2 + m.e, f: m.b * -w / 2 + m.d * -h / 2 + m.f };
}

/** the inverse of a 2D matrix (null when it flattens everything) */
export function invert(m: { a: number; b: number; c: number; d: number; e: number; f: number }) {
  const det = m.a * m.d - m.b * m.c;
  if (Math.abs(det) < 1e-12) return null;
  return { a: m.d / det, b: -m.b / det, c: -m.c / det, d: m.a / det, e: (m.c * m.f - m.d * m.e) / det, f: (m.b * m.e - m.a * m.f) / det };
}

// ── speed and freeze by a curve (plan L12.3) ─────────────────

export type TimeChange = { kind: 'freeze' } | { kind: 'speed'; factor: number } | { kind: 'none' };

/**
 * An instance's time curve (`remap` with keys): from the moment `at` of the composition holding it, its inner time
 * frozen, or running at `factor` times its pace; before `at` it runs as now. `innerAt` reads the instance's inner
 * time as it runs now. `none` takes the curve away.
 */
export function timeCurveOps(doc: TrammeDoc, compId: string, layerId: string, at: number, change: TimeChange, innerAt: (t: number) => number): Op[] {
  const c = doc.compositions[compId], l = c?.layers[layerId];
  if (l?.type !== 'comp') return [];
  const path = pointer('compositions', compId, 'layers', layerId, 'props', 'remap');
  if (change.kind === 'none') return l.props?.remap === undefined ? [] : [{ op: 'remove', path }];
  const from = l.in ?? 0, to = l.out ?? c.duration;
  if (at <= from || at >= to) return [];
  const r4 = (x: number) => +x.toFixed(4), here = innerAt(at);
  // the pace now, read just before `at`, carried on after it by the factor
  const pace = (here - innerAt(Math.max(from, at - 0.1))) / Math.min(0.1, at - from);
  const end = change.kind === 'freeze' ? here : here + (to - at) * pace * change.factor;
  const before = (keysOfRemap(l.props?.remap) ?? [{ t: from, v: innerAt(from) }]).filter((k) => k.t < at - 1e-6);
  const keys = [...before, { t: r4(at), v: r4(here) }, { t: r4(to), v: r4(Math.max(0, end)) }].map((k) => ({ ...k, ease: 'linear' }));
  return [{ op: l.props?.remap === undefined ? 'add' : 'replace', path, value: { $k: keys } }];
}

const keysOfRemap = (raw: unknown): { t: number; v: number }[] | null =>
  raw && typeof raw === 'object' && Array.isArray((raw as { $k?: unknown }).$k) ? ((raw as { $k: { t: number; v: number }[] }).$k).map((k) => ({ t: k.t, v: k.v })) : null;

/** the inner time along a clip, `n` samples from its in point to its out point, each 0 to 1 of the inner composition's duration: the preview drawn under the clip */
export function timeCurveSamples(innerAt: (t: number) => number, from: number, to: number, duration: number, n = 48): [number, number][] {
  if (to <= from || duration <= 0) return [];
  return Array.from({ length: n + 1 }, (_, i) => { const t = from + ((to - from) * i) / n; return [i / n, Math.max(0, Math.min(1, innerAt(t) / duration))] as [number, number]; });
}
