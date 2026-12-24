// How a JSON setting is edited (plan C8): its shape, declared on the setting (`shape`, `items`) or
// read from its value, picks an editor (a table, a list, colour swatches, a field per key, a few
// numbers side by side) so that nobody has to type JSON; the raw JSON stays one step away, its error
// shown at the line. Pure: the inspector's JsonEditor draws what this decides.

import { isColor, type PropDef } from '@tramme/core';

/** what a cell of a table, or a field, holds */
export type CellType = 'number' | 'string' | 'bool' | 'color' | 'nested';
export interface Column { key: string; type: CellType }

export type JsonShape =
  /** a few numbers side by side, named ([x, y], [width, height, depth], [x0, y0, x1, y1]) */
  | { kind: 'tuple'; labels: string[] }
  /** a list of plain values, one per line */
  | { kind: 'numbers' } | { kind: 'strings' }
  /** colours as swatches */
  | { kind: 'colors' }
  /** rows of plain values under named columns (objects of the same keys, or [x, y] pairs) */
  | { kind: 'table'; columns: Column[]; pairs: boolean }
  /** a list of elements each edited on its own (objects with other things in them) */
  | { kind: 'list' }
  /** an object: a field per key */
  | { kind: 'keyvalue' }
  /** a single plain value */
  | { kind: 'value' };

const TUPLES: Record<string, string[]> = { point: ['X', 'Y'], size3: ['W', 'H', 'D'], box: ['X0', 'Y0', 'X1', 'Y1'] };

const plain = (v: unknown) => v === null || ['number', 'string', 'boolean'].includes(typeof v);
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isEmpty = (v: unknown) => v === null || v === undefined || (Array.isArray(v) && !v.length) || (isObject(v) && !Object.keys(v).length);

/** the type of a cell from the values a column holds (null and absent cells say nothing) */
export function cellType(values: unknown[]): CellType {
  const seen = values.filter((v) => v !== null && v !== undefined);
  if (!seen.length) return 'string';
  if (seen.some((v) => !plain(v))) return 'nested';
  if (seen.every((v) => typeof v === 'number')) return 'number';
  if (seen.every((v) => typeof v === 'boolean')) return 'bool';
  if (seen.every((v) => typeof v === 'string' && (isColor(v) || /^@[\w-]+$/.test(v)))) return 'color';
  return 'string';
}

/** the columns of rows of objects: every key in the order it first appears, typed by what it holds */
export function columnsOf(rows: Record<string, unknown>[], declared?: PropDef['items']): Column[] {
  const keys: string[] = [];
  const schema = declared && !('type' in declared) ? declared as Record<string, PropDef> : null;
  for (const k of Object.keys(schema ?? {})) keys.push(k);
  for (const r of rows) for (const k of Object.keys(r)) if (!keys.includes(k)) keys.push(k);
  return keys.map((key) => {
    const d = schema?.[key];
    const type: CellType = d ? (d.type === 'number' ? 'number' : d.type === 'bool' ? 'bool' : d.type === 'color' ? 'color' : d.type === 'string' || d.type === 'enum' || d.type === 'asset' ? 'string' : 'nested') : cellType(rows.map((r) => r[key]));
    return { key, type };
  });
}

/**
 * The editor a JSON setting gets: the shape the setting declares (`shape`, with `items` for the
 * elements), else the one its value (or its default, when the value is empty) reads as.
 */
export function shapeOf(def: Partial<Pick<PropDef, 'shape' | 'items' | 'default'>>, value: unknown): JsonShape {
  const v = isEmpty(value) && !isEmpty(def.default) ? def.default : value;
  switch (def.shape) {
    case 'point': case 'size3': case 'box': return { kind: 'tuple', labels: TUPLES[def.shape] };
    case 'colors': return { kind: 'colors' };
    case 'keyvalue': return { kind: 'keyvalue' };
    case 'table': {
      const rows = Array.isArray(v) ? v : [];
      const pairs = rows.length > 0 && rows.every(Array.isArray);
      return { kind: 'table', pairs, columns: pairs ? pairColumns(rows as unknown[][]) : columnsOf(rows.filter(isObject), def.items) };
    }
    case 'list': {
      const item = def.items && 'type' in def.items ? def.items as PropDef : null;
      if (item?.type === 'number') return { kind: 'numbers' };
      if (item?.type === 'string' || item?.type === 'enum') return { kind: 'strings' };
      if (item?.type === 'color') return { kind: 'colors' };
      return { kind: 'list' };
    }
  }
  if (Array.isArray(v)) {
    if (!v.length) return { kind: 'list' };
    if (v.every((x) => typeof x === 'number')) return v.length >= 2 && v.length <= 4 && isTupleDefault(def.default, v.length) ? { kind: 'tuple', labels: v.length === 2 ? TUPLES.point : v.length === 3 ? TUPLES.size3 : TUPLES.box } : { kind: 'numbers' };
    if (v.every((x) => typeof x === 'string')) return v.every((x) => isColor(x) || /^@[\w-]+$/.test(x)) ? { kind: 'colors' } : { kind: 'strings' };
    if (v.every((x) => Array.isArray(x) && x.every((y) => typeof y === 'number'))) return { kind: 'table', pairs: true, columns: pairColumns(v as number[][]) };
    if (v.every(isObject) && v.every((x) => Object.values(x).every(plain))) return { kind: 'table', pairs: false, columns: columnsOf(v as Record<string, unknown>[], def.items) };
    return { kind: 'list' };
  }
  if (isObject(v)) return { kind: 'keyvalue' };
  return isEmpty(v) && def.items && !('type' in def.items) ? { kind: 'table', pairs: false, columns: columnsOf([], def.items) } : v === null || v === undefined ? { kind: 'list' } : { kind: 'value' };
}

/** a list of numbers is a tuple when the default is one of that length (a box, a size), not a series; inside another value (no default), two or three numbers are a point */
const isTupleDefault = (d: unknown, n: number) => (d === undefined ? n <= 3 : Array.isArray(d) && d.length === n && d.every((x) => typeof x === 'number'));

/** the columns of [x, y] pairs: as many as the longest row, named x, y, z when there are up to three */
function pairColumns(rows: unknown[][]): Column[] {
  const n = Math.max(1, ...rows.map((r) => r.length));
  return Array.from({ length: n }, (_, i) => ({ key: n <= 3 ? 'xyz'[i] : String(i + 1), type: 'number' as const }));
}

/** a cell typed back into its column's type: a number read the French way too (« 1,5 »), yes/no, empty as absent */
export function coerce(text: string, type: CellType): unknown {
  const s = text.trim();
  if (type === 'number') {
    if (!s) return null;
    const n = Number(s.replace(/\s/g, '').replace(/,(?=\d+$)/, '.'));
    return Number.isFinite(n) ? n : s;
  }
  if (type === 'bool') return /^(true|yes|oui|vrai|1|x)$/i.test(s);
  if (type === 'nested') { try { return JSON.parse(s); } catch { return s; } }
  return s;
}

/** a grid pasted from a spreadsheet or read from a CSV: tab-separated, else comma or semicolon, quotes understood */
export function parseGrid(text: string): string[][] {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  if (!lines) return [];
  const sep = lines.includes('\t') ? '\t' : (lines.split('\n')[0].split(';').length > lines.split('\n')[0].split(',').length ? ';' : ',');
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < lines.length; i++) {
    const ch = lines[i];
    if (quoted) {
      if (ch === '"' && lines[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && !cell) quoted = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  row.push(cell); rows.push(row);
  return rows;
}

/**
 * Rows of a table from a pasted grid: the first line is taken for the column names when it names
 * columns the table has, or when it is words over a body of numbers; the cells typed by their column.
 */
export function rowsFromGrid(grid: string[][], columns: Column[], pairs: boolean): unknown[] {
  if (!grid.length) return [];
  const first = grid[0].map((c) => c.trim());
  const known = first.filter((c) => columns.some((col) => col.key.toLowerCase() === c.toLowerCase())).length;
  const wordsOverNumbers = grid.length > 1 && first.every((c) => c && !Number.isFinite(Number(c.replace(',', '.')))) && grid[1].some((c) => Number.isFinite(Number(c.trim().replace(',', '.'))) && c.trim() !== '');
  const header = !pairs && (known > 0 || wordsOverNumbers);
  const keys = header ? first : columns.map((c) => c.key);
  const body = header ? grid.slice(1) : grid;
  const typeOf = (key: string, cells: string[]) => columns.find((c) => c.key.toLowerCase() === key.toLowerCase())?.type ?? (cells.every((x) => !x.trim() || Number.isFinite(Number(x.trim().replace(',', '.')))) ? 'number' : 'string');
  const types = keys.map((k, i) => typeOf(k, body.map((r) => r[i] ?? '')));
  return body.filter((r) => r.some((c) => c.trim())).map((r) => {
    if (pairs) return r.map((c) => coerce(c, 'number'));
    const o: Record<string, unknown> = {};
    keys.forEach((k, i) => {
      const name = columns.find((c) => c.key.toLowerCase() === k.toLowerCase())?.key ?? k;
      const v = coerce(r[i] ?? '', types[i]);
      if (v !== null && v !== '') o[name] = v;
    });
    return o;
  });
}

/** where JSON text fails to parse: the line and column (1-based) and the parser's words, or null when it parses */
export function jsonError(text: string): { line: number; column: number; message: string } | null {
  try { JSON.parse(text); return null; } catch (e) {
    const message = (e as Error).message;
    const lc = /line (\d+) column (\d+)/.exec(message);
    if (lc) return { line: Number(lc[1]), column: Number(lc[2]), message };
    const at = /position (\d+)/.exec(message);
    const pos = at ? Number(at[1]) : text.length;
    const before = text.slice(0, pos).split('\n');
    return { line: before.length, column: before[before.length - 1].length + 1, message };
  }
}
