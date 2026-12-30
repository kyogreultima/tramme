// A message about some layers alone (plan R6): what its proposals may change.

import type { Op, TrammeDoc } from '@tramme/core';

/** a message asked about some layers only (plan R6): what it may change */
export interface LayerScope { comp: string; layers: string[]; names: string[] }

/**
 * Why an operation reaches past the layers a message is about, or null when it does not: those layers (and what
 * they hold), new layers put in the composition, new compositions, media and colours are allowed; another layer
 * that was there, the composition's settings, an existing medium or colour are refused. `doc`: the document as the
 * message found it.
 */
export function outOfLayers(op: Op, scope: LayerScope, doc: TrammeDoc): string | null {
  const parts = op.path.split('/').slice(1).map((x) => x.replace(/~1/g, '/').replace(/~0/g, '~'));
  const [section, id, sub, lid] = parts;
  const about = `this message is about ${scope.names.map((n) => `"${n}"`).join(', ')} only: change ${scope.layers.length > 1 ? 'them' : 'it'}, or add new layers`;
  if (section === 'compositions') {
    if (id !== undefined && !doc.compositions[id]) return null;
    if (id !== scope.comp) return about;
    const c = doc.compositions[scope.comp];
    if (sub === 'layers' && lid !== undefined) {
      if (scope.layers.includes(lid) || !c.layers[lid]) return null;
      // a layer inside one of them (a group's child)
      const inside = (x: string): boolean => scope.layers.some((s) => (c.layers[s]?.children ?? []).includes(x) || (c.layers[s]?.children ?? []).some((ch) => (c.layers[ch]?.children ?? []).includes(x)));
      return inside(lid) ? null : about;
    }
    // a new layer's place in the order
    if (sub === 'order' && op.op === 'add' && typeof (op as { value?: unknown }).value === 'string' && !c.layers[(op as { value: string }).value]) return null;
    return about;
  }
  if (section === 'assets' || section === 'tokens') {
    const had = id !== undefined && (doc as unknown as Record<string, Record<string, unknown> | undefined>)[section]?.[id] !== undefined;
    return id === undefined || had ? about : null;
  }
  if (section === 'plugins' && op.op === 'add') return null;
  return about;
}
