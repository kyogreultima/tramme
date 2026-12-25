// Text that fits its place (plan C1): the frame's safe area, and one way to size and break a text
// to a width — balanced lines first, then a smaller size down to a floor, then an ellipsis — that
// every recipe, dressing and pack shares. Measured with the caller's canvas when it has one,
// estimated otherwise (the command line, tests), with the same estimate the checks use.

import { graphemes } from './graphemes.ts';
import type { Rect } from './registry.ts';

/** a glyph's width in ems in a common sans: capitals wider, narrow letters and spaces thinner */
export function glyphWidth(ch: string): number {
  if (ch === ' ') return 0.27;
  if (/[iljtfrI.,:;'!|]/.test(ch)) return 0.3;
  if (/[MW]/.test(ch)) return 0.86;
  if (/[mw]/.test(ch)) return 0.8;
  if (/[A-Z]/.test(ch)) return 0.66;
  return 0.54;
}

/** a line's width without a canvas: its glyphs, wider in a heavy weight, plus the tracking (in ems) */
export function estimateLineWidth(line: string, size: number, weight = 400, tracking = 0): number {
  const chars = graphemes(line), bold = 1 + Math.max(0, weight - 400) / 500 * 0.12;
  return size * (chars.reduce((w, c) => w + glyphWidth(c), 0) * bold + tracking * Math.max(0, chars.length - 1));
}

/**
 * Where text is safe in a frame of this shape. A tall frame (taller than 1.6 times its width) is a
 * social vertical: clear of the platforms' interface (TikTok, Reels, Shorts: the top bar, the column of
 * buttons on the right, the caption and the account at the bottom). Any other is broadcast title safe,
 * 10 % from each edge.
 */
/** the smallest type a phone reads (px): 3 % of the frame's shorter side; the text-size check and every recipe go by it (plan E4) */
export const readableSize = (width: number, height: number) => Math.round(Math.min(width, height) * 0.03);

export function safeArea(width: number, height: number): Rect {
  if (height / width > 1.6) {
    const x = width * 0.06, y = height * 0.14, right = width - (140 * width) / 1080;
    return { x, y, w: right - x, h: height * 0.65 - y };
  }
  return { x: width * 0.1, y: height * 0.1, w: width * 0.8, h: height * 0.8 };
}

/** the broadcast action safe area (5 % from each edge): where pictures, not text, may reach */
export function actionArea(width: number, height: number): Rect {
  return { x: width * 0.05, y: height * 0.05, w: width * 0.9, h: height * 0.9 };
}

export interface FitOptions {
  /** the widest a line may be */
  width: number;
  /** the most lines (2 by default) */
  lines?: number;
  /** the size to start from, and the smallest it may go */
  max: number;
  min: number;
  weight?: number;
  tracking?: number;
  /** a text's width at a size: the caller's canvas; the shared estimate without one */
  measure?: (text: string, size: number) => number;
}

export interface Fitted {
  size: number;
  lines: string[];
  /** the lines joined by line breaks, as a text layer takes them */
  text: string;
  /** the widest line at that size */
  width: number;
  /** shortened with an ellipsis: it did not fit even at the smallest size */
  cut: boolean;
}

const ELLIPSIS = '…';

/**
 * A text sized and broken to a width: at each size from `max` down to `min`, the words in as few lines
 * as fit (at most `lines`), balanced so the lines are about as long; the first size where they fit
 * wins. At the floor, a word too long for the width is broken, and the last line ends in an ellipsis.
 * Line breaks in the text are kept.
 */
export function fitText(text: string, o: FitOptions): Fitted {
  const most = Math.max(1, Math.floor(o.lines ?? 2)), weight = o.weight ?? 400, tracking = o.tracking ?? 0;
  const measure = o.measure ?? ((s: string, size: number) => estimateLineWidth(s, size, weight, tracking));
  const paragraphs = text.split('\n').map((p) => p.split(/\s+/).filter(Boolean));
  // whole pixel sizes, so a caller that rounds the size keeps what fitted
  const max = Math.max(1, Math.floor(o.max)), min = Math.max(1, Math.min(Math.floor(o.min), max));
  for (let size = max; size >= min; size = size > min ? Math.max(min, Math.min(size - 1, Math.floor(size * 0.94))) : min - 1) {
    const lines = wrapAll(paragraphs, size, o.width, measure);
    if (lines && lines.length <= most) {
      const out = balance(paragraphs, size, o.width, measure, lines.length) ?? lines;
      return done(out, size, measure, false);
    }
  }
  // at the floor: words broken where they must be, the lines past the last cut with an ellipsis
  const size = min, lines = wrapAll(paragraphs, size, o.width, measure, true)!;
  const kept = lines.slice(0, most);
  const cut = lines.length > most || kept.some((l) => measure(l, size) > o.width + 0.5);
  if (lines.length > most) kept[most - 1] = shorten(`${kept[most - 1]}${ELLIPSIS}`, size, o.width, measure);
  return done(kept.map((l) => (measure(l, size) > o.width + 0.5 ? shorten(l, size, o.width, measure) : l)), size, measure, cut);
}

function done(lines: string[], size: number, measure: (s: string, size: number) => number, cut: boolean): Fitted {
  return { size, lines, text: lines.join('\n'), width: Math.max(0, ...lines.map((l) => measure(l, size))), cut };
}

/** each paragraph's words in greedy lines; null when a word alone is wider than the width (unless `breakWords`) */
function wrapAll(paragraphs: string[][], size: number, width: number, measure: (s: string, size: number) => number, breakWords = false): string[] | null {
  const out: string[] = [];
  for (const words of paragraphs) {
    let line = '';
    for (const word0 of words) {
      const pieces = measure(word0, size) <= width ? [word0] : breakWords ? breakWord(word0, size, width, measure) : null;
      if (!pieces) return null;
      for (const word of pieces) {
        const next = line ? `${line} ${word}` : word;
        if (line && measure(next, size) > width) { out.push(line); line = word; } else line = next;
      }
    }
    out.push(line);
  }
  return out;
}

/** the narrowest width at which the paragraphs still take `count` lines: lines about as long as each other */
function balance(paragraphs: string[][], size: number, width: number, measure: (s: string, size: number) => number, count: number): string[] | null {
  let lo = 0, hi = width, best: string[] | null = null;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2, lines = wrapAll(paragraphs, size, mid, measure);
    if (lines && lines.length <= count) { best = lines; hi = mid; } else lo = mid;
  }
  return best;
}

/** a word too long for the width, in pieces that fit */
function breakWord(word: string, size: number, width: number, measure: (s: string, size: number) => number): string[] {
  const out: string[] = [];
  let piece = '';
  for (const ch of word) {
    if (piece && measure(piece + ch, size) > width) { out.push(piece); piece = ch; } else piece += ch;
  }
  if (piece) out.push(piece);
  return out;
}

/** a line shortened until it fits, ending in an ellipsis */
function shorten(line: string, size: number, width: number, measure: (s: string, size: number) => number): string {
  let chars = graphemes(line.replace(new RegExp(`${ELLIPSIS}$`), ''));
  while (chars.length > 1 && measure(chars.join('').trimEnd() + ELLIPSIS, size) > width) chars = chars.slice(0, -1);
  return chars.join('').trimEnd() + ELLIPSIS;
}
