// Lines of a text set to a width (plan I1). A pure function, the measurer given by the caller, so the
// preview, the command line, the checks and the exports break a text at the same places. Where a line
// may break follows what a reader expects: after a space but never at a no-break space, never before
// « ! ? : ; » or a closing sign, between Chinese and Japanese signs, between Thai words (found by
// Intl.Segmenter), after a hyphen inside a word and at a soft hyphen typed in the text.

import { graphemes } from './graphemes.ts';
import { plainText } from './rich-text.ts';

export type WrapMode = 'words' | 'letters' | 'balance' | 'pretty';

export interface WrapOptions {
  /** the widest a line may be, in the measurer's units */
  width: number;
  /** words (the default), letters (anywhere between two letters), balance (lines about as long), pretty (no word alone on a paragraph's last line) */
  mode?: WrapMode;
  /** the most lines: past them, the last one ends in an ellipsis; 0 or nothing, no limit */
  maxLines?: number;
  /** the text's language, for the word breaks of scripts written without spaces */
  lang?: string;
  /** where a word may be hyphenated: its pieces in order (a dictionary's work); soft hyphens typed in the text are always read */
  hyphenate?: (word: string) => string[];
  /**
   * The width of the text between two places of it (in code units, the line's end spaces left out), a hyphen
   * added when it breaks on a soft hyphen: a text in several styles is measured by where its runs fall (plan
   * I3). Without it, each line is measured by its words.
   */
  measureRange?: (from: number, to: number, hyphen: boolean) => number;
  /** how far a line of a paragraph starts in from the left, in the measurer's units: its width shrinks by as much (a list's items, a drop cap, plan I14) */
  indent?: (paragraph: number, line: number) => number;
}

export interface WrappedLine {
  /** what the line shows: the spaces where it breaks left out, a hyphen added where a word was hyphenated */
  text: string;
  /** its width as measured */
  width: number;
  /** the last line of its paragraph (a justified text leaves it as it is) */
  end: boolean;
  /** where it sits in the text (code units): its spaces at a break left out; a line ended by an ellipsis stops where it was cut */
  from: number;
  to: number;
  /** a hyphen shown at its end (a soft hyphen it broke on), or an ellipsis */
  hyphen?: boolean;
  ellipsis?: boolean;
  /** its paragraph, counted from 0 */
  paragraph?: number;
  /** how far it starts in from the left (plan I14) */
  indent?: number;
}

export interface Wrapped {
  lines: WrappedLine[];
  /** the widest line */
  width: number;
  /** some of the text did not fit: shortened with an ellipsis, or a word wider than the width */
  cut: boolean;
}

export const ELLIPSIS = '…';

/** how a piece of text ends: at a space (dropped where the line breaks), at a place with no space (Chinese, a hyphen), at a soft hyphen (a hyphen shown if it breaks there), or the paragraph's end */
type Gap = 'space' | 'none' | 'soft' | 'end';
interface Piece { text: string; gap: Gap; from: number; to: number }

const SPACE = /^[ \t\u1680\u2000-\u2006\u2008-\u200B\u205F\u3000]+$/;
/** no-break spaces: glue */
const NO_BREAK = /[\u00A0\u2007\u202F\u2060\uFEFF]/;
/** never at the start of a line: French high punctuation and closing signs */
const NOT_FIRST = /^[!?:;»›)\]}.,…%‰‐‑–—'’”"、。，．：；！？」』）〕〉》】〗〙〛ーゝゞヽヾ々〻ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶㇰ-ㇿ]/u;
/** never at the end of a line: opening signs */
const NOT_LAST = /[«‹([{“‘「『（〔〈《【〖〘〚]$/u;
/** written without spaces, broken between any two signs */
const IDEOGRAPHIC = /[\u2E80-\u2FFF\u3040-\u30FF\u3100-\u312F\u31A0-\u31FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\u{20000}-\u{3FFFF}]/u;
/** written without spaces, broken between words */
const SOUTH_EAST = /[\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF]/;
const SOFT_HYPHEN = '\u00AD';

type Segmenter = { segment(s: string): Iterable<{ segment: string; index: number }> };
const words = new Map<string, Segmenter | null>();
function wordSegmenter(lang?: string): Segmenter | null {
  const key = lang ?? '';
  if (!words.has(key)) {
    const S = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: string }) => Segmenter }).Segmenter;
    let s: Segmenter | null = null;
    try { s = S ? new S(lang, { granularity: 'word' }) : null; } catch { s = S ? new S(undefined, { granularity: 'word' }) : null; }
    words.set(key, s);
  }
  return words.get(key)!;
}

/** the places inside a run of Thai (or Lao, Khmer, Burmese) where its words meet */
function southEastBreaks(s: string, lang?: string): Set<number> {
  const out = new Set<number>(), seg = wordSegmenter(lang);
  if (!seg || !SOUTH_EAST.test(s)) return out;
  for (const w of seg.segment(s)) if (w.index > 0) out.add(w.index);
  return out;
}

/** a paragraph in pieces that never break inside (but for a word too wide), each saying how it ends */
function pieces(paragraph: string, mode: WrapMode, o: WrapOptions, base = 0): Piece[] {
  const g = graphemes(paragraph, o.lang), out: Piece[] = [];
  const thai = southEastBreaks(paragraph, o.lang);
  let at = 0, cur = '', start = 0;
  const push = (gap: Gap, end = at) => { out.push({ text: cur, gap, from: base + start, to: base + end }); cur = ''; start = at; };
  for (let i = 0; i < g.length; i++) {
    const ch = g[i], next = g[i + 1];
    at += ch.length;
    if (ch === SOFT_HYPHEN) { if (cur && next !== undefined) push('soft', at - ch.length); else if (!cur) start = at; continue; }
    cur += ch;
    if (next === undefined) break;
    const space = SPACE.test(ch) && !NO_BREAK.test(ch);
    // a run of spaces ends a piece where the next sign is no space
    if (space) { if (!SPACE.test(next)) push('space'); continue; }
    if (NO_BREAK.test(ch) || NO_BREAK.test(next) || SPACE.test(next)) continue;
    const hyphen = /^[-‐]$/.test(ch) && /\p{L}/u.test(cur.slice(0, -1).slice(-1)) && /\p{L}/u.test(next);
    const between = mode === 'letters' || hyphen || IDEOGRAPHIC.test(ch) || IDEOGRAPHIC.test(next) || thai.has(at);
    if (between) push('none');
  }
  if (cur || !out.length) push('end');
  else { out[out.length - 1].gap = 'end'; out[out.length - 1].to = base + at; }
  // a typed hyphenation on top of the pieces: each word cut where the dictionary says, the last bit keeping its ending
  const cut = o.hyphenate ? out.flatMap((p) => hyphenated(p, o.hyphenate!)) : out;
  return glue(cut);
}

/** a piece's word cut at the places a dictionary gives, the space or ending it had kept on its last bit */
function hyphenated(p: Piece, hyphenate: (w: string) => string[]): Piece[] {
  const m = /^(\p{L}+)(\s*)$/u.exec(p.text);
  if (!m || m[1].length < 5) return [p];
  const bits = hyphenate(m[1]).filter(Boolean);
  if (bits.length < 2 || bits.join('') !== m[1]) return [p];
  let at = p.from;
  return bits.map((b, i) => { const from = at; at += b.length; return i < bits.length - 1 ? { text: b, gap: 'soft' as Gap, from, to: at } : { text: b + m[2], gap: p.gap, from, to: p.to }; });
}

/** no line starts with « ! » or a closing sign, none ends with an opening one: such a piece is glued to its neighbour */
function glue(list: Piece[]): Piece[] {
  const out: Piece[] = [];
  for (const p of list) {
    const prev = out[out.length - 1];
    if (prev && prev.gap !== 'end' && (NOT_FIRST.test(p.text) || NOT_LAST.test(prev.text.trimEnd()))) {
      prev.text += p.text;
      prev.gap = p.gap;
      prev.to = p.to;
    } else out.push({ ...p });
  }
  return out;
}

/** what a run of pieces shows as one line: the spaces at its end dropped, a hyphen where it breaks on a soft hyphen */
function shown(run: Piece[]): string {
  if (!run.length) return '';
  const last = run[run.length - 1], body = run.map((p) => p.text).join('');
  return last.gap === 'soft' ? `${body}-` : last.gap === 'space' ? body.replace(/\s+$/u, '') : body;
}

/** the width of a run of pieces shown as one line */
type RunMeasure = (run: Piece[]) => number;

/** the measure of runs: by where they sit in the text when the caller measures ranges, else by their words */
function runMeasure(measure: (s: string) => number, o: WrapOptions): RunMeasure {
  if (!o.measureRange) return (run) => measure(shown(run));
  return (run) => {
    if (!run.length) return 0;
    const last = run[run.length - 1], trail = last.gap === 'space' ? last.text.length - last.text.replace(/\s+$/u, '').length : 0;
    return o.measureRange!(run[0].from, last.to - trail, last.gap === 'soft');
  };
}

/** a piece wider than the width, in bits that fit (letter by letter) */
function split(p: Piece, width: number, m: RunMeasure): Piece[] {
  const g = graphemes(p.text), out: Piece[] = [];
  let bit = '', from = p.from, at = p.from;
  for (const ch of g) {
    // never a bit that starts with « ! » or a space: it stays a little wide instead
    const wide = bit && m([{ text: bit + ch, gap: 'space', from, to: at + ch.length }]) > width;
    if (wide && !NOT_FIRST.test(ch) && !SPACE.test(ch)) { out.push({ text: bit, gap: 'none', from, to: at }); bit = ch; from = at; } else bit += ch;
    at += ch.length;
  }
  out.push({ text: bit, gap: p.gap, from, to: p.to });
  return out;
}

/** a paragraph's pieces in greedy lines, each as wide as it may be (its own width, when lines are indented) */
function greedy(list: Piece[], width0: number, m: RunMeasure, widthAt?: (line: number) => number): { lines: Piece[][]; over: boolean } {
  const lines: Piece[][] = [];
  let line: Piece[] = [], over = false;
  const width = () => (widthAt ? widthAt(lines.length) : width0);
  for (const p0 of list) {
    const parts = m([p0]) > width() + 0.01 ? split(p0, width(), m) : [p0];
    // a word broken inside, or still too wide: the text did not fit
    if (parts.length > 1 || m([parts[0]]) > width() + 0.01) over = true;
    for (const p of parts) {
      if (line.length && m([...line, p]) > width() + 0.01) { lines.push(line); line = [p]; } else line.push(p);
    }
  }
  lines.push(line);
  return { lines, over };
}

const words$ = (line: Piece[]) => line.filter((p) => /\S/u.test(p.text)).length;

/** the paragraph's lines in the mode asked */
function paragraphLines(list: Piece[], width: number, mode: WrapMode, m: RunMeasure): { lines: Piece[][]; over: boolean } {
  const first = greedy(list, width, m);
  if (first.lines.length < 2 || first.over) return first;
  if (mode === 'balance') {
    // the narrowest width that keeps the same number of lines: lines about as long as each other
    let lo = 0, hi = width, best = first;
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2, r = greedy(list, mid, m);
      if (!r.over && r.lines.length <= first.lines.length) { best = r; hi = mid; } else lo = mid;
    }
    return best;
  }
  if (mode === 'pretty') {
    const n = first.lines.length, last = first.lines[n - 1], prev = first.lines[n - 2];
    // a word alone on the last line: the line before it gives up its last word, if that keeps the count
    if (words$(last) === 1 && words$(prev) >= 3) {
      const narrower = m(prev.slice(0, -1)) + 0.02, r = greedy(list, narrower, m);
      if (!r.over && r.lines.length === n) return r;
    }
  }
  return first;
}

/**
 * A text in lines no wider than `o.width`, measured by `measure` (a line's width). Line breaks in the
 * text are kept, as paragraphs.
 */
export function wrapText(text: string, measure: (s: string) => number, o: WrapOptions): Wrapped {
  const mode = o.mode ?? 'words', width = Math.max(0, o.width), all = String(text ?? ''), m = runMeasure(measure, o);
  const out: WrappedLine[] = [];
  let cut = false, base = 0;
  all.split('\n').forEach((para, k) => {
    // indented lines (a list's items, a drop cap): each as wide as its indent leaves it, broken greedily
    const indent = o.indent ? (i: number) => Math.max(0, o.indent!(k, i)) : null;
    const indented = indent && [0, 1, 2, 3, 4].some((i) => indent(i) > 0);
    const { lines, over } = indented ? greedy(pieces(para, mode, o, base), width, m, (i) => Math.max(1, width - indent(i))) : paragraphLines(pieces(para, mode, o, base), width, mode, m);
    cut = cut || over;
    lines.forEach((l, i) => {
      const last = l[l.length - 1], trail = last && last.gap === 'space' ? last.text.length - last.text.replace(/\s+$/u, '').length : 0;
      out.push({ text: shown(l), width: m(l), end: i === lines.length - 1, from: l[0]?.from ?? base, to: last ? last.to - trail : base, ...(last?.gap === 'soft' ? { hyphen: true } : {}), paragraph: k, ...(indented && indent(i) > 0 ? { indent: indent(i) } : {}) });
    });
    base += para.length + 1;
  });
  const most = Math.floor(o.maxLines ?? 0);
  if (most > 0 && out.length > most) {
    const kept = out.slice(0, most), last = kept[most - 1];
    // shortened letter by letter until the line and its ellipsis fit
    const range = all.slice(last.from, last.to);
    let g = graphemes(range.replace(/[\s\u00AD-]+$/u, ''));
    const widthOf = (n: string) => (o.measureRange ? o.measureRange(last.from, last.from + n.length, false) + measure(ELLIPSIS) : measure(n.replace(/\u00AD/g, '') + ELLIPSIS));
    while (g.length && widthOf(g.join('').trimEnd()) > width) g = g.slice(0, -1);
    const kept$ = g.join('').trimEnd(), s = kept$.replace(/\u00AD/g, '') + ELLIPSIS;
    kept[most - 1] = { text: s, width: widthOf(kept$), end: true, from: last.from, to: last.from + kept$.length, ellipsis: true, paragraph: last.paragraph, ...(last.indent ? { indent: last.indent } : {}) };
    return { lines: kept, width: Math.max(0, ...kept.map((l) => l.width)), cut: true };
  }
  return { lines: out, width: Math.max(0, ...out.map((l) => l.width)), cut };
}

export interface BoxFit {
  /** the type size to start from */
  size: number;
  /** none: that size; shrink: smaller down to `min` until the text fits; grow: the largest size that fits, up to `max` */
  fit?: 'none' | 'shrink' | 'grow';
  min?: number;
  max?: number;
  /** the box's height (nothing: as tall as the lines) and the line height in em */
  height?: number | null;
  lineHeight: number;
  /** a line's indent in em of the size it is set at (plan I14) */
  indentEm?: (paragraph: number, line: number) => number;
}

/** the height of `n` lines of type at a size: the first line's size, then a line height for each next one */
export const linesHeight = (n: number, size: number, lineHeight: number) => (n > 0 ? size * (1 + (n - 1) * lineHeight) : 0);

/**
 * A text sized and set in a box: `measureAt(line, size)` measures a line at a size. Shrinking or filling
 * looks for the largest size where the lines fit the width, the most lines and the height without
 * being cut; when none fits, the smallest size, its lines cut.
 */
export function wrapToBox(text: string, measureAt: (s: string, size: number) => number, o: WrapOptions & BoxFit, measureRangeAt?: (from: number, to: number, hyphen: boolean, size: number) => number): Wrapped & { size: number } {
  const at = (size: number) => {
    const em = o.indentEm, indent = em ? (p: number, l: number) => em(p, l) * size : o.indent;
    return wrapText(text, (s) => measureAt(s, size), { ...o, indent, ...(measureRangeAt ? { measureRange: (a: number, b: number, h: boolean) => measureRangeAt(a, b, h, size) } : {}) });
  };
  const fits = (size: number, w: Wrapped) => !w.cut && (o.height == null || linesHeight(w.lines.length, size, o.lineHeight) <= o.height + 0.01);
  const fit = o.fit ?? 'none';
  if (fit === 'none') return { ...at(o.size), size: o.size };
  const min = Math.max(1, Math.min(o.min ?? o.size * 0.5, o.size));
  const max = fit === 'grow' ? Math.max(o.size, o.max ?? (o.height != null ? o.height : o.size * 4)) : o.size;
  const top = at(max);
  if (fits(max, top)) return { ...top, size: max };
  const low = fit === 'grow' ? 1 : min, bottom = at(low);
  if (!fits(low, bottom)) return { ...bottom, size: low };
  let lo = low, hi = max, best = { ...bottom, size: low };
  for (let i = 0; i < 18 && hi - lo > 0.05; i++) {
    const mid = (lo + hi) / 2, w = at(mid);
    if (fits(mid, w)) { best = { ...w, size: mid }; lo = mid; } else hi = mid;
  }
  // whole tenths of a pixel, so the same text sets at the same size everywhere
  const size = Math.floor(best.size * 10) / 10, w = at(size);
  return fits(size, w) ? { ...w, size } : best;
}

/** a measurer that keeps what it measured, for a style (the font, the tracking): the same line is measured once */
export function cachedMeasure<F extends (s: string) => number>(style: string, measure: F): F {
  let seen = caches.get(style);
  if (!seen) { if (caches.size > 64) caches.delete(caches.keys().next().value!); seen = new Map(); caches.set(style, seen); }
  const memo = seen;
  return ((s: string) => {
    let w = memo.get(s);
    if (w === undefined) { if (memo.size > 4000) memo.clear(); w = measure(s); memo.set(s, w); }
    return w;
  }) as F;
}
const caches = new Map<string, Map<string, number>>();

/** what sets a text in a box: the text layer's settings that bear on where its lines go (plan I1) */
export interface TextBoxProps {
  /** a string, or runs in several styles (plan I3): set here by their words */
  text: unknown;
  size: number;
  lineHeight: number;
  align: 'left' | 'center' | 'right';
  baseline?: string;
  /** the column's width: nothing, the lines are the text's own (as before) */
  width?: number | null;
  height?: number | null;
  wrap?: WrapMode;
  verticalAlign?: 'top' | 'middle' | 'bottom';
  justify?: boolean;
  fit?: 'none' | 'shrink' | 'grow';
  minSize?: number;
  maxLines?: number;
  padding?: number;
  lang?: string;
  /** each paragraph an item of a list (plan I14): with a bullet, or numbered, indented, its mark in the margin */
  list?: 'none' | 'bullet' | 'numbered';
  bullet?: string;
  /** the items' indent, in em */
  listIndent?: number;
  /** 2 or 3 columns side by side in the width, `columnGap` em apart, balanced (plan I14); with a height, each filled to it in turn */
  columns?: number;
  columnGap?: number;
  /** tab stops every `tabSize` em from a line's start (plan I14) */
  tabSize?: number;
  /** a drop cap: the first letter as tall as this many lines (2 to 4), the lines beside it indented; 0, none (plan I14) */
  dropCap?: number;
}

/** a drop cap: its letter, where its baseline starts, the size it is set at */
export interface DropCap { text: string; x: number; y: number; size: number; from: number; to: number }

/** how far capitals rise above the baseline, in em: the drop cap's capitals reach the first line's */
const CAP_HEIGHT = 0.72;

export interface LaidLine { text: string; x: number; y: number; width: number; end: boolean; from: number; to: number; hyphen?: boolean; ellipsis?: boolean; paragraph?: number; /** how far it starts in from the column's left (plan I14) */ indent?: number }

/** a list item's mark: its text, right-aligned at x in the margin, on the baseline of its first line */
export interface ListMarker { text: string; x: number; y: number; line: number; item: number }

export interface TextBox {
  /** the type size the lines are set at (another than the layer's when shrunk or filled) */
  size: number;
  lines: LaidLine[];
  /** the box the lines sit in, padding included: what a background fills, what the layer measures */
  box: { x: number; y: number; w: number; h: number };
  /** how far above its baseline a line's type starts, at that size */
  top: number;
  /** the column's width when set (lines justified to it); null when the text has none */
  column: number | null;
  cut: boolean;
  /** a list's marks (plan I14) */
  markers?: ListMarker[];
  dropCap?: DropCap;
}

/** the paragraphs of a text that are items of a list: those with words (a blank line between items is none) */
const itemsOf = (text: string) => text.split('\n').map((p) => /\S/u.test(p));

/**
 * A line with tabs as cells, one at each tab stop after the one before it (every `stop` from the line's start): what
 * a line of prices aligns on. A line with none stays as it is. The cells share the line's baseline and keep their
 * place in the text, so its styles and the typewriter follow them.
 */
function tabCells(lines: LaidLine[], text: string, stop: number, width: (from: number, to: number) => number): LaidLine[] {
  if (!(stop > 0) || !text.includes('\t')) return lines;
  return lines.flatMap((line) => {
    if (!line.text.includes('\t')) return [line];
    const out: LaidLine[] = [], parts = line.text.split('\t');
    let from = line.from, x = 0;
    parts.forEach((part, i) => {
      const to = from + part.length, w = part ? width(from, to) : 0;
      if (part) {
        const cell: LaidLine = { ...line, text: part, x: line.x + x, width: w, from, to, end: i === parts.length - 1 ? line.end : true };
        if (i < parts.length - 1) { delete cell.hyphen; delete cell.ellipsis; }
        out.push(cell);
      }
      x = (Math.floor((x + w) / stop + 1e-6) + 1) * stop;
      from = to + 1;
    });
    return out.length ? out : [line];
  });
}

/** the marks of a list's items, by the lines laid out: a bullet or a number before each item's first line */
function listMarkers(p: TextBoxProps, lines: LaidLine[], size: number): ListMarker[] | undefined {
  if (!p.list || p.list === 'none') return undefined;
  const out: ListMarker[] = [], seen = new Set<number>(), gap = size * 0.4;
  let n = 0;
  lines.forEach((line, i) => {
    const k = line.paragraph ?? 0;
    if (seen.has(k) || !/\S/u.test(line.text)) return;
    seen.add(k);
    n++;
    out.push({ text: p.list === 'numbered' ? `${n}.` : (p.bullet || '•'), x: line.x - gap, y: line.y, line: i, item: n - 1 });
  });
  return out;
}

/** how far above the baseline the type starts, for a baseline setting (as the text layer measures it) */
export function typeTop(baseline: string | undefined, size: number): number {
  return baseline === 'top' ? 0 : baseline === 'middle' ? -size * 0.5 : baseline === 'bottom' ? -size : -size * 0.8;
}

const alignedX = (align: TextBoxProps['align'], w: number) => (align === 'center' ? -w / 2 : align === 'right' ? -w : 0);

/**
 * Where a text's lines go, measured by `measureAt(line, size)`. The origin is the first line's
 * baseline. With no width, the lines are the text's own, aligned on the origin (as the text layer
 * always set them). With a width, the column runs from the origin to the right, around it or to its
 * left by the alignment; the lines are broken to it, sized to fit when asked, and with a height they
 * sit at its top, middle or bottom.
 */
export function layoutTextBox(p: TextBoxProps, measureAt: (s: string, size: number) => number, measureRangeAt?: (from: number, to: number, hyphen: boolean, size: number) => number): TextBox {
  // the words of either form of text (plan I3)
  const pad = Math.max(0, p.padding ?? 0), text = plainText(p.text);
  // a list's items indented (plan I14), their marks in the margin
  const items = p.list && p.list !== 'none' ? itemsOf(text) : null, listEm = items ? (k: number) => (items[k] ? Math.max(0, p.listIndent ?? 1.4) : 0) : null;
  // a drop cap (plan I14): the first letter of the text, as tall as its first lines, those lines indented beside it
  const capLines = Math.round(p.dropCap ?? 0) >= 2 ? Math.min(4, Math.round(p.dropCap!)) : 0;
  const capAt = capLines ? /\S/u.exec(text.split('\n')[0])?.index ?? -1 : -1;
  const capText = capAt >= 0 ? (graphemes(text.slice(capAt))[0] ?? '') : '';
  const capSizeOf = (size: number) => ((capLines - 1) * p.lineHeight * size + CAP_HEIGHT * size) / CAP_HEIGHT;
  const capEm = capText ? (measureAt(capText, capSizeOf(p.size)) + 0.15 * p.size) / p.size : 0;
  const indentEm = listEm || capText ? (k: number, line = 0) => (listEm ? listEm(k) : 0) + (capText && k === 0 && line < capLines ? capEm : 0) : null;
  /** a line's indent in em where each typed line is its own (no width): a list's, and beside the drop cap its first lines */
  const ownEm = (i: number) => (listEm ? listEm(i) : 0) + (capText && i < capLines ? capEm : 0);
  /** the lines with the drop cap's letter taken from the first, and the cap where it goes */
  const withCap = (lines: LaidLine[], size: number): { lines: LaidLine[]; dropCap?: DropCap } => {
    if (!capText || !lines.length) return { lines };
    const first = lines[0], cut = capAt + capText.length - first.from;
    const rest = first.text.slice(Math.max(0, cut)), lost = measureAt(first.text.slice(0, Math.max(0, cut)), size);
    const out = [{ ...first, text: rest.replace(/^\s+/u, ''), from: first.from + Math.max(0, cut) + (rest.length - rest.replace(/^\s+/u, '').length), width: Math.max(0, first.width - lost) }, ...lines.slice(1)];
    const below = lines.slice(0, capLines).filter((l) => (l.paragraph ?? 0) === 0);
    return { lines: out, dropCap: { text: capText, x: first.x - capEm * size, y: below[below.length - 1]?.y ?? first.y, size: capSizeOf(size), from: capAt, to: capAt + capText.length } };
  };
  if (!(typeof p.width === 'number' && p.width > 0)) {
    const size = p.size, top = typeTop(p.baseline, size);
    let at = 0;
    const lines = text.split('\n').map((t, i) => {
      const from = at, to = at + t.length, w = measureRangeAt ? measureRangeAt(from, to, false, size) : measureAt(t, size), ind = ownEm(i) * size;
      at = to + 1;
      return { text: t, x: alignedX(p.align, w + ind) + ind, y: i * p.lineHeight * size, width: w, end: true, from, to, ...(items ? { paragraph: i } : {}) };
    });
    const stop = (p.tabSize ?? 4) * size, rangeAt = (a: number, b: number) => (measureRangeAt ? measureRangeAt(a, b, false, size) : measureAt(text.slice(a, b), size));
    // a line with tabs: as wide as its last cell reaches, aligned as a whole
    if (text.includes('\t')) lines.forEach((l, i) => {
      if (!l.text.includes('\t')) return;
      const cells = tabCells([{ ...l, x: 0 }], text, stop, rangeAt), w = Math.max(0, ...cells.map((c) => c.x + c.width)), ind = ownEm(i) * size;
      lines[i] = { ...l, width: w, x: alignedX(p.align, w + ind) + ind };
    });
    const w = Math.max(0, ...lines.map((l, i) => l.width + ownEm(i) * size)), h = linesHeight(lines.length, size, p.lineHeight);
    const capped = withCap(tabCells(lines, text, stop, rangeAt), size), laid = capped.lines;
    return { size, lines: laid, box: { x: alignedX(p.align, w) - pad, y: top - pad, w: w + pad * 2, h: h + pad * 2 }, top, column: null, cut: false, ...(items ? { markers: listMarkers(p, laid, size) } : {}), ...(capped.dropCap ? { dropCap: capped.dropCap } : {}) };
  }
  const full = p.width, height = typeof p.height === 'number' && p.height > 0 ? p.height : null;
  // columns side by side (plan I14): the text broken to one column's width
  const cols = Math.max(1, Math.min(3, Math.round(p.columns ?? 1))), gapEm = Math.max(0, p.columnGap ?? 1.5);
  const width = cols > 1 ? Math.max(1, (full - gapEm * p.size * (cols - 1)) / cols) : full;
  const r = wrapToBox(text, measureAt, { width, mode: p.wrap, maxLines: p.maxLines, lang: p.lang, size: p.size, fit: p.fit, min: p.minSize, height, lineHeight: p.lineHeight, ...(indentEm ? { indentEm } : {}) }, measureRangeAt);
  const size = r.size, top = typeTop(p.baseline, size), left = alignedX(p.align, full), step = p.lineHeight * size, gap = gapEm * size;
  // how many lines each column holds: as many as its height takes, else as even as the columns can be
  const perCol = cols === 1 ? Math.max(1, r.lines.length) : height != null ? Math.max(1, Math.floor((height - size) / step + 1e-6) + 1) : Math.max(1, Math.ceil(r.lines.length / cols));
  const rowsUsed = Math.min(r.lines.length, perCol);
  const used = linesHeight(rowsUsed, size, p.lineHeight), room = height ?? used;
  const dy = height == null ? 0 : p.verticalAlign === 'middle' ? (room - used) / 2 : p.verticalAlign === 'bottom' ? room - used : 0;
  const lines0 = r.lines.map((l, i) => {
    const ind = l.indent ?? 0, room = width - ind;
    // the last column takes what is left over
    const col = Math.min(cols - 1, Math.floor(i / perCol)), row = i - col * perCol, cx = left + col * (width + gap);
    return {
      text: l.text, width: l.width, end: l.end, from: l.from, to: l.to, ...(l.hyphen ? { hyphen: true } : {}), ...(l.ellipsis ? { ellipsis: true } : {}), ...(items || capText ? { paragraph: l.paragraph } : {}), ...(ind ? { indent: ind } : {}),
      x: cx + ind + (p.justify ? 0 : p.align === 'center' ? (room - l.width) / 2 : p.align === 'right' ? room - l.width : 0),
      y: dy + row * step,
    };
  });
  const capped = withCap(tabCells(lines0, text, (p.tabSize ?? 4) * size, (a, b) => (measureRangeAt ? measureRangeAt(a, b, false, size) : measureAt(text.slice(a, b), size))), size), lines = capped.lines;
  // the last column may run past a height it was given more than it holds
  const tall = Math.max(used, ...lines.map((l) => l.y - dy + size));
  return { size, lines, box: { x: left - pad, y: top - pad, w: full + pad * 2, h: (height ?? tall) + pad * 2 }, top, column: width, cut: r.cut, ...(items ? { markers: listMarkers(p, lines, size) } : {}), ...(capped.dropCap ? { dropCap: capped.dropCap } : {}) };
}

/**
 * Where each word of a laid line goes: `advance(s)` is how far a run of text moves the pen (its
 * tracking after the last letter counted), `width(s)` its width as the lines measure it. A justified
 * line, but a paragraph's last, spreads its words to the column.
 */
export function lineWords(l: TextBox, line: LaidLine, justify: boolean, advance: (s: string) => number, width: (s: string) => number): { text: string; x: number; w: number }[] {
  const parts = line.text.split(/(\s+)/u), gaps = parts.filter((x, i) => i % 2 === 1 && x).length;
  const extra = justify && l.column != null && !line.end && gaps > 0 ? (l.column - (line.indent ?? 0) - line.width) / gaps : 0;
  const out: { text: string; x: number; w: number }[] = [];
  let prefix = '', gap = 0;
  parts.forEach((part, i) => {
    if (i % 2 === 0 && part) out.push({ text: part, x: line.x + (prefix ? advance(prefix) : 0) + extra * gap, w: width(part) });
    if (i % 2 === 1 && part) gap++;
    prefix += part;
  });
  return out;
}

/** the background boxes of a laid text: the whole box, one per line or one per word, each with the padding around it */
export function textBackgrounds(l: TextBox, mode: 'block' | 'line' | 'word', padding: number, justify: boolean, words: (line: LaidLine) => { x: number; w: number }[]): { x: number; y: number; w: number; h: number }[] {
  if (mode === 'block') return [l.box];
  const pad = Math.max(0, padding), out: { x: number; y: number; w: number; h: number }[] = [];
  for (const line of l.lines) {
    const y = line.y + l.top - pad, h = l.size + pad * 2;
    const parts = mode === 'word' ? words(line) : [{ x: line.x, w: l.column != null && justify && !line.end ? l.column : line.width }];
    for (const b of parts) if (b.w > 0) out.push({ x: b.x - pad, y, w: b.w + pad * 2, h });
  }
  return out;
}

/** how far a laid line runs: its own width, or the column's when it is a justified line but a paragraph's last */
export const lineSpan = (l: TextBox, line: LaidLine, justify: boolean) => ({ x: line.x, w: justify && l.column != null && !line.end ? l.column - (line.indent ?? 0) : line.width });

export interface Decorations {
  /** under the baseline: its distance below it and its thickness, in em */
  underline?: { offset: number; width: number } | null;
  /** through the letters, at about the height of a lowercase letter's middle: its thickness in em */
  strike?: { width: number } | null;
  /** a marker band behind the lower part of each line */
  highlight?: boolean;
  justify?: boolean;
  /** the share of each line shown (a typewriter): decorations follow the letters */
  shown?: number[];
}

type Band = { x: number; y: number; w: number; h: number };

/** the rectangles of a laid text's underline, strike-through and highlight, line by line (plan I2) */
export function textDecorations(l: TextBox, o: Decorations): { underline: Band[]; strike: Band[]; highlight: Band[] } {
  const out = { underline: [] as Band[], strike: [] as Band[], highlight: [] as Band[] }, s = l.size;
  l.lines.forEach((line, i) => {
    if (!line.text.trim()) return;
    const span = lineSpan(l, line, !!o.justify), w = span.w * Math.max(0, Math.min(1, o.shown?.[i] ?? 1));
    if (w <= 0) return;
    // the alphabetic baseline: the type's top, then 0.8 em down (as the text layer measures its type)
    const base = line.y + l.top + s * 0.8;
    if (o.highlight) out.highlight.push({ x: span.x - s * 0.08, y: base - s * 0.42, w: w + s * 0.16, h: s * 0.56 });
    if (o.underline) out.underline.push({ x: span.x, y: base + s * o.underline.offset, w, h: Math.max(0.5, s * o.underline.width) });
    if (o.strike) { const h = Math.max(0.5, s * o.strike.width); out.strike.push({ x: span.x, y: base - s * 0.28 - h / 2, w, h }); }
  });
  return out;
}
