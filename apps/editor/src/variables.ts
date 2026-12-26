// The project's variables (plan I13): the values a text's {{fields}} read, each with a sample that stands in for it
// while it has none. Kept in meta.variables, changed as one operation, so a change is one undo.

import { projectVariables, type Op, type ProjectVariable, type TrammeDoc } from '@tramme/core';

export interface VariableRow { name: string; value: string; sample: string }

/** the variables as rows: a name, its value, its sample (empty when it has none) */
export function variableRows(doc: TrammeDoc): VariableRow[] {
  return Object.entries(projectVariables(doc)).map(([name, v]) => (typeof v === 'object' && v !== null
    ? { name, value: v.value == null ? '' : String(v.value), sample: v.sample == null ? '' : String(v.sample) }
    : { name, value: String(v), sample: '' }));
}

/** a name a field can read: letters, digits, _ and -, no dot (a dot reads a data asset's cell) nor braces */
export const variableName = (s: string) => s.trim().replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^_+|_+$/g, '');

/** a row written back: a plain value when it has no sample, else its value and its sample */
const written = (r: VariableRow): ProjectVariable => (r.sample ? { ...(r.value ? { value: r.value } : {}), sample: r.sample } : r.value);

/** the operation that writes the variables as these rows (an empty name drops its row; the first of a name wins) */
export function variablesOps(doc: TrammeDoc, rows: VariableRow[]): Op[] {
  const out: Record<string, ProjectVariable> = {};
  for (const r of rows) { const n = variableName(r.name); if (n && !(n in out)) out[n] = written({ ...r, name: n }); }
  const had = doc.meta.variables !== undefined;
  if (!Object.keys(out).length) return had ? [{ op: 'remove', path: '/meta/variables' }] : [];
  return [{ op: had ? 'replace' : 'add', path: '/meta/variables', value: out }];
}

/** a name not taken yet: name, name-2, name-3... */
export function freeVariableName(doc: TrammeDoc, base = 'value'): string {
  const taken = projectVariables(doc);
  if (!(base in taken)) return base;
  let i = 2;
  while (`${base}-${i}` in taken) i++;
  return `${base}-${i}`;
}
