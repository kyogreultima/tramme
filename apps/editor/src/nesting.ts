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
