// Captions from a transcript: the words said, a few at a time, at the moment
// they are said, the word being spoken set apart. Groups break at pauses and
// sentence ends. The layer's in point reads the transcript from `start`, like
// a video layer: a transcript in the time of an uncut video lines up with it,
// a transcript remapped after cuts starts at 0. Following a video or sound
// layer, the words keep that layer's file time instead: its start, its loop
// and its speed curve.

import { NothingChosen, captionGroups, estimateLineWidth, isTranscript, mediaTime, type CaptionGroup, type Host, type NodeType, type Paint, type Transcript, type Vec2 } from '@tramme/core';
import { canvasPaint, roundRect } from './paint.ts';
import { measureCtx } from './text.ts';

interface CaptionProps {
  transcript: string | null;
  start: number;
  follow: string | null;
  maxWords: number;
  maxChars: number;
  font: string | null;
  size: number;
  weight: number;
  uppercase: boolean;
  width: number;
  lineHeight: number;
  color: string;
  activeColor: string;
  highlight: 'color' | 'box' | 'scale' | 'none';
  animation: 'pop' | 'rise' | 'fade' | 'none';
  box: Paint;
  boxPadding: Vec2;
  boxRadius: number;
  stroke: string | null;
  strokeWidth: number;
}

const groupsCache = new WeakMap<object, Map<string, CaptionGroup[]>>();
function groupsOf(t: Transcript, maxWords: number, maxChars: number): CaptionGroup[] {
  let byKey = groupsCache.get(t);
  if (!byKey) { byKey = new Map(); groupsCache.set(t, byKey); }
  const key = `${maxWords}|${maxChars}`;
  let g = byKey.get(key);
  if (!g) { g = captionGroups(t.words, { maxWords, maxChars }); byKey.set(key, g); }
  return g;
}

/** languages written right to left: their words go from the right */
const RTL = /^(ar|he|fa|ur|yi|ps|sd|ug|dv)\b/i;
/** languages written without spaces between words: a word may break between any two characters */
const UNSPACED = /^(ja|zh|th|lo|km|my)\b/i;
/** French double punctuation and closing signs, which never start a line (« mot ! », « 50 % ») */
const GLUED = /^[!?:;»%\u00BB\u203A)\]}…]+$/;

/** a word of a caption placed on its line: its index in the group, its text, its width, and its left edge (the line centred on 0) */
export interface PlacedWord { i: number; w: string; width: number; x: number }
/** a group laid out: its lines, and the scale that fits the longest word in the width (1 when it fits) */
export interface CaptionLayout { lines: PlacedWord[][]; scale: number }

/**
 * A group of caption words laid out in `width` (plan C5). The whole group shrinks, never word by word,
 * until its widest word (with `pad`, what the highlight, outline and background add to a line) fits;
 * then the words wrap at the width, and the lines are balanced (« 3 / 3 » rather than « 5 / 1 »).
 * French double punctuation stays with the word before it; in a right-to-left language the words go
 * from the right; in a language written without spaces, words join with none and a word wider than
 * the line breaks between characters. `measure` is at the caption's size.
 */
export function layoutCaption(words: string[], measure: (s: string) => number, o: { width: number; pad: number; padPerWidth?: number; language?: string }): CaptionLayout {
  const rtl = RTL.test(o.language ?? '') || words.some((w) => /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.test(w));
  const unspaced = UNSPACED.test(o.language ?? '');
  const space = unspaced ? 0 : measure(' ');
  // units that never break inside: a word with the punctuation glued after it
  type Piece = { i: number; w: string; width: number };
  const units: Piece[][] = [];
  words.forEach((w, i) => {
    const piece = { i, w, width: measure(w) };
    if (units.length && GLUED.test(w)) units[units.length - 1].push(piece); else units.push([piece]);
  });
  const unitW = (u: Piece[]) => u.reduce((n, x) => n + x.width, 0) + space * (u.length - 1);
  const k = o.padPerWidth ?? 0;
  let widest = Math.max(1, ...units.map(unitW));
  let scale = 1;
  if (unspaced) {
    // a long word breaks between characters instead of shrinking the group
    const room = (o.width - o.pad) / (1 + k);
    const split: Piece[][] = [];
    for (const u of units) {
      if (unitW(u) <= room) { split.push(u); continue; }
      for (const piece of u) for (const ch of [...piece.w]) split.push([{ i: piece.i, w: ch, width: measure(ch) }]);
    }
    units.splice(0, units.length, ...split);
    widest = Math.max(1, ...units.map(unitW));
  }
  scale = Math.min(1, o.width / (widest * (1 + k) + o.pad));
  const room = o.width / scale - o.pad - widest * k;
  const wrap = (target: number) => {
    const lines: Piece[][][] = [[]];
    let w = 0;
    for (const u of units) {
      const uw = unitW(u), line = lines[lines.length - 1];
      if (line.length && w + space + uw > target + 1e-6) { lines.push([u]); w = uw; }
      else { line.push(u); w += (line.length > 1 ? space : 0) + uw; }
    }
    return lines;
  };
  // the fewest lines at the full width, then the narrowest width that keeps that many
  const n = wrap(room).length;
  let lo = widest, hi = Math.max(widest, room);
  for (let step = 0; step < 24 && hi - lo > 0.5; step++) { const mid = (lo + hi) / 2; if (wrap(mid).length <= n) hi = mid; else lo = mid; }
  const lines = wrap(hi).map((line) => {
    const pieces = line.flat();
    // the characters of a broken word follow each other with no space; words (a glued sign too) are spaced
    const gaps = pieces.map((piece, j) => (j === 0 || pieces[j - 1].i === piece.i ? 0 : space));
    const width = pieces.reduce((acc, x, j) => acc + x.width + gaps[j], 0);
    let x = rtl ? width / 2 : -width / 2;
    return pieces.map((piece, j) => {
      const gap = gaps[j];
      const at = rtl ? x - gap - piece.width : x + gap;
      x = rtl ? at : at + piece.width;
      return { i: piece.i, w: piece.w, width: piece.width, x: at };
    });
  });
  return { lines, scale };
}

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
const back = (x: number) => { const c = 1.7; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };

/** the transcript time shown at host.t: the followed layer's file time, or start plus the time since the in point */
function transcriptTime(p: CaptionProps, host: Parameters<NonNullable<NodeType<CaptionProps>['render']['canvas2d']>>[2]): number {
  const L = p.follow ? host.layer?.(p.follow) : null;
  if (L) return mediaTime(L.props as never, host.t, L.in);
  return p.start + (host.t - (host.layerIn ?? 0));
}

/** the font a caption sets its words in */
const fontOf = (p: CaptionProps, host: Host) => {
  const family = p.font ? host.asset<string>(p.font) : null;
  return `${Math.round(p.weight)} ${p.size}px ${family ? `"${family}", ` : ''}Inter, "Segoe UI", system-ui, sans-serif`;
};

/** what the highlight, the outline and the background add to the width of a line, at the caption's size */
const padOf = (p: CaptionProps) => ({
  pad: (p.highlight === 'box' ? p.size * 0.28 : 0) + (p.stroke && p.strokeWidth > 0 ? p.strokeWidth * 2 : 0) + (p.box ? p.boxPadding[0] * 2 : 0),
  padPerWidth: p.highlight === 'scale' ? 0.12 : 0,
});

const layoutCache = new WeakMap<CaptionGroup, Map<string, CaptionLayout>>();
/** a group laid out with the caption's type, measured on a canvas (estimated where there is none), kept while nothing changes */
function groupLayout(g: CaptionGroup, p: CaptionProps, host: Host, language: string | undefined, ctx?: CanvasRenderingContext2D): CaptionLayout {
  const font = fontOf(p, host), { pad, padPerWidth } = padOf(p);
  const key = `${font}|${p.width}|${pad}|${padPerWidth}|${p.uppercase}|${language}`;
  let byKey = layoutCache.get(g);
  if (!byKey) { byKey = new Map(); layoutCache.set(g, byKey); }
  const hit = byKey.get(key);
  if (hit) return hit;
  let measure: (s: string) => number;
  try {
    const m = ctx ?? measureCtx();
    m.font = font;
    measure = (s) => m.measureText(s).width;
  } catch { measure = (s) => estimateLineWidth(s, p.size, p.weight); }
  // capitals in the transcript's own language (the Turkish dotted i)
  const text = (w: string) => (p.uppercase ? w.toLocaleUpperCase(language || undefined) : w);
  const out = layoutCaption(g.words.map((w) => text(w.w)), measure, { width: p.width, pad, padPerWidth, language });
  byKey.set(key, out);
  return out;
}

/** how far above and below the middle a group's lines reach, scaled with the group */
const halfHeight = (p: CaptionProps, L: CaptionLayout) => L.scale * (p.size * p.lineHeight * (L.lines.length - 1) / 2 + p.size * 0.9 + (p.box ? p.boxPadding[1] : 0) + (p.stroke ? p.strokeWidth : 0));

export const captions: NodeType<CaptionProps> = {
  type: 'captions', title: 'Captions', category: 'Text',
  description: 'the words of a transcript, when they are spoken',
  props: {
    transcript: { type: 'asset', default: null, nullable: true, assetType: 'json', label: 'Transcript', animatable: false },
    start: { type: 'number', default: 0, step: 0.01, unit: 's', label: 'Start in the transcript', animatable: false, description: "the transcript time at the layer's in point" },
    follow: { type: 'layer', default: null, nullable: true, label: 'Follows', animatable: false, description: "a video or sound layer whose file the transcript is in: the words keep its time, through its start, loop and speed curve (start is then unused)" },
    maxWords: { type: 'number', default: 4, min: 1, max: 12, step: 1, label: 'Words at a time', animatable: false, group: 'Rhythm' },
    maxChars: { type: 'number', default: 28, min: 6, max: 80, step: 1, label: 'Letters at a time', animatable: false, group: 'Rhythm' },
    font: { type: 'asset', default: null, nullable: true, assetType: 'font', label: 'Font', group: 'Typography' },
    size: { type: 'number', default: 72, min: 8, unit: 'px', label: 'Font size', group: 'Typography' },
    weight: { type: 'number', default: 800, min: 100, max: 1000, step: 100, label: 'Weight', group: 'Typography' },
    uppercase: { type: 'bool', default: false, label: 'Uppercase', group: 'Typography' },
    width: { type: 'number', default: 900, min: 100, unit: 'px', label: 'Width', group: 'Typography' },
    lineHeight: { type: 'number', default: 1.15, min: 0.8, max: 2, step: 0.05, label: 'Line height', group: 'Typography' },
    color: { type: 'color', default: '#FFFFFF', label: 'Color', group: 'Appearance' },
    activeColor: { type: 'color', default: '#2EC4B6', label: 'Spoken word', group: 'Appearance' },
    highlight: { type: 'enum', default: 'color', options: ['color', 'box', 'scale', 'none'], label: 'Highlight', group: 'Appearance' },
    animation: { type: 'enum', default: 'pop', options: ['pop', 'rise', 'fade', 'none'], label: 'In', group: 'Appearance' },
    box: { type: 'paint', default: null, nullable: true, label: 'Background', group: 'Appearance' },
    boxPadding: { type: 'vec2', default: [28, 14], unit: 'px', label: 'Background padding', group: 'Appearance' },
    boxRadius: { type: 'number', default: 16, min: 0, unit: 'px', label: 'Background radius', group: 'Appearance' },
    stroke: { type: 'color', default: null, nullable: true, label: 'Stroke', group: 'Appearance' },
    strokeWidth: { type: 'number', default: 0, min: 0, unit: 'px', label: 'Stroke width', group: 'Appearance' },
  },
  // as tall as the group with the most lines (plan C5), two lines before the transcript is there
  bounds(p, host) {
    const t = p.transcript ? host.asset<unknown>(p.transcript) : null;
    let half = p.size * p.lineHeight + p.size * 0.2;
    if (isTranscript(t)) {
      const groups = groupsOf(t, Math.round(p.maxWords), Math.round(p.maxChars));
      if (groups.length) half = Math.max(...groups.map((g) => halfHeight(p, groupLayout(g, p, host, t.language))));
    }
    return { x: -p.width / 2, y: -half, w: p.width, h: half * 2 };
  },
  render: {
    canvas2d(ctx, p, host) {
      if (!p.transcript) throw new NothingChosen('file', 'transcript');
      const t = host.asset<unknown>(p.transcript);
      if (!isTranscript(t)) return;
      const T = transcriptTime(p, host);
      const groups = groupsOf(t, Math.round(p.maxWords), Math.round(p.maxChars));
      const g = groups.find((x) => T >= x.s - 0.05 && T < x.e);
      if (!g) return;

      // the group laid out in the width: shrunk as a whole for its widest word, balanced lines (plan C5)
      const layout = groupLayout(g, p, host, t.language, ctx);
      ctx.font = fontOf(p, host);
      ctx.textBaseline = 'alphabetic';
      const lines = layout.lines;
      const lh = p.size * p.lineHeight, total = lh * (lines.length - 1);

      // entrance of the group, short fade at its end
      const k = clamp((T - g.s + 0.05) / 0.22), out = clamp((g.e - T) / 0.08);
      let scale = 1, dy = 0, alpha = Math.min(1, out);
      if (p.animation === 'pop') { scale = 0.82 + 0.18 * back(k); alpha *= clamp(k * 3); }
      else if (p.animation === 'rise') { dy = (1 - easeOut(k)) * p.size * 0.5; alpha *= easeOut(k); }
      else if (p.animation === 'fade') alpha *= easeOut(k);
      if (alpha <= 0) return;

      // the word being said: the last one started
      let active = -1;
      g.words.forEach((w, i) => { if (T >= w.s) active = i; });

      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.translate(0, dy);
      ctx.scale(scale * layout.scale, scale * layout.scale);
      lines.forEach((line, li) => {
        const left = Math.min(...line.map((x) => x.x)), width = Math.max(...line.map((x) => x.x + x.width)) - left;
        const y = li * lh - total / 2 + p.size * 0.35;
        if (p.box) {
          const [px, py] = p.boxPadding;
          ctx.fillStyle = canvasPaint(ctx, p.box) as string;
          roundRect(ctx, left - px, y - p.size * 0.82 - py, width + 2 * px, p.size + 2 * py, p.boxRadius);
          ctx.fill();
        }
        for (const word of line) {
          const x = word.x;
          const on = word.i === active && p.highlight !== 'none';
          ctx.save();
          if (on && p.highlight === 'scale') {
            const grow = 1 + 0.12 * easeOut(clamp((T - g.words[word.i].s) / 0.12));
            ctx.translate(x + word.width / 2, y - p.size * 0.3);
            ctx.scale(grow, grow);
            ctx.translate(-(x + word.width / 2), -(y - p.size * 0.3));
          }
          if (on && p.highlight === 'box') {
            ctx.fillStyle = p.activeColor;
            roundRect(ctx, x - p.size * 0.14, y - p.size * 0.86, word.width + p.size * 0.28, p.size * 1.08, p.size * 0.18);
            ctx.fill();
          }
          if (p.stroke && p.strokeWidth > 0) {
            ctx.lineJoin = 'round';
            ctx.lineWidth = p.strokeWidth * 2;
            ctx.strokeStyle = p.stroke;
            ctx.strokeText(word.w, x, y);
          }
          // the word said: in the accent colour, or dark on its accent box
          ctx.fillStyle = !on ? p.color : p.highlight === 'color' ? p.activeColor : p.highlight === 'box' ? '#0B0F12' : p.color;
          ctx.fillText(word.w, x, y);
          ctx.restore();
        }
      });
      ctx.restore();
    },
  },
};
