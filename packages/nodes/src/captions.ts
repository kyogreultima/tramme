// Captions from a transcript: the words said, a few at a time, at the moment
// they are said, the word being spoken set apart. Groups break at pauses and
// sentence ends. The layer's in point reads the transcript from `start`, like
// a video layer: a transcript in the time of an uncut video lines up with it,
// a transcript remapped after cuts starts at 0. Following a video or sound
// layer, the words keep that layer's file time instead: its start, its loop
// and its speed curve.

import { NothingChosen, TEXT_ANIMATIONS, animatorStates, captionGroups, emojiOf, estimateLineWidth, headOf, isSubjects, isTranscript, keyList, mediaTime, speakersOf, suggestKeywords, textAnimators, wordKey, type CaptionGroup, type Host, type NodeType, type Paint, type Transcript, type Vec2 } from '@tramme/core';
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
  highlight: 'color' | 'box' | 'scale' | 'fill' | 'underline' | 'bold' | 'one-word' | 'none';
  animation: 'pop' | 'rise' | 'fade' | 'none';
  saidColor: string | null;
  keywords: string;
  keywordsAuto: boolean;
  keywordColor: string;
  emojis: Record<string, string> | null;
  speakerColors: string;
  avoidFaces: boolean;
  wordAnimation: string;
  translation: string | null;
  translationSize: number;
  translationColor: string | null;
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

/**
 * How far a caption moves to keep off the faces of the video it follows (plan I8): to the other half of the frame
 * while a head (the people found in that video, as boxes of the frame it covers) is in the caption's band; 0 when
 * none is, or nothing is known of the people.
 */
function faceShift(p: CaptionProps, host: Host, T: number, half: number): number {
  const L = p.follow ? host.layer?.(p.follow) : null, me = host.layer?.(host.layerId);
  const asset = L ? String((L.props as Record<string, unknown>).video ?? (L.props as Record<string, unknown>).image ?? '') : '';
  if (!L || !me || !asset) return 0;
  let s: unknown = null;
  try { s = host.asset<unknown>(`subjects-${asset}`.slice(0, 64)); } catch { return 0; }
  if (!isSubjects(s) || !s.frames.length) return 0;
  const ft = (L.props as Record<string, unknown>).video ? mediaTime(L.props as never, host.t, L.in) : 0;
  const frame = s.frames.reduce((a, b) => (Math.abs(b.t - ft) < Math.abs(a.t - ft) ? b : a));
  const H = host.height, y = me.transform.position[1], from = y - half, to = y + half;
  const hit = frame.boxes.some((b) => { const h = headOf(b); return h.y * H < to && (h.y + h.h) * H > from; });
  if (!hit) return 0;
  // the other half of the frame, a safe margin from its edge
  const target = y > H / 2 ? H * 0.12 + half : H * 0.88 - half;
  return target - y;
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
    highlight: { type: 'enum', default: 'color', options: ['color', 'box', 'scale', 'fill', 'underline', 'bold', 'one-word', 'none'], label: 'Highlight', group: 'Appearance', description: 'the word being said: in colour, on a box, larger, filling as it is said, underlined, bolder, or alone on screen' },
    saidColor: { type: 'color', default: null, nullable: true, label: 'Words said', group: 'Appearance', description: 'the words already said in their own colour; empty, as the others' },
    keywords: { type: 'string', default: '', animatable: false, label: 'Key words', group: 'Words', description: 'words always set apart, separated by commas' },
    keywordsAuto: { type: 'bool', default: false, label: 'Propose key words', group: 'Words', description: 'figures, names and long rare words set apart, about one word in eight' },
    keywordColor: { type: 'color', default: '#FFC857', label: 'Key word color', group: 'Words' },
    emojis: { type: 'json', default: null, nullable: true, animatable: false, label: 'Emojis', group: 'Words', description: 'an emoji over the caption while a word is said: { "feu": "🔥", "idée": "💡" }' },
    speakerColors: { type: 'string', default: '', animatable: false, label: 'Speaker colors', group: 'Words', description: 'one colour per speaker, in the order they first speak, separated by commas (a transcript that names its speakers)' },
    avoidFaces: { type: 'bool', default: false, label: 'Avoid faces', group: 'Rhythm', description: 'the caption moves to the other side of the frame while a face of the followed video is where it sits (the people found in that video)' },
    translation: { type: 'asset', default: null, nullable: true, assetType: 'json', label: 'Translation', group: 'Words', animatable: false, description: 'the same captions in another language, shown under them (a transcript at the times of the groups)' },
    translationSize: { type: 'number', default: 0.6, min: 0.2, max: 1.5, step: 0.05, label: 'Translation size', group: 'Words', description: 'a share of the captions\' size' },
    translationColor: { type: 'color', default: null, nullable: true, label: 'Translation color', group: 'Words', description: 'empty, the captions\' colour' },
    wordAnimation: { type: 'enum', default: 'none', options: ['none', ...TEXT_ANIMATIONS.filter((x) => x.role === 'in').map((x) => x.id)], label: 'Words in', group: 'Appearance', animatable: false, description: 'each group\'s words come in by a text animation, from the moment the group starts' },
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
    // room under the captions for a translation (plan I9)
    const below = p.translation ? p.size * p.translationSize * 1.6 : 0;
    return { x: -p.width / 2, y: -half, w: p.width, h: half * 2 + below };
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
      const layout = groupLayout(g, p, host, t.language ?? host.lang, ctx);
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
      const said = (i: number) => (i < active || (i === active && T >= g.words[i].e));
      const progress = (i: number) => clamp((T - g.words[i].s) / Math.max(0.04, g.words[i].e - g.words[i].s));

      // each word's own colour: its speaker's, a key word's, a word already said
      const keys = new Set([...keyList(p.keywords), ...(p.keywordsAuto ? suggestKeywords(t.words) : [])]);
      const palette = String(p.speakerColors ?? '').split(',').map((x) => x.trim()).filter(Boolean), speakers = palette.length ? speakersOf(t.words) : [];
      const own = (i: number) => {
        const w = g.words[i];
        if (keys.size && keys.has(wordKey(w.w))) return p.keywordColor;
        if (p.saidColor && said(i)) return p.saidColor;
        if (w.speaker && palette.length) { const k = speakers.indexOf(w.speaker); if (k >= 0) return palette[k % palette.length]; }
        return p.color;
      };

      // the words coming in by a text animation, from the group's start (plan I5)
      const anim = p.wordAnimation && p.wordAnimation !== 'none' ? textAnimators(p.wordAnimation, p.size) : [];
      const lineOf = new Map<number, number>(); lines.forEach((line, li) => line.forEach((w) => lineOf.set(w.i, li)));
      const states = anim.length ? animatorStates(anim, { letter: g.words.length, word: g.words.length, line: lines.length }, (i) => ({ word: i, line: lineOf.get(i) ?? 0 }), T, g.s) : null;

      // away from the faces of the followed video (plan I8): moved to the other side while a head is where it sits
      const shift = p.avoidFaces ? faceShift(p, host, T, halfHeight(p, layout)) : 0;

      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.translate(0, dy + shift);
      ctx.scale(scale * layout.scale, scale * layout.scale);
      const top = -total / 2 + p.size * 0.35;
      // the word said, alone: on the middle line, the others hidden
      const shown = p.highlight === 'one-word' ? lines.flat().filter((w) => w.i === active).map((w) => ({ ...w, x: -w.width / 2 })) : null;
      const rows = shown ? [shown] : lines;
      rows.forEach((line, li) => {
        if (!line.length) return;
        const left = Math.min(...line.map((x) => x.x)), width = Math.max(...line.map((x) => x.x + x.width)) - left;
        const y = shown ? p.size * 0.35 : li * lh + top;
        if (p.box) {
          const [px, py] = p.boxPadding;
          ctx.fillStyle = canvasPaint(ctx, p.box) as string;
          roundRect(ctx, left - px, y - p.size * 0.82 - py, width + 2 * px, p.size + 2 * py, p.boxRadius);
          ctx.fill();
        }
        for (const word of line) {
          const x = word.x;
          const on = word.i === active && p.highlight !== 'none';
          const st = states?.[word.i];
          if (st && !(st.opacity > 0.001)) continue;
          ctx.save();
          if (st) {
            ctx.translate(x + word.width / 2 + st.dx, y - p.size * 0.3 + st.dy);
            if (st.rotation) ctx.rotate((st.rotation * Math.PI) / 180);
            if (st.scale !== 1) ctx.scale(st.scale, st.scale);
            ctx.translate(-(x + word.width / 2), -(y - p.size * 0.3));
            ctx.globalAlpha *= clamp(st.opacity);
          }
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
          // bolder: the word set heavier, centred on its place
          let wx = x;
          if (on && p.highlight === 'bold') { ctx.font = fontOf({ ...p, weight: Math.min(1000, p.weight + 300) }, host); wx = x + (word.width - ctx.measureText(word.w).width) / 2; }
          if (p.stroke && p.strokeWidth > 0) {
            ctx.lineJoin = 'round';
            ctx.lineWidth = p.strokeWidth * 2;
            ctx.strokeStyle = p.stroke;
            ctx.strokeText(word.w, wx, y);
          }
          // the word said: in the accent colour, or dark on its accent box; filling as it is said
          const base = own(word.i);
          ctx.fillStyle = !on ? (p.highlight === 'fill' && said(word.i) && !p.saidColor ? p.activeColor : base) : p.highlight === 'color' ? p.activeColor : p.highlight === 'box' ? '#0B0F12' : base;
          ctx.fillText(word.w, wx, y);
          if (on && p.highlight === 'fill') {
            ctx.save();
            ctx.beginPath(); ctx.rect(x - p.size * 0.1, y - p.size * 1.2, (word.width + p.size * 0.1) * progress(word.i) + p.size * 0.05, p.size * 1.6); ctx.clip();
            ctx.fillStyle = p.activeColor; ctx.fillText(word.w, wx, y);
            ctx.restore();
          }
          if (on && p.highlight === 'underline') {
            ctx.fillStyle = p.activeColor;
            ctx.fillRect(x, y + p.size * 0.12, word.width * easeOut(clamp(progress(word.i) * 3)), Math.max(2, p.size * 0.07));
          }
          ctx.restore();
        }
      });
      // the translation under the captions, at the group's time, kept in the width (plan I9)
      const tr = p.translation ? host.asset<unknown>(p.translation) : null;
      const line2 = isTranscript(tr) ? tr.words.find((w) => T >= w.s - 0.05 && T < w.e) : undefined;
      if (line2?.w.trim()) {
        const sz = p.size * p.translationSize;
        ctx.save();
        ctx.font = fontOf({ ...p, size: sz, weight: Math.max(100, p.weight - 200) }, host);
        const w = ctx.measureText(line2.w).width, fit = Math.min(1, p.width / layout.scale / Math.max(1, w));
        const y = (shown ? p.size * 0.35 : (lines.length - 1) * lh + top) + p.size * 0.35 + sz * 1.1;
        ctx.translate(0, y); ctx.scale(fit, fit);
        if (p.stroke && p.strokeWidth > 0) { ctx.lineJoin = 'round'; ctx.lineWidth = p.strokeWidth * 2; ctx.strokeStyle = p.stroke; ctx.strokeText(line2.w, -w / 2, 0); }
        ctx.fillStyle = p.translationColor ?? p.color;
        ctx.fillText(line2.w, -w / 2, 0);
        ctx.restore();
      }
      // the said word's emoji over the caption, popping in
      const emoji = active >= 0 ? emojiOf(p.emojis, g.words[active].w) : null;
      if (emoji) {
        const pop = back(clamp((T - g.words[active].s) / 0.25));
        ctx.save();
        ctx.translate(0, (shown ? 0 : -total / 2) - p.size * 1.1);
        ctx.scale(pop, pop);
        ctx.font = `${Math.round(p.size * 1.1)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
        ctx.textAlign = 'center'; ctx.fillStyle = p.color;
        ctx.fillText(emoji, 0, 0);
        ctx.restore();
      }
      ctx.restore();
    },
  },
};
