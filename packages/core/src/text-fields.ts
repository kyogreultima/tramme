// Text bound to data (plan I13): {{price}} in a text reads a value where it is shown. A field names, in this order,
// a column of the data row the layer is drawn for (an instance of a distribution over a data asset), a parameter of
// the component it sits in, a variable of the project (meta.variables), a cell of a data asset ({{sales.total}},
// {{sales.3.total}}: the third row), or what the film knows at that instant: {{time}}, {{frame}}, {{chapter}},
// {{title}}. A pattern after a bar writes a number its way: {{price|0.00 €}}. A field nothing gives stays written
// as it is, its name in its braces, and the checks name it; a variable's sample value stands in for its value
// while it has none, so a layout can be judged before the data comes.

import { chaptersOf } from './chapters.ts';
import { formatValue } from './events.ts';
import { isRuns, type TextRun } from './rich-text.ts';
import type { Marker, TrammeDoc } from './types.ts';

/** a variable of the project: a value, or a value and the sample that stands in for it while it has none */
export type ProjectVariable = string | number | { value?: string | number | null; sample?: string | number | null; description?: string };

export const FIELD = /\{\{\s*([^{}|]+?)\s*(?:\|\s*([^{}]*?)\s*)?\}\}/g;
/** what the film knows at an instant, by name */
export const BUILTIN_FIELDS = ['time', 'frame', 'chapter', 'title'] as const;

export interface FieldScope {
  /** the row of a data asset the layer is drawn for */
  row?: unknown;
  /** the component's parameters (their values, else their defaults) */
  params?: Record<string, unknown>;
  /** the project's variables (meta.variables) */
  variables?: Record<string, ProjectVariable>;
  /** a data asset's content by its id */
  data?: (assetId: string) => unknown;
  /** composition time (s) and frame */
  t?: number;
  frame?: number;
  markers?: Marker[];
  title?: string;
}

/** the names a text reads, once each */
export function fieldNames(text: unknown): string[] {
  const s = isRuns(text) ? text.map((r) => r.text).join('') : typeof text === 'string' ? text : '';
  if (!s.includes('{{')) return [];
  return [...new Set([...s.matchAll(FIELD)].map((m) => m[1]))];
}

/** the project's variables, as written in its meta */
export const projectVariables = (doc: Pick<TrammeDoc, 'meta'>): Record<string, ProjectVariable> => {
  const v = doc.meta?.variables;
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, ProjectVariable>) : {};
};

const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const present = (v: unknown) => v !== undefined && v !== null && v !== '';

/** the rows of a data asset: a list of rows, or a table brought in (plan P1, { columns, rows }) */
export const tableRows = (v: unknown): unknown[] | null => (Array.isArray(v) ? v : v && typeof v === 'object' && Array.isArray((v as { rows?: unknown }).rows) ? (v as { rows: unknown[] }).rows : null);

/** a cell of a data asset: asset.column (the first row) or asset.N.column (row N, from 1) */
function cellOf(name: string, data?: FieldScope['data']): unknown {
  const parts = name.split('.');
  if (parts.length < 2 || !data) return undefined;
  const rows = tableRows(data(parts[0]));
  if (!rows) return undefined;
  const n = parts.length >= 3 && /^\d+$/.test(parts[1]) ? Number(parts[1]) - 1 : 0;
  const row = rows[n] as Record<string, unknown> | undefined;
  return row && typeof row === 'object' ? row[parts.slice(parts.length >= 3 && /^\d+$/.test(parts[1]) ? 2 : 1).join('.')] : undefined;
}

/** what a field reads in a scope: its value, whether it is only a sample, or nothing */
export function fieldValue(name: string, scope: FieldScope): { value: unknown; sample?: boolean } | null {
  const row = scope.row as Record<string, unknown> | undefined;
  if (row && typeof row === 'object' && present(row[name])) return { value: row[name] };
  if (scope.params && present(scope.params[name])) return { value: scope.params[name] };
  const v = scope.variables?.[name];
  if (v !== undefined) {
    if (typeof v !== 'object' || v === null) return present(v) ? { value: v } : null;
    if (present(v.value)) return { value: v.value };
    if (present(v.sample)) return { value: v.sample, sample: true };
  }
  const cell = cellOf(name, scope.data);
  if (present(cell)) return { value: cell };
  switch (name) {
    case 'time': return { value: mmss(Math.max(0, scope.t ?? 0)) };
    case 'frame': return { value: scope.frame ?? 0 };
    case 'title': return present(scope.title) ? { value: scope.title } : null;
    case 'chapter': {
      const at = (scope.t ?? 0) + 1e-6, list = chaptersOf(scope.markers).filter((c) => c.t <= at);
      return list.length ? { value: list[list.length - 1].title } : null;
    }
  }
  return null;
}

/** a field's value written: through its pattern when it has one and reads as a number */
function written(value: unknown, pattern?: string): string {
  if (pattern) {
    const n = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
    if (Number.isFinite(n)) return formatValue(n, pattern);
  }
  return String(value);
}

/** a text with its fields filled where something gives them; those nothing gives left as written, and named */
export function fillFields<T extends string | TextRun[]>(text: T, scope: FieldScope): { text: T; missing: string[]; samples: string[] } {
  const missing = new Set<string>(), samples = new Set<string>();
  const fill = (s: string) => (s.includes('{{') ? s.replace(FIELD, (all, name: string, pattern?: string) => {
    const v = fieldValue(name, scope);
    if (!v) { missing.add(name); return all; }
    if (v.sample) samples.add(name);
    return written(v.value, pattern);
  }) : s);
  const out = (isRuns(text) ? text.map((r) => ({ ...r, text: fill(r.text) })) : fill(text as string)) as T;
  return { text: out, missing: [...missing], samples: [...samples] };
}
