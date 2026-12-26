// Setting several layers at once (plan K14): the settings they share, whether a setting holds one value or several
// ("mixed"), and what a field typed into does to each layer: a value for all, or a change made to each one's own
// (+10, -=5, *1.2, /2).

import type { PropDef, PropSchema, Registry } from '@tramme/core';
import { parseNumber } from './number-text.ts';

/** what a number typed does: sets every layer, or changes each one's own value */
export type Edit = { kind: 'set'; v: number } | { kind: 'add'; v: number } | { kind: 'mul'; v: number };

/**
 * A number field's text read: `+10` and `+=10` add, `-=5` takes away, `*1.2` (or `*=`) and `/2` (or `/=`) scale each
 * layer's own value; anything else is a value for all (a sum like 1920/2+40 included; -5 is minus five).
 */
export function parseEdit(text: string): Edit | null {
  const s = text.replace(/\s+/g, '').replace(/,/g, '.');
  const m = /^(\+=?|-=|\*=?|\/=?)(.+)$/.exec(s);
  if (m) {
    const v = parseNumber(m[2]);
    if (v === null) return null;
    const op = m[1][0];
    if (op === '+') return { kind: 'add', v };
    if (op === '-') return { kind: 'add', v: -v };
    if (op === '*') return { kind: 'mul', v };
    return v === 0 ? null : { kind: 'mul', v: 1 / v };
  }
  const v = parseNumber(s);
  return v === null ? null : { kind: 'set', v };
}

/** an edit made to one value */
export const applyEdit = (e: Edit, cur: number) => (e.kind === 'set' ? e.v : e.kind === 'add' ? cur + e.v : cur * e.v);

/** the kinds of settings a field for several layers shows */
const SHOWN = new Set(['number', 'vec2', 'bool', 'enum', 'color', 'paint', 'string']);

/** the settings every one of these kinds has, of the same type (and the same choices), in the first kind's order */
export function sharedSchema(reg: Pick<Registry, 'hasNode' | 'node'>, types: string[]): PropSchema {
  const kinds = [...new Set(types)];
  if (!kinds.length || kinds.some((k) => !reg.hasNode(k))) return {};
  const [first, ...rest] = kinds.map((k) => reg.node(k).props);
  const same = (a: PropDef, b: PropDef | undefined) => !!b && a.type === b.type && (a.type !== 'enum' || JSON.stringify(a.options) === JSON.stringify(b.options)) && a.format === b.format;
  return Object.fromEntries(Object.entries(first).filter(([k, d]) => SHOWN.has(d.type) && d.format !== 'wheel' && !d.hidden && rest.every((s) => same(d, s[k]))));
}

/** the one value several layers hold, or `mixed` when they differ (compared as written) */
export function common<T>(values: T[]): { mixed: false; value: T } | { mixed: true } {
  const first = JSON.stringify(values[0]);
  return values.every((v) => JSON.stringify(v) === first) ? { mixed: false, value: values[0] } : { mixed: true };
}
