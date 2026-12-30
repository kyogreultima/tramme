// Linked formats (plan S5.2): the compositions of one film's formats (the film, and those whose `linked` names it) share their
// content. A change made in one of them (a text, a colour, a picture, an effect, a timing, a layer added or removed, the order,
// the length, the markers) is made in the others in the same step, so one undo takes it back everywhere. Where a layer stands
// and how large it is (its position, scale and anchor, the size of its box) belong to each format and are never carried over;
// a layer added to one is placed in the others by the frame's centre, at the scale of their short sides.

import { applyOps, type Composition, type Layer, type Op, type TrammeDoc } from '@tramme/core';

/** what belongs to each format: the place and the size */
const PLACE = ['position', 'scale', 'anchor'] as const;
const SIZE = ['size', 'width', 'height'] as const;
/** what a composition shares with its formats */
const SHARED = ['duration', 'fps', 'background', 'markers', 'sound', 'motionBlur', 'effects', 'fitContent', 'params'] as const;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const compOf = (path: string) => /^\/compositions\/([^/]+)/.exec(path)?.[1]?.replace(/~1/g, '/').replace(/~0/g, '~');

/** the compositions of a film's formats: the film first, then those linked to it */
export function familyOf(doc: TrammeDoc, compId: string): string[] {
  const c = doc.compositions[compId];
  if (!c) return [];
  const head = c.linked && doc.compositions[c.linked] ? c.linked : compId;
  const linked = Object.entries(doc.compositions).filter(([id, x]) => id !== head && x.linked === head).map(([id]) => id);
  return linked.length ? [head, ...linked] : [];
}

/** a layer of another format with the content of `next`, its own place and size kept (or, new there, placed by the centre) */
function carried(next: Layer, own: Layer | undefined, from: Composition, to: Composition): Layer {
  const out = structuredClone(next);
  if (own) {
    const t = { ...(out.transform ?? {}) } as Record<string, unknown>, mine = (own.transform ?? {}) as Record<string, unknown>;
    for (const k of PLACE) { if (mine[k] === undefined) delete t[k]; else t[k] = structuredClone(mine[k]); }
    out.transform = t;
    if (out.props || own.props) {
      const p = { ...(out.props ?? {}) } as Record<string, unknown>, theirs = (own.props ?? {}) as Record<string, unknown>;
      for (const k of SIZE) { if (theirs[k] === undefined) delete p[k]; else p[k] = structuredClone(theirs[k]); }
      out.props = p as Layer['props'];
    }
    return out;
  }
  // new in this format: moved with the centre, scaled as the short sides
  const s = Math.min(to.width, to.height) / Math.min(from.width, from.height);
  const pos = out.transform?.position;
  if (Array.isArray(pos) && typeof pos[0] === 'number') {
    out.transform = { ...out.transform, position: [to.width / 2 + s * (pos[0] - from.width / 2), to.height / 2 + s * ((pos[1] as number) - from.height / 2)] };
  }
  return out;
}

/** the order of one format made the other's: their own layers where they are, the shared ones in the new order */
function orderLike(next: string[], own: string[], layers: Record<string, unknown>): string[] {
  return next.filter((id) => id in layers).concat(own.filter((id) => !next.includes(id) && id in layers));
}

/**
 * The operations that carry a change made in one format to the others of its film: `ops` as they will be applied to `doc`.
 * Nothing when no composition they touch has formats.
 */
export function linkedOps(doc: TrammeDoc, ops: Op[]): Op[] {
  const touched = [...new Set(ops.map((o) => compOf(o.path)).filter((x): x is string => !!x))];
  if (!touched.some((id) => familyOf(doc, id).length || doc.compositions[id]?.linked)) return [];
  let next: TrammeDoc;
  try { next = applyOps(doc, ops).doc; } catch { return []; }
  const out: Op[] = [];
  for (const cid of touched) {
    const before = doc.compositions[cid], after = next.compositions[cid];
    // a film removed: its first format becomes the film the others are linked to
    if (before && !after) {
      const rest = Object.entries(next.compositions).filter(([, x]) => x.linked === cid).map(([id]) => id);
      if (rest.length) {
        out.push({ op: 'remove', path: `/compositions/${rest[0]}/linked` });
        for (const id of rest.slice(1)) out.push({ op: 'replace', path: `/compositions/${id}/linked`, value: rest[0] });
      }
      continue;
    }
    if (!before || !after) continue;
    for (const sib of familyOf(next, cid)) {
      if (sib === cid || touched.includes(sib)) continue;
      const theirs = next.compositions[sib];
      const at = (...k: string[]) => `/compositions/${sib}/${k.join('/')}`;
      // the layers: added, changed (their content), removed
      for (const [lid, L] of Object.entries(after.layers)) {
        if (same(before.layers[lid], L)) continue;
        const own = theirs.layers[lid], value = carried(L, own, after, theirs);
        if (!same(own, value)) out.push({ op: own ? 'replace' : 'add', path: at('layers', lid), value });
      }
      for (const lid of Object.keys(before.layers)) if (!(lid in after.layers) && lid in theirs.layers) out.push({ op: 'remove', path: at('layers', lid) });
      // the order, once the layers are as they will be
      if (!same(before.order, after.order) || Object.keys(before.layers).length !== Object.keys(after.layers).length) {
        const layers = { ...theirs.layers, ...Object.fromEntries(Object.keys(after.layers).map((k) => [k, true])) };
        for (const lid of Object.keys(before.layers)) if (!(lid in after.layers)) delete layers[lid];
        const order = orderLike(after.order, theirs.order, layers);
        if (!same(order, theirs.order)) out.push({ op: 'replace', path: at('order'), value: order });
      }
      // what the compositions share
      for (const k of SHARED) {
        if (same(before[k], after[k])) continue;
        if (after[k] === undefined) { if (theirs[k] !== undefined) out.push({ op: 'remove', path: at(k) }); }
        else out.push({ op: theirs[k] === undefined ? 'add' : 'replace', path: at(k), value: structuredClone(after[k]) });
      }
    }
  }
  return out;
}
