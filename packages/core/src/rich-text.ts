// A text in several styles (plan I3): the text layer's `text` is a string, or a list of runs, each a piece of the
// text with the style it changes. Everything that reads a text for its words (the checks, the assistant, the
// recipes, the components, the exports) reads it through plainText, so both forms read the same.

import type { Paint } from './registry.ts';
import { graphemes } from './graphemes.ts';

/** what a run changes from the layer's own type: its size is relative (1.5: half again as large), its shift vertical in em (up) */
export interface TextRunStyle {
  font?: string | null;
  size?: number;
  weight?: number;
  italic?: boolean;
  color?: Paint;
  stroke?: Paint | null;
  strokeWidth?: number;
  tracking?: number;
  shift?: number;
  box?: Paint | null;
}

export interface TextRun { text: string; style?: TextRunStyle }

/** a text value as the text layer takes it */
export type RichText = string | TextRun[];

const STYLE_KEYS = new Set(['font', 'size', 'weight', 'italic', 'color', 'stroke', 'strokeWidth', 'tracking', 'shift', 'box']);

/** true for a list of runs */
export const isRuns = (v: unknown): v is TextRun[] => Array.isArray(v) && v.every((r) => !!r && typeof r === 'object' && typeof (r as TextRun).text === 'string');

/** the words of a text, either form: a list of runs joined, a string itself, anything else as nothing or its string */
export function plainText(v: unknown): string {
  if (typeof v === 'string') return v;
  if (isRuns(v)) return v.map((r) => r.text).join('');
  return v == null ? '' : String(v);
}

/** a text as runs: a string is one run with no style of its own */
export const textRuns = (v: unknown): TextRun[] => (isRuns(v) ? v : [{ text: plainText(v) }]);

/** what is wrong with a list of runs, with where: null when it is one */
export function runsIssue(v: unknown): string | null {
  if (!Array.isArray(v)) return 'text expected';
  for (let i = 0; i < v.length; i++) {
    const r = v[i];
    if (!r || typeof r !== 'object' || Array.isArray(r)) return `run ${i}: { text, style? } expected`;
    if (typeof r.text !== 'string') return `run ${i}: its text is not a string`;
    for (const k of Object.keys(r)) if (k !== 'text' && k !== 'style') return `run ${i}: unknown key "${k}"`;
    if (r.style === undefined) continue;
    if (!r.style || typeof r.style !== 'object' || Array.isArray(r.style)) return `run ${i}: its style is not an object`;
    for (const [k, x] of Object.entries(r.style as Record<string, unknown>)) {
      if (!STYLE_KEYS.has(k)) return `run ${i}: unknown style "${k}"`;
      const num = k === 'size' || k === 'weight' || k === 'strokeWidth' || k === 'tracking' || k === 'shift';
      if (num && !(typeof x === 'number' && Number.isFinite(x))) return `run ${i}: ${k} is not a number`;
      if (k === 'size' && (x as number) <= 0) return `run ${i}: size must be above 0`;
      if (k === 'italic' && typeof x !== 'boolean') return `run ${i}: italic is not true or false`;
      if (k === 'font' && x !== null && typeof x !== 'string') return `run ${i}: font is not an asset id`;
    }
  }
  return null;
}

/** runs next to each other with the same style joined, empty ones left out; one run with no style is a plain string again */
export function simplifyRuns(runs: TextRun[]): RichText {
  const out: TextRun[] = [];
  for (const r of runs) {
    if (!r.text) continue;
    const style = r.style && Object.keys(r.style).length ? r.style : undefined, last = out[out.length - 1];
    if (last && JSON.stringify(last.style ?? null) === JSON.stringify(style ?? null)) last.text += r.text;
    else out.push(style ? { text: r.text, style } : { text: r.text });
  }
  return out.length === 0 ? '' : out.length === 1 && !out[0].style ? out[0].text : out;
}

/**
 * The runs of a text typed with marks (plan I3): **bold**, _italic_ and ==highlighted==, each pair of marks taken
 * away; marks with nothing between them, or left open, stay as typed. A text with no marks comes back as it is.
 */
export function quickStyle(typed: string, o: { bold?: number; highlight?: Paint } = {}): RichText {
  const marks: [RegExp, TextRunStyle][] = [
    [/\*\*([^*\n]+?)\*\*/u, { weight: o.bold ?? 700 }],
    [/(?<![\p{L}\p{N}_])_([^_\n]+?)_(?![\p{L}\p{N}_])/u, { italic: true }],
    [/==([^=\n]+?)==/u, { box: o.highlight ?? '#FFE066' }],
  ];
  let runs: TextRun[] = [{ text: typed }], found = false;
  for (const [re, style] of marks) {
    const next: TextRun[] = [];
    for (const r of runs) {
      let rest = r.text, m: RegExpExecArray | null;
      while ((m = re.exec(rest))) {
        found = true;
        if (m.index) next.push({ text: rest.slice(0, m.index), ...(r.style ? { style: r.style } : {}) });
        next.push({ text: m[1], style: { ...(r.style ?? {}), ...style } });
        rest = rest.slice(m.index + m[0].length);
      }
      if (rest) next.push({ text: rest, ...(r.style ? { style: r.style } : {}) });
    }
    runs = next;
  }
  return found ? simplifyRuns(runs) : typed;
}

/** a piece of a text's runs between two places (code units of its plain text), with its run's style */
export interface RunPiece { text: string; from: number; to: number; style: TextRunStyle }

/** the pieces of runs that fall between `from` and `to`, each cut to them (soft hyphens left in: the caller shows them or not) */
export function runsBetween(runs: TextRun[], from: number, to: number): RunPiece[] {
  const out: RunPiece[] = [];
  let at = 0;
  for (const r of runs) {
    const a = at, b = at + r.text.length;
    at = b;
    if (b <= from || a >= to) continue;
    const s = Math.max(a, from), e = Math.min(b, to);
    if (e > s) out.push({ text: r.text.slice(s - a, e - a), from: s, to: e, style: r.style ?? {} });
  }
  return out;
}

/**
 * The width of a text in runs between two places: each piece's advance in its own type (`advance`), a hyphen in the
 * last piece's type when the line breaks on a soft hyphen, less the tracking after the last letter (`trailing`).
 */
export function runsWidthBetween(runs: TextRun[], from: number, to: number, hyphen: boolean, advance: (st: TextRunStyle, text: string) => number, trailing: (st: TextRunStyle) => number): number {
  const pieces = runsBetween(runs, from, to);
  if (!pieces.length) return 0;
  let w = 0;
  for (const r of pieces) w += advance(r.style, r.text.replace(SOFT_HYPHENS, ''));
  const last = pieces[pieces.length - 1].style;
  if (hyphen) w += advance(last, '-');
  return w - trailing(last);
}

const SOFT_HYPHENS = /\u00AD/g;

/** a word (or the end of one) of a laid text in runs: where it is drawn, in which run's style */
export interface RunChunk { text: string; x: number; y: number; style: TextRunStyle }

/**
 * Where each word of a laid text in runs goes (plan I3): pieces in their runs' styles, a justified line spread at its
 * spaces, a hyphen or an ellipsis on a line's last piece; `shown` (letters per line) cuts it for a typewriter. The
 * shift is left to the caller (it is in em of the type size).
 */
export function runChunks(l: { size: number; column: number | null; lines: { text: string; x: number; y: number; width: number; end: boolean; from: number; to: number; hyphen?: boolean; ellipsis?: boolean; indent?: number }[] }, runs: TextRun[], justify: boolean, advance: (st: TextRunStyle, text: string) => number, shown?: number[]): RunChunk[] {
  const out: RunChunk[] = [], spread = justify && l.column != null;
  l.lines.forEach((line, i) => {
    let left = shown ? shown[i] : Infinity;
    if (left <= 0) return;
    const pieces = runsBetween(runs, line.from, line.to);
    const tail = line.hyphen ? '-' : line.ellipsis ? '…' : '';
    if (tail && pieces.length) pieces[pieces.length - 1] = { ...pieces[pieces.length - 1], text: pieces[pieces.length - 1].text + tail };
    const gaps = (line.text.match(/\s+/gu) ?? []).length, extra = spread && !line.end && gaps > 0 ? (l.column! - (line.indent ?? 0) - line.width) / gaps : 0;
    let x = line.x;
    for (const r of pieces) {
      for (const part of r.text.replace(SOFT_HYPHENS, '').split(/(\s+)/u)) {
        if (!part) continue;
        const g = graphemes(part);
        if (left > 0 && /\S/u.test(part)) out.push({ text: left >= g.length ? part : g.slice(0, left).join(''), x, y: line.y, style: r.style });
        left -= g.length;
        x += advance(r.style, part) + (/\s/u.test(part) ? extra : 0);
      }
    }
  });
  return out;
}

/** runs cut so that `at` falls between two of them */
function cutAt(runs: TextRun[], at: number): TextRun[] {
  const out: TextRun[] = [];
  let pos = 0;
  for (const r of runs) {
    const end = pos + r.text.length;
    if (at > pos && at < end) out.push({ ...r, text: r.text.slice(0, at - pos) }, { ...r, text: r.text.slice(at - pos) });
    else out.push({ ...r });
    pos = end;
  }
  return out;
}

/**
 * A text with the words between `from` and `to` (of its plain text) replaced by `insert`: what is typed takes the
 * style of the letter before it (of the one after at the very start), the rest keeps its runs (plan I3).
 */
export function editRuns(v: unknown, from: number, to: number, insert: string): RichText {
  if (!isRuns(v)) { const s = plainText(v); return s.slice(0, from) + insert + s.slice(to); }
  const runs = cutAt(cutAt(v, from), to), out: TextRun[] = [];
  let pos = 0, put = false;
  const style = (() => { let p = 0; let st: TextRunStyle | undefined = v[0]?.style; for (const r of v) { if (from > p) st = r.style; p += r.text.length; if (p >= from) break; } return st; })();
  for (const r of runs) {
    const end = pos + r.text.length;
    if (!put && pos >= from) { if (insert) out.push(style ? { text: insert, style } : { text: insert }); put = true; }
    if (end <= from || pos >= to) out.push(r);
    pos = end;
  }
  if (!put && insert) out.push(style ? { text: insert, style } : { text: insert });
  return simplifyRuns(out);
}

/** a text with a style laid on the words between `from` and `to` (a key set to undefined taken off), or every style taken off (null) */
export function styleRuns(v: unknown, from: number, to: number, patch: Partial<Record<keyof TextRunStyle, unknown>> | null): RichText {
  if (to <= from) return isRuns(v) ? v : plainText(v);
  const runs = cutAt(cutAt(textRuns(v), from), to);
  let pos = 0;
  const out = runs.map((r) => {
    const a = pos;
    pos += r.text.length;
    if (a < from || a >= to) return r;
    if (patch === null) return { text: r.text };
    const st: Record<string, unknown> = { ...(r.style ?? {}) };
    for (const [k, x] of Object.entries(patch)) { if (x === undefined) delete st[k]; else st[k] = x; }
    return Object.keys(st).length ? { text: r.text, style: st as TextRunStyle } : { text: r.text };
  });
  return simplifyRuns(out);
}

/** the style every letter between `from` and `to` shares (a key all of them have alike) */
export function styleOf(v: unknown, from: number, to: number): TextRunStyle {
  const pieces = runsBetween(textRuns(v), from, Math.max(to, from + 1));
  if (!pieces.length) return {};
  const first = pieces[0].style as Record<string, unknown>;
  return Object.fromEntries(Object.entries(first).filter(([k, x]) => pieces.every((p) => JSON.stringify((p.style as Record<string, unknown>)[k]) === JSON.stringify(x)))) as TextRunStyle;
}
