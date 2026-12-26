// Keeping a project tidy (plan L9): a colour, a note or the discreet mark on layers, and the discreet layers left out of
// the lists while they are hidden.

import { pointer, type Composition, type Layer, type Op } from '@tramme/core';

export type LayerLabel = 'color' | 'note' | 'shy';

/** a field set on each of these layers (taken off when empty, false or undefined); nothing for a layer already so */
export function layersFieldOps(c: Composition, compId: string, ids: readonly string[], field: LayerLabel, value: string | boolean | undefined): Op[] {
  const v = typeof value === 'string' ? value.trim() : value;
  return ids.filter((id) => c.layers[id]).flatMap((id): Op[] => {
    const had = c.layers[id][field], path = pointer('compositions', compId, 'layers', id, field);
    if (v === undefined || v === '' || v === false) return had === undefined ? [] : [{ op: 'remove', path }];
    return had === v ? [] : [{ op: 'add', path, value: v }];
  });
}

/** the rows of a layer list without the discreet layers (and what they hold) while those are hidden */
export function withoutShy<T extends { id: string; layer: Layer; parent: string | null }>(items: readonly T[], hide: boolean): T[] {
  if (!hide) return [...items];
  const gone = new Set<string>();
  return items.filter((it) => {
    if (it.layer.shy || (it.parent && gone.has(it.parent))) { gone.add(it.id); return false; }
    return true;
  });
}

/** whether the composition has a discreet layer (the button that hides them shows then) */
export const hasShy = (c: Composition) => Object.values(c.layers).some((l) => l.shy);
