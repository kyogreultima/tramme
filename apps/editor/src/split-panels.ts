// The panels of a split screen once laid (plan N15): two swapped by dragging one onto the other, their media changing
// places while each panel keeps its place, size, shape and effects; the sound taken from one panel, the others muted.

import { pointer, type Composition, type Layer, type Op, type TrammeDoc, type Vec2 } from '@tramme/core';

/** a panel of a split screen, as the split screen tool names them */
export const isPanel = (id: string) => /^split-panel-\d+/.test(id);

/** where a panel ends up: its position once it has slid in (the last key), and its size */
function placeOf(l: Layer): { at: Vec2; size: Vec2 } | null {
  const p = l.transform?.position as unknown, size = l.props?.size as unknown;
  const at = Array.isArray(p) ? p : p && typeof p === 'object' && Array.isArray((p as { $k?: { v: unknown }[] }).$k) ? (p as { $k: { v: unknown }[] }).$k.at(-1)?.v : null;
  return Array.isArray(at) && Array.isArray(size) ? { at: at as Vec2, size: size as Vec2 } : null;
}

/** the panel under a point of the picture, the topmost first, but `except` */
export function panelAt(c: Composition, p: Vec2, except?: string): string | null {
  for (const id of [...c.order].reverse()) {
    if (id === except || !isPanel(id) || !c.layers[id]) continue;
    const place = placeOf(c.layers[id]);
    if (place && Math.abs(p[0] - place.at[0]) <= place.size[0] / 2 && Math.abs(p[1] - place.at[1]) <= place.size[1] / 2) return id;
  }
  return null;
}

const MEDIA_KEYS = ['image', 'video', 'muted', 'start', 'rate', 'focus'] as const;

/** two panels' media exchanged: each keeps its place, size, shape, timing and effects */
export function swapPanelsOps(doc: TrammeDoc, compId: string, a: string, b: string): Op[] {
  const c = doc.compositions[compId], la = c?.layers[a], lb = c?.layers[b];
  if (!la || !lb || a === b) return [];
  const carry = (from: Layer, to: Layer): Layer => {
    const props = { ...to.props };
    for (const k of MEDIA_KEYS) { if (from.props && k in from.props) props[k] = from.props[k]; else delete props[k]; }
    return { ...to, type: from.type, name: from.name, props };
  };
  return [
    { op: 'replace', path: pointer('compositions', compId, 'layers', a), value: carry(lb, la) },
    { op: 'replace', path: pointer('compositions', compId, 'layers', b), value: carry(la, lb) },
  ];
}

/** the sound of the split screen heard from this panel alone: its video unmuted, the other panels' muted */
export function soundFromOps(doc: TrammeDoc, compId: string, id: string): Op[] {
  const c = doc.compositions[compId], ops: Op[] = [];
  for (const [pid, l] of Object.entries(c?.layers ?? {})) {
    if (!isPanel(pid) || l.type !== 'video') continue;
    const muted = pid !== id;
    if ((l.props?.muted ?? false) !== muted) ops.push({ op: 'add', path: pointer('compositions', compId, 'layers', pid, 'props', 'muted'), value: muted });
  }
  return ops;
}
