// The grid a table is edited in (plan P2): rows under typed columns, changed one step at a time (a cell typed, cells
// pasted at the cursor, a row inserted or removed, the rows sorted, a column given another type), each step undone
// and redone, the numbers of a column summed and averaged. Pure: TableGrid.tsx draws it and moves the cursor.

import { readDate, readNumber, guessDecimal, type TableColumn, type TableColumnType } from '@tramme/project';

export type GridRow = Record<string, unknown>;
export interface GridTable { columns: TableColumn[]; rows: GridRow[] }
export interface Cursor { row: number; col: number }

/** a cell typed by its column: a number read as written (decimal comma or point), a date, yes or no, text; empty: null */
export function typedCell(raw: unknown, type: TableColumnType): unknown {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string') {
    if (type === 'string') return String(raw);
    if (type === 'number') return typeof raw === 'number' ? raw : typeof raw === 'boolean' ? Number(raw) : null;
    if (type === 'bool') return typeof raw === 'boolean' ? raw : typeof raw === 'number' ? raw !== 0 : null;
    return null;
  }
  const s = raw.trim();
  if (!s) return null;
  if (type === 'number') return (readNumber(s, guessDecimal([s])) ?? readNumber(s, ','))?.value ?? null;
  if (type === 'date') return readDate(s);
  if (type === 'bool') return /^(true|vrai|oui|yes|1|x|✓)$/i.test(s) ? true : /^(false|faux|non|no|0)$/i.test(s) ? false : null;
  return raw;
}

/** a cell as the grid writes it in its box */
export function cellText(v: unknown, type: TableColumnType, locale = 'en'): string {
  if (v === null || v === undefined) return '';
  if (type === 'number' && typeof v === 'number') return v.toLocaleString(locale, { maximumFractionDigits: 10, useGrouping: false });
  return String(v);
}

/** the type a column's values read as, for a table given without its columns (a list of rows) */
export function columnsFromRows(rows: GridRow[], declared: { key: string; type?: string }[] = []): TableColumn[] {
  const keys = declared.map((c) => c.key);
  for (const r of rows) for (const k of Object.keys(r ?? {})) if (!keys.includes(k)) keys.push(k);
  return keys.map((key) => {
    const vs = rows.map((r) => r?.[key]).filter((v) => v !== null && v !== undefined && v !== '');
    const given = declared.find((c) => c.key === key)?.type;
    const type: TableColumnType = given === 'number' || given === 'date' || given === 'bool' || given === 'string' ? given
      : vs.length && vs.every((v) => typeof v === 'number') ? 'number' : vs.length && vs.every((v) => typeof v === 'boolean') ? 'bool'
        : vs.length && vs.every((v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) ? 'date' : 'string';
    return { key, type };
  });
}

/**
 * A cell set: typed by its column. What does not read as the column's type is not dropped: the column becomes text,
 * every value kept as it reads.
 */
export function setCell(t: GridTable, at: Cursor, raw: unknown): GridTable {
  let c = t.columns[at.col];
  if (!c) return t;
  let value = typedCell(raw, c.type);
  if (value === null && typeof raw === 'string' && raw.trim() && c.type !== 'string') {
    t = { columns: t.columns.map((x, i) => (i === at.col ? { key: x.key, type: 'string' as const } : x)), rows: t.rows.map((r) => ({ ...r, [c!.key]: r[c!.key] === null || r[c!.key] === undefined ? null : String(r[c!.key]) })) };
    c = t.columns[at.col];
    value = raw;
  }
  const rows = t.rows.slice();
  while (rows.length <= at.row) rows.push(blankRow(t.columns));
  rows[at.row] = { ...rows[at.row], [c.key]: value };
  return { ...t, rows };
}

const blankRow = (columns: TableColumn[]): GridRow => Object.fromEntries(columns.map((c) => [c.key, null]));

/** a blank row before row i (after the last when i is the length) */
export const insertRow = (t: GridTable, i: number): GridTable => ({ ...t, rows: [...t.rows.slice(0, i), blankRow(t.columns), ...t.rows.slice(i)] });
/** rows from..to (both kept in order) taken out */
export const removeRows = (t: GridTable, from: number, to = from): GridTable => ({ ...t, rows: t.rows.filter((_, i) => i < Math.min(from, to) || i > Math.max(from, to)) });

/** a column added at the end, its name free */
export function addColumn(t: GridTable, base: string, type: TableColumnType = 'string'): GridTable {
  let key = base, n = 2;
  while (t.columns.some((c) => c.key === key)) key = `${base} ${n++}`;
  return { columns: [...t.columns, { key, type }], rows: t.rows.map((r) => ({ ...r, [key]: null })) };
}
/** a column renamed: refused (unchanged) when the name is empty or taken */
export function renameColumn(t: GridTable, col: number, name: string): GridTable {
  const key = name.trim(), from = t.columns[col]?.key;
  if (!from || !key || key === from || t.columns.some((c) => c.key === key)) return t;
  return {
    columns: t.columns.map((c, i) => (i === col ? { ...c, key } : c)),
    rows: t.rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k === from ? key : k, v]))),
  };
}
export const removeColumn = (t: GridTable, col: number): GridTable => {
  const key = t.columns[col]?.key;
  if (key === undefined) return t;
  return { columns: t.columns.filter((_, i) => i !== col), rows: t.rows.map((r) => { const o = { ...r }; delete o[key]; return o; }) };
};

/**
 * A column given another type: each value read again as that type. A value that does not read as a number or a date
 * is kept as text in its cell rather than lost, so the column falls back to text when any would be lost.
 */
export function retype(t: GridTable, col: number, type: TableColumnType): GridTable {
  const c = t.columns[col];
  if (!c || c.type === type) return t;
  const values = t.rows.map((r) => r[c.key]);
  const read = values.map((v) => typedCell(typeof v === 'number' || typeof v === 'boolean' ? (type === 'string' ? String(v) : v) : v === null || v === undefined ? null : String(v), type));
  const lost = values.some((v, i) => v !== null && v !== undefined && v !== '' && read[i] === null);
  if (lost) return t;
  return { columns: t.columns.map((x, i) => (i === col ? { key: x.key, type } : x)), rows: t.rows.map((r, i) => ({ ...r, [c.key]: read[i] })) };
}

/** rows sorted by a column, up or down: numbers by value, dates by day, text as the language orders it; empty cells last */
export function sortRows(t: GridTable, col: number, down = false, locale = 'en'): GridTable {
  const c = t.columns[col];
  if (!c) return t;
  const order = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  const rows = t.rows.map((r, i) => ({ r, i })).sort((a, b) => {
    const x = a.r[c.key], y = b.r[c.key];
    const ex = x === null || x === undefined || x === '', ey = y === null || y === undefined || y === '';
    if (ex || ey) return ex === ey ? a.i - b.i : ex ? 1 : -1;
    const by = typeof x === 'number' && typeof y === 'number' ? x - y : typeof x === 'boolean' && typeof y === 'boolean' ? Number(x) - Number(y) : order.compare(String(x), String(y));
    return (down ? -by : by) || a.i - b.i;
  });
  return { ...t, rows: rows.map((x) => x.r) };
}

/** cells pasted at the cursor: rows and columns added where they run past the table, each cell typed by its column */
export function pasteAt(t: GridTable, at: Cursor, cells: string[][], columnName: (n: number) => string): GridTable {
  let out = t;
  const width = Math.max(0, ...cells.map((r) => r.length));
  while (out.columns.length < at.col + width) out = addColumn(out, columnName(out.columns.length + 1));
  cells.forEach((line, i) => line.forEach((raw, j) => { out = setCell(out, { row: at.row + i, col: at.col + j }, raw); }));
  return out;
}

/** the numbers of a column: how many, their sum and their mean (empty cells counted out); null when it holds none */
export function columnStats(t: GridTable, col: number): { count: number; sum: number; mean: number } | null {
  const c = t.columns[col];
  if (!c || c.type !== 'number') return null;
  const ns = t.rows.map((r) => r[c.key]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (!ns.length) return null;
  const sum = ns.reduce((a, b) => a + b, 0);
  return { count: ns.length, sum: Number(sum.toPrecision(15)), mean: Number((sum / ns.length).toPrecision(15)) };
}

/** where the cursor goes on a key: arrows, Tab and Shift+Tab across rows, Enter down, Home and End along the row */
export function moveCursor(at: Cursor, key: string, shift: boolean, rows: number, cols: number): Cursor {
  const clamp = (c: Cursor): Cursor => ({ row: Math.max(0, Math.min(rows - 1, c.row)), col: Math.max(0, Math.min(cols - 1, c.col)) });
  switch (key) {
    case 'ArrowUp': return clamp({ ...at, row: at.row - 1 });
    case 'ArrowDown': case 'Enter': return clamp({ ...at, row: at.row + (shift && key === 'Enter' ? -1 : 1) });
    case 'ArrowLeft': return clamp({ ...at, col: at.col - 1 });
    case 'ArrowRight': return clamp({ ...at, col: at.col + 1 });
    case 'Tab':
      if (shift) return at.col > 0 ? { ...at, col: at.col - 1 } : clamp({ row: at.row - 1, col: cols - 1 });
      return at.col < cols - 1 ? { ...at, col: at.col + 1 } : clamp({ row: at.row + 1, col: 0 });
    case 'Home': return { ...at, col: 0 };
    case 'End': return { ...at, col: cols - 1 };
    default: return at;
  }
}

/** the steps of an edit, undone and redone (a hundred kept) */
export class GridHistory {
  private past: GridTable[] = [];
  private future: GridTable[] = [];
  now: GridTable;
  constructor(now: GridTable) { this.now = now; }
  push(next: GridTable): GridTable {
    if (next === this.now) return this.now;
    this.past.push(this.now);
    if (this.past.length > 100) this.past.shift();
    this.future = [];
    return (this.now = next);
  }
  undo(): GridTable { const p = this.past.pop(); if (p) { this.future.push(this.now); this.now = p; } return this.now; }
  redo(): GridTable { const f = this.future.pop(); if (f) { this.past.push(this.now); this.now = f; } return this.now; }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
}
