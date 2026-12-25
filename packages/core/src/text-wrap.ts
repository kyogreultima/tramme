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
}

export interface WrappedLine {
  /** what the line shows: the spaces where it breaks left out, a hyphen added where a word was hyphenated */
  text: string;
  /** its width as measured */
  width: number;
  /** the last line of its paragraph (a justified text leaves it as it is) */
  end: boolean;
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
interface Piece { text: string; gap: Gap }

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
function pieces(paragraph: string, mode: WrapMode, o: WrapOptions): Piece[] {
  const g = graphemes(paragraph, o.lang), out: Piece[] = [];
  const thai = southEastBreaks(paragraph, o.lang);
  let at = 0, cur = '';
  const push = (gap: Gap) => { out.push({ text: cur, gap }); cur = ''; };
  for (let i = 0; i < g.length; i++) {
    const ch = g[i], next = g[i + 1];
    at += ch.length;
    if (ch === SOFT_HYPHEN) { if (cur && next !== undefined) push('soft'); continue; }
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
  else out[out.length - 1].gap = 'end';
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
  return bits.map((b, i) => (i < bits.length - 1 ? { text: b, gap: 'soft' as Gap } : { text: b + m[2], gap: p.gap }));
}

/** no line starts with « ! » or a closing sign, none ends with an opening one: such a piece is glued to its neighbour */
function glue(list: Piece[]): Piece[] {
  const out: Piece[] = [];
  for (const p of list) {
    const prev = out[out.length - 1];
    if (prev && prev.gap !== 'end' && (NOT_FIRST.test(p.text) || NOT_LAST.test(prev.text.trimEnd()))) {
      prev.text += p.text;
      prev.gap = p.gap;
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

/** a piece wider than the width, in bits that fit (letter by letter) */
function split(p: Piece, width: number, measure: (s: string) => number): Piece[] {
  const g = graphemes(p.text), out: Piece[] = [];
  let bit = '';
  for (const ch of g) {
    // never a bit that starts with « ! » or a space: it stays a little wide instead
    if (bit && measure((bit + ch).trimEnd()) > width && !NOT_FIRST.test(ch) && !SPACE.test(ch)) { out.push({ text: bit, gap: 'none' }); bit = ch; } else bit += ch;
  }
  out.push({ text: bit, gap: p.gap });
  return out;
}

/** a paragraph's pieces in greedy lines, each as wide as it may be */
function greedy(list: Piece[], width: number, measure: (s: string) => number): { lines: Piece[][]; over: boolean } {
  const lines: Piece[][] = [];
  let line: Piece[] = [], over = false;
  for (const p0 of list) {
    const parts = measure(shown([p0])) > width + 0.01 ? split(p0, width, measure) : [p0];
    // a word broken inside, or still too wide: the text did not fit
    if (parts.length > 1 || measure(shown([parts[0]])) > width + 0.01) over = true;
    for (const p of parts) {
      if (line.length && measure(shown([...line, p])) > width + 0.01) { lines.push(line); line = [p]; } else line.push(p);
    }
  }
  lines.push(line);
  return { lines, over };
}

const words$ = (line: Piece[]) => line.filter((p) => /\S/u.test(p.text)).length;

/** the paragraph's lines in the mode asked */
function paragraphLines(list: Piece[], width: number, mode: WrapMode, measure: (s: string) => number): { lines: Piece[][]; over: boolean } {
  const first = greedy(list, width, measure);
  if (first.lines.length < 2 || first.over) return first;
  if (mode === 'balance') {
    // the narrowest width that keeps the same number of lines: lines about as long as each other
    let lo = 0, hi = width, best = first;
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2, r = greedy(list, mid, measure);
      if (!r.over && r.lines.length <= first.lines.length) { best = r; hi = mid; } else lo = mid;
    }
    return best;
  }
  if (mode === 'pretty') {
    const n = first.lines.length, last = first.lines[n - 1], prev = first.lines[n - 2];
    // a word alone on the last line: the line before it gives up its last word, if that keeps the count
    if (words$(last) === 1 && words$(prev) >= 3) {
      const narrower = measure(shown(prev.slice(0, -1))) + 0.02, r = greedy(list, narrower, measure);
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
  const mode = o.mode ?? 'words', width = Math.max(0, o.width);
  const out: WrappedLine[] = [];
  let cut = false;
  for (const para of String(text ?? '').split('\n')) {
    const { lines, over } = paragraphLines(pieces(para, mode, o), width, mode, measure);
    cut = cut || over;
    lines.forEach((l, i) => { const s = shown(l); out.push({ text: s, width: measure(s), end: i === lines.length - 1 }); });
  }
  const most = Math.floor(o.maxLines ?? 0);
  if (most > 0 && out.length > most) {
    const kept = out.slice(0, most), last = kept[most - 1];
    let g = graphemes(last.text.replace(/[\s-]+$/u, ''));
    while (g.length && measure(g.join('').trimEnd() + ELLIPSIS) > width) g = g.slice(0, -1);
    const s = g.join('').trimEnd() + ELLIPSIS;
    kept[most - 1] = { text: s, width: measure(s), end: true };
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
}

/** the height of `n` lines of type at a size: the first line's size, then a line height for each next one */
export const linesHeight = (n: number, size: number, lineHeight: number) => (n > 0 ? size * (1 + (n - 1) * lineHeight) : 0);

/**
 * A text sized and set in a box: `measureAt(line, size)` measures a line at a size. Shrinking or filling
 * looks for the largest size where the lines fit the width, the most lines and the height without
 * being cut; when none fits, the smallest size, its lines cut.
 */
export function wrapToBox(text: string, measureAt: (s: string, size: number) => number, o: WrapOptions & BoxFit): Wrapped & { size: number } {
  const at = (size: number) => wrapText(text, (s) => measureAt(s, size), o);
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
}

export interface LaidLine { text: string; x: number; y: number; width: number; end: boolean }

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
export function layoutTextBox(p: TextBoxProps, measureAt: (s: string, size: number) => number): TextBox {
  // the words of either form of text (plan I3)
  const pad = Math.max(0, p.padding ?? 0), text = plainText(p.text);
  if (!(typeof p.width === 'number' && p.width > 0)) {
    const size = p.size, top = typeTop(p.baseline, size);
    const lines = text.split('\n').map((t, i) => { const w = measureAt(t, size); return { text: t, x: alignedX(p.align, w), y: i * p.lineHeight * size, width: w, end: true }; });
    const w = Math.max(0, ...lines.map((l) => l.width)), h = linesHeight(lines.length, size, p.lineHeight);
    return { size, lines, box: { x: alignedX(p.align, w) - pad, y: top - pad, w: w + pad * 2, h: h + pad * 2 }, top, column: null, cut: false };
  }
  const width = p.width, height = typeof p.height === 'number' && p.height > 0 ? p.height : null;
  const r = wrapToBox(text, measureAt, { width, mode: p.wrap, maxLines: p.maxLines, lang: p.lang, size: p.size, fit: p.fit, min: p.minSize, height, lineHeight: p.lineHeight });
  const size = r.size, top = typeTop(p.baseline, size), left = alignedX(p.align, width);
  const used = linesHeight(r.lines.length, size, p.lineHeight), room = height ?? used;
  const dy = height == null ? 0 : p.verticalAlign === 'middle' ? (room - used) / 2 : p.verticalAlign === 'bottom' ? room - used : 0;
  const lines = r.lines.map((l, i) => ({
    text: l.text, width: l.width, end: l.end,
    x: left + (p.justify ? 0 : p.align === 'center' ? (width - l.width) / 2 : p.align === 'right' ? width - l.width : 0),
    y: dy + i * p.lineHeight * size,
  }));
  return { size, lines, box: { x: left - pad, y: top - pad, w: width + pad * 2, h: room + pad * 2 }, top, column: width, cut: r.cut };
}

/**
 * Where each word of a laid line goes: `advance(s)` is how far a run of text moves the pen (its
 * tracking after the last letter counted), `width(s)` its width as the lines measure it. A justified
 * line, but a paragraph's last, spreads its words to the column.
 */
export function lineWords(l: TextBox, line: LaidLine, justify: boolean, advance: (s: string) => number, width: (s: string) => number): { text: string; x: number; w: number }[] {
  const parts = line.text.split(/(\s+)/u), gaps = parts.filter((x, i) => i % 2 === 1 && x).length;
  const extra = justify && l.column != null && !line.end && gaps > 0 ? (l.column - line.width) / gaps : 0;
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
export const lineSpan = (l: TextBox, line: LaidLine, justify: boolean) => ({ x: line.x, w: justify && l.column != null && !line.end ? l.column : line.width });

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
