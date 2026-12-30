// A proposal of the assistant seen part by part before it is accepted (plan R3): what it does to each layer of the
// composition shown (added, changed, removed) and to the rest of the project, each part taken or left on its own.
// A part is taken from the proposed film as it would be (version-compare's takeLayer: the layer with what it
// names), so taking one never depends on the parts left.

import { applyOps, removeLayer, type Op, type TrammeDoc } from '@tramme/core';
import { takeLayer } from './version-compare.ts';

export type PartState = 'added' | 'changed' | 'removed';
/** a layer the proposal touches, or (id null) the rest of the project */
export interface ProposalPart { id: string | null; name: string; state: PartState }

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** the group a layer sits in, if any */
const parentOf = (doc: TrammeDoc, compId: string, id: string) => Object.entries(doc.compositions[compId]?.layers ?? {}).find(([, l]) => l.children?.includes(id))?.[0];

/** the ops of a proposal that are not about the layers of `compId` (its tokens, media, other compositions, settings) */
export function restOps(ops: Op[], compId: string, added: Set<string>): Op[] {
  const layers = `/compositions/${compId}/layers/`, order = `/compositions/${compId}/order`;
  return ops.filter((o) => {
    if (o.path.startsWith(layers)) return false;
    // a layer added or removed puts or takes its id in the order: that goes with its part
    if (o.path.startsWith(order) && (o.op === 'remove' || (o.op === 'add' && typeof (o as { value?: unknown }).value === 'string' && added.has((o as { value: string }).value)))) return false;
    return true;
  });
}

/** what the proposal does, layer by layer in the order of the composition, then the rest of the project when it touches more */
export function proposalParts(before: TrammeDoc, after: TrammeDoc, compId: string, ops: Op[]): ProposalPart[] {
  const a = before.compositions[compId], b = after.compositions[compId];
  if (!a || !b) return [{ id: null, name: '', state: 'changed' }];
  const out: ProposalPart[] = [];
  const order = [...new Set([...Object.keys(b.layers), ...Object.keys(a.layers)])];
  for (const id of order) {
    const was = a.layers[id], now = b.layers[id];
    if (was && now && !same(was, now)) out.push({ id, name: now.name ?? id, state: 'changed' });
    // added: on its own, or in a group that was there (a group added brings its layers)
    else if (!was && now) { const p = parentOf(after, compId, id); if (!p || a.layers[p]) out.push({ id, name: now.name ?? id, state: 'added' }); }
    else if (was && !now) { const p = parentOf(before, compId, id); if (!p || b.layers[p]) out.push({ id, name: was.name ?? id, state: 'removed' }); }
  }
  const added = new Set(out.filter((p) => p.state === 'added').map((p) => p.id!));
  if (restOps(ops, compId, added).length) out.push({ id: null, name: '', state: 'changed' });
  return out;
}

/** the changes that take one part of the proposed film into `doc` */
export function partOps(doc: TrammeDoc, after: TrammeDoc, compId: string, part: ProposalPart, ops: Op[]): Op[] {
  if (part.id === null) {
    const added = new Set(Object.keys(after.compositions[compId]?.layers ?? {}).filter((id) => !doc.compositions[compId]?.layers[id]));
    return restOps(ops, compId, added);
  }
  if (part.state === 'removed') return doc.compositions[compId]?.layers[part.id] ? removeLayer(doc, compId, part.id) : [];
  return takeLayer(doc, after, compId, part.id);
}

const key = (p: ProposalPart) => `${p.id ?? ''}|${p.state}`;
export const partKey = key;

/** the proposal left after some parts were taken or left: the parts still open, taken one after the other onto `doc` */
export function remainingOps(doc: TrammeDoc, after: TrammeDoc, compId: string, open: ProposalPart[], ops: Op[]): Op[] {
  let d = doc;
  const out: Op[] = [];
  for (const part of open) {
    const more = partOps(d, after, compId, part, ops);
    if (!more.length) continue;
    try { d = applyOps(d, more).doc; out.push(...more); } catch { /* a part that no longer applies is left */ }
  }
  return out;
}
