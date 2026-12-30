// A table brought into a project (plan P1): a CSV or TSV in any of the encodings spreadsheets write, a sheet of an
// .xlsx or an .ods, or cells pasted from a spreadsheet, read into one JSON file of typed columns and rows. Numbers
// are read as people write them (« 1 234,56 », « 12,5 % », « (300) », « 1,2 M€ » stays text), dates in the order
// the column shows (day first unless a cell says otherwise), the first row taken for names when it reads as names.
// Nothing here guesses a value: what does not read as its column's type stays text. Pure: the editor shows a
// preview of what this decides and the command line reads the same files (plan P8).

import { unzipFiles } from './archive.ts';

/** what a column holds */
export type TableColumnType = 'number' | 'date' | 'bool' | 'string';
export interface TableColumn { key: string; type: TableColumnType; /** a unit every number of the column was written with: %, €, $… */ unit?: string }
/** a cell before it is typed: text, or a value a spreadsheet already typed */
export type GridCell = string | number | boolean | null;
export type Grid = GridCell[][];
export type TableEncoding = 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1252';
export type Separator = ',' | ';' | '\t' | '|';
export type DecimalMark = ',' | '.';

/** the JSON file a table becomes: its columns, its rows, and where its original is kept */
export interface TableFile {
  format: 'tramme/table';
  columns: TableColumn[];
  rows: Record<string, unknown>[];
  source?: string;
}

/** the choices a preview shows and lets the person change */
export interface TableOptions { header?: boolean; decimal?: DecimalMark; dayFirst?: boolean }
export interface ReadTable { columns: TableColumn[]; rows: Record<string, unknown>[]; header: boolean; decimal: DecimalMark; dayFirst: boolean }

/** rows at most in a table brought in: a data set for pictures, not a database */
export const TABLE_ROWS = 100_000;
const TABLE_COLUMNS = 500;

/** the text of a file in the encoding it is written in: a BOM says so, else UTF-8 when it reads as UTF-8, else Windows-1252 (a French Excel's CSV) */
export function decodeTable(bytes: Uint8Array): { text: string; encoding: TableEncoding } {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return { text: new TextDecoder('utf-8').decode(bytes.subarray(3)), encoding: 'utf-8' };
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return { text: new TextDecoder('utf-16le').decode(bytes.subarray(2)), encoding: 'utf-16le' };
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return { text: new TextDecoder('utf-16be').decode(bytes.subarray(2)), encoding: 'utf-16be' };
  // UTF-16 without a BOM: every other byte nought in the ASCII text
  if (bytes.length >= 4 && bytes[1] === 0 && bytes[3] === 0 && bytes[0] !== 0) return { text: new TextDecoder('utf-16le').decode(bytes), encoding: 'utf-16le' };
  try { return { text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes), encoding: 'utf-8' }; }
  catch { return { text: new TextDecoder('windows-1252').decode(bytes), encoding: 'windows-1252' }; }
}

/** the cells of delimited text: quotes (a doubled quote inside), line breaks inside quotes, CRLF */
export function splitDelimited(text: string, sep: Separator): string[][] {
  const s = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false, i = 0;
  const end = () => { row.push(cell); rows.push(row); row = []; cell = ''; };
  for (; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"' && !cell.trim()) { quoted = true; cell = ''; } else if (ch === sep) { row.push(cell); cell = ''; } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      end();
      if (rows.length > TABLE_ROWS) break;
    } else cell += ch;
  }
  if (cell || row.length) end();
  return rows;
}

/**
 * The separator a delimited text uses: the one that cuts its first lines into the same number of cells, more
 * than one (a sep= line written by Excel says it outright).
 */
export function sniffSeparator(text: string): Separator {
  const said = /^sep=(.)\r?\n/.exec(text);
  if (said && [',', ';', '\t', '|'].includes(said[1])) return said[1] as Separator;
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim()).slice(0, 30).join('\n');
  let best: Separator = ',', score = -1;
  for (const sep of ['\t', ';', ',', '|'] as Separator[]) {
    const counts = splitDelimited(lines, sep).map((r) => r.length);
    if (!counts.length || counts[0] < 2) continue;
    const same = counts.filter((n) => n === counts[0]).length / counts.length;
    const value = same * 10 + Math.min(counts[0], 50) / 50;
    if (value > score) { score = value; best = sep; }
  }
  return best;
}

const SPACES = /[\s\u00a0\u202f\u2009']/g;

/** a cell's text as a number with the decimal mark the table uses, its unit apart; null when it is no number */
export function readNumber(raw: string, decimal: DecimalMark): { value: number; unit?: string } | null {
  let s = raw.trim();
  if (!s) return null;
  let negative = false, unit: string | undefined;
  const bracket = () => { if (/^\(.*\)$/.test(s)) { negative = !negative; s = s.slice(1, -1).trim(); } };
  bracket();
  s = s.replace(/^[\u2212\u2013]/, '-');
  const head = /^([€$£¥])\s*/.exec(s);
  if (head) { unit = head[1]; s = s.slice(head[0].length); }
  const tail = /\s*(%|€|\$|£|¥|CHF|FCFA|F\s?CFA|XOF|USD|EUR)$/i.exec(s);
  if (tail && !unit) { unit = tail[1]; s = s.slice(0, tail.index); }
  // an accountant's brackets around the number alone: « (42,30) € »
  if (unit) bracket();
  if (s.startsWith('-')) { negative = !negative; s = s.slice(1); } else if (s.startsWith('+')) s = s.slice(1);
  const group = decimal === ',' ? '.' : ',';
  const plain = s.replace(SPACES, '');
  // thousands only where they group by three: « 1.234,5 » in a comma table, « 1,234.5 » in a dot one
  const grouped = new RegExp(`^\\d{1,3}(\\${group}\\d{3})+(\\${decimal}\\d+)?$`);
  let digits = grouped.test(plain) ? plain.split(group).join('') : plain;
  if (!new RegExp(`^(\\d+(\\${decimal}\\d*)?|\\${decimal}\\d+)([eE][-+]?\\d+)?$`).test(digits)) return null;
  digits = digits.replace(decimal, '.');
  const value = Number(digits) * (negative ? -1 : 1);
  return Number.isFinite(value) ? (unit ? { value, unit } : { value }) : null;
}

/** the decimal mark a table's numbers are written with: what its cells show, else a comma when its separator is a semicolon */
export function guessDecimal(cells: string[], sep?: Separator): DecimalMark {
  let comma = 0, dot = 0;
  for (const raw of cells) {
    const s = raw.trim().replace(SPACES, '').replace(/[%€$£]/g, '');
    if (/^[-+(]?\d{1,3}(\.\d{3})+,\d+\)?$/.test(s) || (/^[-+(]?\d*,\d+\)?$/.test(s) && !/^[-+(]?\d{1,3},\d{3}\)?$/.test(s))) comma++;
    else if (/^[-+(]?\d{1,3}(,\d{3})+\.\d+\)?$/.test(s) || (/^[-+(]?\d*\.\d+\)?$/.test(s) && !/^[-+(]?\d{1,3}\.\d{3}\)?$/.test(s))) dot++;
    else if (/^\d{1,3}( |\u00a0|\u202f)\d{3}/.test(raw.trim())) comma += 0.5;
  }
  if (comma !== dot) return comma > dot ? ',' : '.';
  return sep === ';' ? ',' : '.';
}

const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const pad = (n: number) => String(n).padStart(2, '0');
const validDay = (y: number, m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= DAYS[m - 1] && !(m === 2 && d === 29 && !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)));

/** a cell's text as a date, written YYYY-MM-DD (and its hour when it has one); null when it is none */
export function readDate(raw: string, dayFirst = true): string | null {
  const s = raw.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  let y: number, mo: number, d: number, time = '';
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; if (m[4]) time = `T${pad(+m[4])}:${m[5]}${m[6] ? `:${m[6]}` : ''}`; }
  else {
    m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
    if (!m) return null;
    const a = +m[1], b = +m[2];
    y = m[3].length === 2 ? (+m[3] < 50 ? 2000 + +m[3] : 1900 + +m[3]) : +m[3];
    [d, mo] = dayFirst ? [a, b] : [b, a];
    if (m[4]) time = `T${pad(+m[4])}:${m[5]}${m[6] ? `:${m[6]}` : ''}`;
  }
  return validDay(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}${time}` : null;
}

/** whether a column's dates read day first: unless one of its cells could only be month first */
function dayFirstOf(cells: string[]): boolean {
  let dayFirst = 0, monthFirst = 0;
  for (const c of cells) {
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}/.exec(c.trim());
    if (!m) continue;
    if (+m[1] > 12) dayFirst++;
    if (+m[2] > 12) monthFirst++;
  }
  return !(monthFirst > 0 && dayFirst === 0);
}

const TRUE = /^(true|vrai|oui|yes|x|✓)$/i, FALSE = /^(false|faux|non|no)$/i;
const text = (c: GridCell) => (c === null || c === undefined ? '' : typeof c === 'string' ? c : String(c));
const isBlank = (c: GridCell) => text(c).trim() === '';

/** the type a column's cells read as, and the unit its numbers share */
function typeOfColumn(cells: GridCell[], decimal: DecimalMark, dayFirst: boolean): { type: TableColumnType; unit?: string } {
  const seen = cells.filter((c) => !isBlank(c));
  if (!seen.length) return { type: 'string' };
  // a column of crosses alone could mean anything: it stays text
  if (seen.every((c) => typeof c === 'boolean' || (typeof c === 'string' && (TRUE.test(c.trim()) || FALSE.test(c.trim()))))
    && seen.some((c) => typeof c === 'boolean' || !/^(x|✓)$/i.test(text(c).trim()))) return { type: 'bool' };
  const numbers = seen.map((c) => (typeof c === 'number' ? { value: c } : typeof c === 'string' ? readNumber(c, decimal) : null));
  if (numbers.every(Boolean)) {
    const units = new Set(numbers.map((n) => n!.unit ?? ''));
    return units.size === 1 && [...units][0] ? { type: 'number', unit: [...units][0] } : { type: 'number' };
  }
  if (seen.every((c) => typeof c === 'string' && readDate(c, dayFirst))) return { type: 'date' };
  return { type: 'string' };
}

/** a cell as its column's type */
function valueOf(c: GridCell, type: TableColumnType, decimal: DecimalMark, dayFirst: boolean): unknown {
  if (isBlank(c)) return null;
  if (type === 'number') return typeof c === 'number' ? c : readNumber(text(c), decimal)?.value ?? null;
  if (type === 'bool') return typeof c === 'boolean' ? c : TRUE.test(text(c).trim());
  if (type === 'date') return readDate(text(c), dayFirst);
  return text(c).trim();
}

/** the first row taken for column names: when its cells are words (no number, no date) over a body that is not all words, or names no column twice */
function hasHeader(grid: Grid, decimal: DecimalMark): boolean {
  if (grid.length < 2) return false;
  const first = grid[0];
  const word = (c: GridCell) => typeof c === 'string' && c.trim() !== '' && !readNumber(c, decimal) && !readDate(c);
  if (!first.every((c) => isBlank(c) || word(c)) || !first.some(word)) return false;
  const body = grid.slice(1, 50);
  if (body.some((r) => r.some((c) => !isBlank(c) && !word(c)))) return true;
  const names = first.map((c) => text(c).trim().toLowerCase()).filter(Boolean);
  return new Set(names).size === names.length;
}

/** names for a header's cells: empty ones named by their place, the same name twice told apart */
function namesOf(first: GridCell[], width: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < width; i++) {
    const base = text(first[i]).trim().replace(/\s+/g, ' ') || `Column ${i + 1}`;
    let name = base, n = 2;
    while (out.includes(name)) name = `${base} ${n++}`;
    out.push(name);
  }
  return out;
}

/** a grid read into typed columns and rows, with what was decided about it (each choice can be forced) */
export function tableOf(grid: Grid, options: TableOptions & { sep?: Separator } = {}): ReadTable {
  let rows = grid.filter((r) => r.some((c) => !isBlank(c))).slice(0, TABLE_ROWS + 1);
  let width = Math.min(TABLE_COLUMNS, Math.max(0, ...rows.map((r) => r.length)));
  while (width > 0 && rows.every((r) => isBlank(r[width - 1] ?? null))) width--;
  rows = rows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? null));
  const strings = rows.flat().filter((c): c is string => typeof c === 'string');
  const decimal = options.decimal ?? guessDecimal(strings, options.sep);
  const header = options.header ?? hasHeader(rows, decimal);
  const keys = header ? namesOf(rows[0] ?? [], width) : Array.from({ length: width }, (_, i) => `Column ${i + 1}`);
  const body = header ? rows.slice(1) : rows;
  const dayFirst = options.dayFirst ?? dayFirstOf(strings);
  const columns: TableColumn[] = keys.map((key, i) => ({ key, ...typeOfColumn(body.map((r) => r[i]), decimal, dayFirst) }));
  const out = body.slice(0, TABLE_ROWS).map((r) => Object.fromEntries(columns.map((c, i) => [c.key, valueOf(r[i], c.type, decimal, dayFirst)])));
  return { columns, rows: out, header, decimal, dayFirst };
}

/* ---------- spreadsheets: a zip of XML, read without a library (plan P1) ---------- */

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e: string) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITIES[e] ?? all));
const attrs = (s: string): Record<string, string> => Object.fromEntries([...s.matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)].map((m) => [m[1], unescape(m[2])]));
interface Tag { close: boolean; name: string; attrs: Record<string, string>; self: boolean }
/** the tags and the text of an XML document, in order */
function* xml(source: string): Generator<Tag | string> {
  const re = /<(\/?)([\w:.-]+)([^>]*?)(\/?)>|<\?[^>]*\?>|<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|([^<]+)/g;
  for (let m = re.exec(source); m; m = re.exec(source)) {
    if (m[2]) yield { close: m[1] === '/', name: m[2], attrs: m[3] ? attrs(m[3]) : {}, self: m[4] === '/' };
    else if (m[5] !== undefined) yield m[5];
    else if (m[6] !== undefined) yield unescape(m[6]);
  }
}
const local = (name: string) => name.slice(name.indexOf(':') + 1);
const read = (files: Map<string, Uint8Array>, path: string) => { const f = files.get(path); return f ? new TextDecoder().decode(f) : null; };

/** a spreadsheet serial day (1900 system, or 1904) as YYYY-MM-DD, with its hour when it has one */
function serialDate(serial: number, from1904: boolean): string {
  const ms = Math.round((serial - (from1904 ? 24107 : 25569)) * 86400000);
  const iso = new Date(ms).toISOString();
  return ms % 86400000 === 0 ? iso.slice(0, 10) : iso.slice(0, 16);
}
/** what a number format adds to its numbers: a percent sign (the number written times 100), or a currency */
function formatUnit(id: number, code?: string): '%' | string | undefined {
  if (id === 9 || id === 10) return '%';
  if (!code) return undefined;
  const bracket = /\[\$([^\]-]+)-[^\]]*\]/.exec(code)?.[1];
  const bare = code.replace(/\[[^\]]*\]/g, '');
  if (/%/.test(bare.replace(/"[^"]*"/g, ''))) return '%';
  return bracket ?? /[€£¥]/.exec(bare)?.[0] ?? (/"\$"|\\\$|^\$/.test(bare) ? '$' : undefined);
}
/** a typed number with what its format adds, as the text a person reads (the importer reads it back, plan P1) */
const withUnit = (n: number, unit?: string): GridCell => (unit === '%' ? `${tidy(n * 100)}%` : unit ? `${tidy(n)} ${unit}` : tidy(n));

/** whether an Excel number format writes a date */
function dateFormat(id: number, code?: string): boolean {
  if ((id >= 14 && id <= 22) || (id >= 45 && id <= 47) || (id >= 27 && id <= 36) || (id >= 50 && id <= 58)) return true;
  if (!code) return false;
  const bare = code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
  return /[dmy]/i.test(bare) && !/[0#?]/.test(bare);
}
/** a column of a cell reference (B12 → 1) */
const columnOf = (ref: string) => { let n = 0; for (const ch of /^[A-Z]+/.exec(ref)?.[0] ?? 'A') n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const tidy = (n: number) => Number(n.toPrecision(15));

/** the first sheet of an .xlsx, its cells as the spreadsheet typed them (numbers, dates written YYYY-MM-DD, booleans, text) */
export function readXlsx(bytes: Uint8Array): Grid {
  const files = unzipFiles(bytes);
  const book = read(files, 'xl/workbook.xml');
  if (!book) throw new Error('this file is not an Excel workbook');
  const from1904 = /date1904="(1|true)"/.test(book);
  let target = 'worksheets/sheet1.xml';
  const sheet = /<(?:\w+:)?sheet\b[^>]*?r:id="([^"]+)"/.exec(book)?.[1];
  const rels = read(files, 'xl/_rels/workbook.xml.rels');
  if (sheet && rels) for (const t of xml(rels)) if (typeof t !== 'string' && local(t.name) === 'Relationship' && t.attrs.Id === sheet) target = t.attrs.Target;
  const sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
  const strings: string[] = [];
  const shared = read(files, 'xl/sharedStrings.xml');
  if (shared) {
    let cur: string | null = null, inText = false, phonetic = false;
    for (const t of xml(shared)) {
      if (typeof t === 'string') { if (inText && !phonetic && cur !== null) cur += t; continue; }
      const n = local(t.name);
      if (n === 'si') { if (t.close) { strings.push(cur ?? ''); cur = null; } else if (t.self) strings.push(''); else cur = ''; }
      else if (n === 't') inText = !t.close && !t.self;
      else if (n === 'rPh') phonetic = !t.close && !t.self;
    }
  }
  const dates: boolean[] = [], units: (string | undefined)[] = [];
  const styles = read(files, 'xl/styles.xml');
  if (styles) {
    const codes = new Map<number, string>();
    let inXfs = false;
    for (const t of xml(styles)) {
      if (typeof t === 'string') continue;
      const n = local(t.name);
      if (n === 'numFmt' && !t.close) codes.set(Number(t.attrs.numFmtId), t.attrs.formatCode);
      else if (n === 'cellXfs') inXfs = !t.close && !t.self;
      else if (n === 'xf' && inXfs && !t.close) { const id = Number(t.attrs.numFmtId ?? 0); dates.push(dateFormat(id, codes.get(id))); units.push(formatUnit(id, codes.get(id))); }
    }
  }
  const source = read(files, sheetPath);
  if (!source) throw new Error('this workbook has no sheet to read');
  const grid: Grid = [];
  let row: GridCell[] | null = null, cell: { col: number; type: string; style: number } | null = null, value = '', inValue = false;
  for (const t of xml(source)) {
    if (typeof t === 'string') { if (inValue) value += t; continue; }
    const n = local(t.name);
    if (n === 'row') {
      if (!t.close) { row = []; const r = Number(t.attrs.r); while (r && grid.length < r - 1) grid.push([]); grid.push(row); if (t.self) row = null; } else row = null;
      if (grid.length > TABLE_ROWS + 1) break;
    } else if (n === 'c' && row) {
      if (!t.close) { cell = { col: t.attrs.r ? columnOf(t.attrs.r) : row.length, type: t.attrs.t ?? 'n', style: Number(t.attrs.s ?? 0) }; value = ''; }
      if (t.close || t.self) {
        if (cell && value !== '' && cell.col < TABLE_COLUMNS) {
          let v: GridCell = value;
          if (cell.type === 's') v = strings[Number(value)] ?? '';
          else if (cell.type === 'b') v = value === '1';
          else if (cell.type === 'n') { const num = Number(value); v = !Number.isFinite(num) ? value : dates[cell.style] ? serialDate(num, from1904) : withUnit(num, units[cell.style]); }
          else if (cell.type === 'e') v = null;
          while (row.length < cell.col) row.push(null);
          row[cell.col] = v;
        }
        cell = null;
      }
    } else if ((n === 'v' || n === 't') && cell) inValue = !t.close && !t.self;
  }
  return grid;
}

const CURRENCIES: Record<string, string> = { EUR: '€', USD: '$', GBP: '£', JPY: '¥', XOF: 'FCFA', XAF: 'FCFA', CHF: 'CHF' };

/** the first sheet of an .ods, its cells as the spreadsheet typed them */
export function readOds(bytes: Uint8Array): Grid {
  const files = unzipFiles(bytes);
  const content = read(files, 'content.xml');
  if (!content) throw new Error('this file is not an OpenDocument spreadsheet');
  const grid: Grid = [];
  let tables = 0, row: GridCell[] | null = null, rowRepeat = 1, cell: { value: GridCell; repeat: number; paragraphs: string[] } | null = null, inP = false;
  const pushCell = () => {
    if (!row || !cell) return;
    const text = cell.paragraphs.join('\n');
    const v = cell.value ?? (text === '' ? null : text);
    // a run of empty cells to the sheet's edge says nothing: kept only when something follows
    for (let i = 0; i < Math.min(cell.repeat, TABLE_COLUMNS); i++) row.push(v);
    cell = null;
  };
  for (const t of xml(content)) {
    if (typeof t === 'string') { if (inP && cell) cell.paragraphs[cell.paragraphs.length - 1] += t; continue; }
    const n = t.name;
    if (n === 'table:table') { if (!t.close) tables++; else if (tables === 1) break; continue; }
    if (tables !== 1) continue;
    if (n === 'table:table-row') {
      if (!t.close) { row = []; rowRepeat = Number(t.attrs['table:number-rows-repeated'] ?? 1); }
      if (t.close || t.self) {
        if (row) {
          while (row.length && isBlank(row[row.length - 1])) row.pop();
          const copies = row.length ? Math.min(rowRepeat, TABLE_ROWS) : Math.min(rowRepeat, 1);
          for (let i = 0; i < copies; i++) grid.push(row.slice());
        }
        row = null;
        if (grid.length > TABLE_ROWS + 1) break;
      }
    } else if (n === 'table:table-cell' || n === 'table:covered-table-cell') {
      if (!t.close) {
        const a = t.attrs, type = a['office:value-type'];
        const value: GridCell = type === 'float' ? tidy(Number(a['office:value'])) : type === 'percentage' ? withUnit(Number(a['office:value']), '%')
          : type === 'currency' ? withUnit(Number(a['office:value']), CURRENCIES[a['office:currency']] ?? a['office:currency'])
          : type === 'date' ? (a['office:date-value'] ?? '').replace(/T00:00:00(\.0+)?$/, '').slice(0, 16)
            : type === 'boolean' ? a['office:boolean-value'] === 'true' : null;
        cell = { value, repeat: Number(a['table:number-columns-repeated'] ?? 1), paragraphs: [] };
      }
      if (t.close || t.self) pushCell();
    } else if (n === 'text:p' && cell) {
      if (!t.close) { cell.paragraphs.push(''); inP = !t.self; } else inP = false;
    } else if (n === 'text:s' && inP && cell) cell.paragraphs[cell.paragraphs.length - 1] += ' '.repeat(Number(t.attrs['text:c'] ?? 1));
  }
  while (grid.length && grid[grid.length - 1].every(isBlank)) grid.pop();
  return grid;
}

/** what kind of table a file is, by its name and first bytes; null when it is none */
export function tableKind(name: string, bytes?: Uint8Array): 'delimited' | 'xlsx' | 'ods' | null {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'xlsx' || ext === 'xlsm') return 'xlsx';
  if (ext === 'ods') return 'ods';
  if (ext === 'csv' || ext === 'tsv' || ext === 'tab') return 'delimited';
  if (ext === 'txt' && bytes) return 'delimited';
  return null;
}

/** a table file's grid and what was read of it before typing: its encoding and separator when it is text */
export function gridOfFile(name: string, bytes: Uint8Array, sep?: Separator, encoding?: TableEncoding): { grid: Grid; encoding?: TableEncoding; sep?: Separator; decimal?: DecimalMark } {
  const kind = tableKind(name, bytes);
  // a spreadsheet's numbers are typed: the text this reader writes for them uses a point
  if (kind === 'xlsx') return { grid: readXlsx(bytes), decimal: '.' };
  if (kind === 'ods') return { grid: readOds(bytes), decimal: '.' };
  const decoded = encoding ? { text: new TextDecoder(encoding).decode(bytes).replace(/^\uFEFF/, ''), encoding } : decodeTable(bytes);
  const body = decoded.text.replace(/^sep=.\r?\n/, '');
  const used = sep ?? (name.toLowerCase().endsWith('.tsv') ? '\t' : sniffSeparator(decoded.text));
  return { grid: splitDelimited(body, used), encoding: decoded.encoding, sep: used };
}

/** the JSON file a read table becomes */
export const tableFile = (t: Pick<ReadTable, 'columns' | 'rows'>, source?: string): TableFile => ({ format: 'tramme/table', columns: t.columns, rows: t.rows, ...(source ? { source } : {}) });

/** a table file read whole: its grid typed, with its encoding and separator when it is text (each choice can be forced) */
export function readTableFile(name: string, bytes: Uint8Array, options: TableOptions & { sep?: Separator; encoding?: TableEncoding } = {}): ReadTable & { encoding?: TableEncoding; sep?: Separator } {
  const { grid, encoding, sep, decimal } = gridOfFile(name, bytes, options.sep, options.encoding);
  return { ...tableOf(grid, { decimal, ...options, sep }), encoding, sep };
}
