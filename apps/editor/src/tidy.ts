// Keeping a project tidy (plan L9): a colour, a note or the discreet mark on layers, and the discreet layers left out of
// the lists while they are hidden.

import { animatedProps, pointer, type Composition, type Layer, type Op } from '@tramme/core';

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

// ── filters, names in series, order by time (plan L9.2) ──────

export type LayerFilter = 'animated' | 'text' | 'hidden' | 'problem';
export const LAYER_FILTERS: LayerFilter[] = ['animated', 'text', 'hidden', 'problem'];

/** whether a layer passes a filter of the list: animated, a text, hidden (or discreet), or with a problem the checks found */
export function passes(id: string, layer: Layer, filter: LayerFilter, problems: ReadonlySet<string> = new Set()): boolean {
  if (filter === 'animated') return animatedProps(layer).length > 0;
  if (filter === 'text') return layer.type === 'text' || layer.type.startsWith('text.') || layer.type === 'captions';
  if (filter === 'hidden') return layer.visible === false || !!layer.shy;
  return problems.has(id);
}

/** the names of a series: `{n}` the number (`{nn}` with a zero before it under 10), counted from `start`; a template without it gets " {n}" */
export function seriesNames(template: string, count: number, start = 1): string[] {
  const base = /\{n+\}/.test(template) ? template : `${template.trim()} {n}`;
  return Array.from({ length: count }, (_, i) => base.replace(/\{(n+)\}/g, (_m, ns: string) => String(start + i).padStart(ns.length, '0')).trim());
}

/** these layers renamed in series, in the order given (the list's, top first) */
export function renameSeriesOps(c: Composition, compId: string, ids: readonly string[], template: string): Op[] {
  const chosen = ids.filter((id) => c.layers[id]), names = seriesNames(template, chosen.length);
  return chosen.flatMap((id, i): Op[] => (c.layers[id].name === names[i] ? [] : [{ op: 'add', path: pointer('compositions', compId, 'layers', id, 'name'), value: names[i] }]));
}

/** these layers put in order of their start in their list (the earliest at the top of the list), each among its own siblings; the others stay where they are */
export function sortByStartOps(c: Composition, compId: string, ids: readonly string[]): Op[] {
  const chosen = new Set(ids.filter((id) => c.layers[id])), ops: Op[] = [];
  const lists: [string[], string[]][] = [[c.order, ['order']], ...Object.entries(c.layers).filter(([, l]) => l.children).map(([id, l]): [string[], string[]] => [l.children!, ['layers', id, 'children']])];
  for (const [list, where] of lists) {
    const slots = list.map((id, i) => (chosen.has(id) ? i : -1)).filter((i) => i >= 0);
    if (slots.length < 2) continue;
    // the list is drawn bottom to top and shown top first: the latest start goes in the first slot
    const sorted = slots.map((i) => list[i]).sort((a, b) => (c.layers[b].in ?? 0) - (c.layers[a].in ?? 0));
    const next = [...list];
    slots.forEach((slot, k) => { next[slot] = sorted[k]; });
    if (next.some((id, i) => id !== list[i])) ops.push({ op: 'replace', path: pointer('compositions', compId, ...where), value: next });
  }
  return ops;
}
