// Type. The origin is the baseline of the first line; alignment is optical
// (the tracking added after the last glyph is not counted). Weight is a
// number so variable fonts animate continuously.

import { animatorStates, animatorsIssue, atRest, AT_REST, physicalAlign, textDirection, type Direction, pathBounds, placeOnPath, plainText, textPathOf, type PathValue, cachedMeasure, fitText, fontSettings, mixColor, textUnits, type PieceState, type TextAnimator, fontVariant, isRuns, type FontSettings, layoutTextBox, lineWords, runChunks, runsWidthBetween, textBackgrounds, textDecorations, typeTop, type TextRun, type TextRunStyle, type Handle, type Host, type NodeType, type Paint, type PropSchema, type TextBox, type Vec2, graphemes } from '@tramme/core';
import { canvasPaint, roundRect } from './paint.ts';

export const TYPE: PropSchema = {
  font: { type: 'asset', default: null, nullable: true, assetType: 'font', label: 'Font', group: 'Typography' },
  size: { type: 'number', default: 64, label: 'Font size', min: 1, unit: 'px', group: 'Typography' },
  weight: { type: 'number', default: 400, label: 'Weight', min: 1, max: 1000, step: 1, group: 'Typography' },
  italic: { type: 'bool', default: false, label: 'Italic', group: 'Typography' },
  tracking: { type: 'number', default: 0, label: 'Tracking', step: 0.005, unit: 'em', group: 'Typography' },
  color: { type: 'paint', default: '#FFFFFF', label: 'Color', group: 'Appearance' },
  align: { type: 'enum', default: 'left', options: ['left', 'center', 'right'], label: 'Alignment', group: 'Typography' },
};

export interface TypeProps { font: string | null; size: number; weight: number; italic: boolean; tracking: number; color: Paint; align: 'left' | 'center' | 'right' }

/** set font, tracking and colour on the context */
export function setType(ctx: CanvasRenderingContext2D, p: Omit<TypeProps, 'align'> & FontSettings & { fallback?: string | null }, host: Host) {
  // the layer's axes and features (plan I4): a variant of its family, made once
  const base = p.font ? host.asset<string>(p.font) : 'sans-serif', family = p.font ? fontVariant(base, fontSettings(p)) : base;
  // the letters the font lacks, in the fallback chosen (another script: plan I4), then the browser's own
  const fallback = p.fallback ? `"${host.asset<string>(p.fallback)}", ` : '';
  ctx.font = `${p.italic ? 'italic ' : ''}${Math.round(p.weight)} ${p.size.toFixed(2)}px "${family}", ${fallback}sans-serif`;
  ctx.letterSpacing = `${p.tracking * p.size}px`;
  const fill = canvasPaint(ctx, p.color);
  if (fill) ctx.fillStyle = fill;
}

let measurer: CanvasRenderingContext2D | null = null;
/** thrown where there is no canvas (the command line, the tests): made once, the callers' estimate takes over at no cost */
const NO_CANVAS = new Error('no canvas to measure text with');
/** a 2D context for measuring text outside of a frame */
export function measureCtx(): CanvasRenderingContext2D {
  if (!measurer) {
    const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(8, 8) : typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (!canvas) throw NO_CANVAS;
    measurer = canvas.getContext('2d') as CanvasRenderingContext2D;
  }
  return measurer;
}

/** left edge of a run of width w for the alignment */
export const alignX = (align: TypeProps['align'], w: number) => (align === 'center' ? -w / 2 : align === 'right' ? -w : 0);

/** capitals sit on the baseline this fraction of the size below the middle of their line: type centred in a box */
export const CAP = 0.36;

/** the width of a run of text set on ctx, the tracking after its last glyph not counted */
export const runWidth = (ctx: CanvasRenderingContext2D, s: string, p: { tracking: number; size: number }) => (s ? ctx.measureText(s).width - p.tracking * p.size : 0);

/** a label and what follows it on a filled chip, measured: pad and gap in pixels, lw the label's width */
export interface Chip { label: string; value: string; pad: number; lw: number; gap: number; w: number; h: number }

/** the height of a chip of type of this size: its capitals and the padding above and below them (em) */
export const chipHeight = (size: number, padY: number) => size * (2 * CAP + padY * 2);

/** a chip measured with the type set on ctx: padding and gap in em */
export function chipOf(ctx: CanvasRenderingContext2D, p: { tracking: number; size: number }, label: string, value: string, padding: Vec2, gap: number, maxW = Infinity): Chip {
  const pad = p.size * padding[0], g = label && value ? gap * p.size : 0;
  // wider than it may be (plan C1): what follows the label shortened first, then the label, each ending in an ellipsis (fitText)
  const room = maxW - pad * 2 - g, measure = (s: string) => runWidth(ctx, s, p);
  const cut = (s: string, w: number) => (s && measure(s) > w ? fitText(s, { width: Math.max(w, p.size), lines: 1, max: p.size, min: p.size, measure: (x) => measure(x) }).text : s);
  if (Number.isFinite(room) && measure(label) + measure(value) > room) {
    value = cut(value, Math.max(room - measure(label), room * 0.4));
    label = cut(label, room - measure(value));
  }
  const lw = runWidth(ctx, label, p);
  return { label, value, pad, lw, gap: g, w: pad * 2 + lw + g + runWidth(ctx, value, p), h: chipHeight(p.size, padding[1]) };
}

/**
 * A chip drawn with its top left corner at (x, y): its fill, then the label
 * and what follows it in the colour of the type, the first `letters` of them
 * (the space between them counted), what follows at `soft` opacity.
 */
export function drawChip(ctx: CanvasRenderingContext2D, c: Chip, x: number, y: number, p: { size: number; color: Paint; fill: Paint }, { radius = 0, letters = Infinity, soft = 1 } = {}) {
  const fill = canvasPaint(ctx, p.fill);
  if (fill) { ctx.fillStyle = fill; roundRect(ctx, x, y, c.w, c.h, radius); ctx.fill(); }
  const ink = canvasPaint(ctx, p.color);
  if (ink) ctx.fillStyle = ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const x0 = x + c.pad, base = y + c.h / 2 + p.size * CAP;
  // letters as a reader counts them: an emoji or an accented letter types in whole (plan C11)
  const label = graphemes(c.label), value = graphemes(c.value);
  if (c.label) ctx.fillText(label.slice(0, letters).join(''), x0, base);
  if (c.value && letters > label.length + 1) {
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * soft;
    ctx.fillText(value.slice(0, letters - label.length - 1).join(''), x0 + c.lw + c.gap, base);
    ctx.globalAlpha = alpha;
  }
}

interface TextProps extends TypeProps {
  text: string; lineHeight: number; baseline: CanvasTextBaseline; reveal: number;
  width: number | null; height: number | null; wrap: 'words' | 'letters' | 'balance' | 'pretty'; verticalAlign: 'top' | 'middle' | 'bottom';
  justify: boolean; fit: 'none' | 'shrink' | 'grow'; minSize: number; maxLines: number; padding: number;
  box: Paint | null; boxRadius: number; boxMode: 'block' | 'line' | 'word';
  list: 'none' | 'bullet' | 'numbered'; bullet: string; listIndent: number; columns: number; columnGap: number; tabSize: number; dropCap: number;
  wdth: number | null; slnt: number | null; opsz: number | null; axes: Record<string, number> | null; features: string; fallback: string | null; animators: TextAnimator[] | null;
  stroke: Paint | null; strokeWidth: number; strokePosition: 'behind' | 'front'; strokeJoin: CanvasLineJoin; stroke2: Paint | null; stroke2Width: number;
  underline: boolean; underlineWidth: number; underlineOffset: number; underlineColor: Paint | null; strike: boolean; highlight: Paint | null;
  direction: Direction;
  onPath: 'none' | 'circle' | 'arc' | 'path'; pathRadius: number; pathArc: number; pathLayer: string | null; pathOffset: number; pathSide: 'outside' | 'inside'; pathOrient: 'along' | 'upright'; pathFit: boolean;
}

/** a variable font's axes and the font's OpenType features (plan I4): none of them asked, the font as it comes */
export const TEXT_FONT: PropSchema = {
  wdth: { type: 'number', default: null, nullable: true, min: 1, step: 1, label: 'Width axis', group: 'Font', description: 'a variable font\'s width (its wdth axis: 100 is normal, less is narrower)' },
  slnt: { type: 'number', default: null, nullable: true, min: -90, max: 90, step: 0.5, unit: 'deg', label: 'Slant axis', group: 'Font', description: 'a variable font\'s slant (its slnt axis)' },
  opsz: { type: 'number', default: null, nullable: true, min: 1, step: 0.5, label: 'Optical size', group: 'Font', description: 'a variable font\'s optical size (its opsz axis); empty, the font follows the type size' },
  axes: { type: 'json', default: null, nullable: true, animatable: false, label: 'Other axes', group: 'Font', description: 'a variable font\'s own axes by their tags, as { "GRAD": 50 }' },
  fallback: { type: 'asset', default: null, nullable: true, assetType: 'font', label: 'Fallback font', group: 'Font', description: 'for the letters the font does not have (another script)' },
  animators: { type: 'json', default: null, nullable: true, animatable: false, label: 'Animators', group: 'Animation', description: 'letters, words or lines moved by a range that slides over them: [{ unit, start, end, offset or time, shape, order, values: { position, scale, rotation, opacity, blur, color, tracking, skew } }]' },
  features: { type: 'string', default: '', animatable: false, label: 'OpenType features', group: 'Font', description: 'their tags, separated by spaces: tnum (figures of one width), onum (old-style figures), smcp (small capitals), frac (fractions), ss01 (a stylistic set); -liga turns ligatures off' },
};

/** outlines and lines on the letters (plan I2): all of them leave a text without them as it always was */
export const TEXT_LINES: PropSchema = {
  stroke: { type: 'paint', default: null, nullable: true, label: 'Stroke', group: 'Outline' },
  strokeWidth: { type: 'number', default: 4, min: 0, unit: 'px', label: 'Stroke width', group: 'Outline' },
  strokePosition: { type: 'enum', default: 'behind', options: ['behind', 'front'], label: 'Stroke position', group: 'Outline', description: 'behind the letters (they keep their shape) or over them' },
  strokeJoin: { type: 'enum', default: 'round', options: ['round', 'miter', 'bevel'], label: 'Corners', group: 'Outline' },
  stroke2: { type: 'paint', default: null, nullable: true, label: 'Second stroke', group: 'Outline', description: 'a second outline around the first' },
  stroke2Width: { type: 'number', default: 6, min: 0, unit: 'px', label: 'Second stroke width', group: 'Outline' },
  underline: { type: 'bool', default: false, label: 'Underline', group: 'Lines' },
  underlineWidth: { type: 'number', default: 0.06, min: 0, step: 0.01, unit: 'em', label: 'Underline thickness', group: 'Lines' },
  underlineOffset: { type: 'number', default: 0.12, step: 0.01, unit: 'em', label: 'Underline gap', group: 'Lines', description: 'how far below the baseline' },
  underlineColor: { type: 'paint', default: null, nullable: true, label: 'Underline color', group: 'Lines', description: 'empty, the text\'s colour' },
  strike: { type: 'bool', default: false, label: 'Strikethrough', group: 'Lines' },
  highlight: { type: 'paint', default: null, nullable: true, label: 'Highlight', group: 'Lines', description: 'a marker band behind the lower half of each line' },
};

/** a text along a circle, an arc or a drawn path (plan I6): all of them leave a text off a path as it always was */
export const TEXT_PATH: PropSchema = {
  onPath: { type: 'enum', default: 'none', options: ['none', 'circle', 'arc', 'path'], label: 'On a path', group: 'Path', animatable: false, description: 'the text set in one line along a circle or an arc around the layer\'s position, or along a path layer' },
  pathRadius: { type: 'number', default: 240, min: 1, unit: 'px', label: 'Radius', group: 'Path', description: 'circle and arc: how far from the centre the letters sit' },
  pathArc: { type: 'number', default: 180, min: 1, max: 360, unit: 'deg', label: 'Arc', group: 'Path', description: 'arc: how wide it opens, centred on its top' },
  pathLayer: { type: 'layer', default: null, nullable: true, animatable: false, label: 'Path layer', group: 'Path', description: 'path: the path layer the text runs along (its position counts, not its turn or scale)' },
  pathOffset: { type: 'number', default: 0.5, step: 0.01, label: 'Along the path', group: 'Path', description: 'where the text sits along the path, as a share of its length (its start, middle or end by the alignment): animate it to run the text along; round a circle it keeps going' },
  pathSide: { type: 'enum', default: 'outside', options: ['outside', 'inside'], label: 'Side', group: 'Path', animatable: false, description: 'outside: the letters stand on the path; inside: they hang under it (a circle or an arc read upright at its bottom)' },
  pathOrient: { type: 'enum', default: 'along', options: ['along', 'upright'], label: 'Letters', group: 'Path', animatable: false, description: 'turned with the path, or each kept upright' },
  pathFit: { type: 'bool', default: false, label: 'Spread over the path', group: 'Path', description: 'the letters spaced out to fill the whole path (a circle all round)' },
};

/** the text on its path, one line: each piece (a letter, or a word where letters join) and where it goes */
export function textOnPath(ctx: CanvasRenderingContext2D, p: TextProps, pv: PathValue): { text: string; x: number; y: number; angle: number; w: number }[] {
  const line = plainText(p.text).replace(/\s*\n\s*/g, ' ');
  const pieces: { text: string; at: number; w: number }[] = [];
  let before = '';
  for (const text of textUnits(line).units) { pieces.push({ text, at: before ? ctx.measureText(before).width : 0, w: runWidth(ctx, text, p) }); before += text; }
  const width = runWidth(ctx, line, p);
  const placed = placeOnPath(pieces, width, pv, { offset: p.pathOffset, align: p.align, orient: p.pathOrient, fit: p.pathFit });
  return pieces.map((x, i) => ({ text: x.text, w: x.w, ...placed[i] }));
}

/** a text on a path drawn: its outlines and its letters, each piece where the path puts it, its animators applied */
function drawOnPath(ctx: CanvasRenderingContext2D, p: TextProps, host: Host, pv: PathValue) {
  const placed = textOnPath(ctx, p, pv);
  const letters = placed.filter((x) => /\S/u.test(x.text));
  let word = -1, lastSpace = true;
  const words = placed.map((x) => { const space = !/\S/u.test(x.text); if (!space && lastSpace) word++; lastSpace = space; return Math.max(0, word); });
  const wordOf = new Map(placed.map((x, i) => [x, words[i]]));
  const states = Array.isArray(p.animators) && p.animators.length && !animatorsIssue(p.animators)
    ? animatorStates(p.animators as TextAnimator[], { letter: letters.length, word: word + 1, line: 1 }, (i) => ({ word: wordOf.get(letters[i]) ?? 0, line: 0 }), host.t, host.layerIn ?? 0, host.layerOut ?? Infinity) : null;
  const stateOf = new Map(letters.map((x, i) => [x, states?.[i] ?? AT_REST]));
  const behind = p.strokePosition !== 'front', w1 = Math.max(0, p.strokeWidth);
  const pass = (kind: 'stroke' | 'fill', paint: Paint | null | undefined, width: number) => {
    const f = paint && canvasPaint(ctx, paint);
    if (!f || (kind === 'stroke' && !(width > 0))) return;
    ctx.save();
    if (kind === 'stroke') { ctx.strokeStyle = f; ctx.lineWidth = width; ctx.lineJoin = p.strokeJoin; ctx.miterLimit = 3; } else ctx.fillStyle = f;
    for (const x of letters) {
      const st = stateOf.get(x)!;
      if (!(st.opacity > 0.001)) continue;
      ctx.save();
      ctx.translate(x.x, x.y);
      ctx.rotate(x.angle);
      ctx.translate(st.dx, st.dy);
      if (st.rotation) ctx.rotate((st.rotation * Math.PI) / 180);
      if (st.skew) ctx.transform(1, 0, Math.tan((-st.skew * Math.PI) / 180), 1, 0, 0);
      if (st.scale !== 1) ctx.scale(st.scale, st.scale);
      ctx.globalAlpha *= Math.max(0, Math.min(1, st.opacity));
      if (st.blur > 0.05) ctx.filter = `blur(${st.blur.toFixed(2)}px)`;
      if (kind === 'fill' && st.color && st.colorAmount > 0 && typeof paint === 'string') { try { ctx.fillStyle = mixColor(paint, st.color, st.colorAmount); } catch { /* a colour this cannot mix */ } }
      if (kind === 'stroke') ctx.strokeText(x.text, -x.w / 2, 0); else ctx.fillText(x.text, -x.w / 2, 0);
      ctx.restore();
    }
    ctx.restore();
  };
  if (p.stroke2) pass('stroke', p.stroke2, (w1 * (p.stroke ? 1 : 0) + Math.max(0, p.stroke2Width)) * (behind ? 2 : 1) + (behind ? 0 : w1));
  if (p.stroke && behind) pass('stroke', p.stroke, w1 * 2);
  pass('fill', p.color, 1);
  if (p.stroke && !behind) pass('stroke', p.stroke, w1);
}

/** the settings of a text set in a column (plan I1): all of them leave a text without a width as it always was */
export const TEXT_BOX: PropSchema = {
  width: { type: 'number', default: null, nullable: true, min: 1, unit: 'px', label: 'Width', group: 'Box', description: 'the column the lines break to; empty, a line ends only where a line break is typed' },
  height: { type: 'number', default: null, nullable: true, min: 1, unit: 'px', label: 'Height', group: 'Box', description: 'the box the lines sit in (with a width); empty, as tall as its lines' },
  wrap: { type: 'enum', default: 'words', options: ['words', 'letters', 'balance', 'pretty'], label: 'Line breaks', group: 'Box', description: 'between words, between any two letters, in lines about as long as each other, or with no word alone on the last line' },
  verticalAlign: { type: 'enum', default: 'top', options: ['top', 'middle', 'bottom'], label: 'Vertical alignment', group: 'Box' },
  justify: { type: 'bool', default: false, label: 'Justify', group: 'Box', description: 'each line but a paragraph\'s last spread to the width' },
  fit: { type: 'enum', default: 'none', options: ['none', 'shrink', 'grow'], label: 'Fit', group: 'Box', description: 'shrink: smaller, down to the smallest size, until the text fits; grow: as large as fits the box' },
  minSize: { type: 'number', default: 16, min: 1, unit: 'px', label: 'Smallest size', group: 'Box' },
  maxLines: { type: 'number', default: 0, min: 0, step: 1, label: 'Most lines', group: 'Box', description: 'past them, the last line ends in an ellipsis; 0, no limit' },
  padding: { type: 'number', default: 0, min: 0, unit: 'px', label: 'Padding', group: 'Box' },
  box: { type: 'paint', default: null, nullable: true, label: 'Background', group: 'Box' },
  boxRadius: { type: 'number', default: 0, min: 0, unit: 'px', label: 'Background radius', group: 'Box' },
  boxMode: { type: 'enum', default: 'block', options: ['block', 'line', 'word'], label: 'Background shape', group: 'Box', description: 'one box around the text, one per line, or one per word' },
  // a list (plan I14): each paragraph an item, its mark in the margin
  list: { type: 'enum', default: 'none', options: ['none', 'bullet', 'numbered'], label: 'List', group: 'List', description: 'each paragraph an item: with a bullet, or numbered, indented, its mark in the margin' },
  bullet: { type: 'string', default: '•', label: 'Bullet', group: 'List', animatable: false },
  listIndent: { type: 'number', default: 1.4, min: 0, step: 0.1, unit: 'em', label: 'Indent', group: 'List' },
  // columns and tab stops (plan I14)
  columns: { type: 'number', default: 1, min: 1, max: 3, step: 1, label: 'Columns', group: 'Box', animatable: false, description: 'with a width: 2 or 3 columns side by side, balanced; with a height, each filled to it in turn' },
  columnGap: { type: 'number', default: 1.5, min: 0, step: 0.1, unit: 'em', label: 'Column gap', group: 'Box' },
  dropCap: { type: 'number', default: 0, min: 0, max: 4, step: 1, label: 'Drop cap', group: 'Box', animatable: false, description: 'the first letter as tall as 2 to 4 lines, the lines beside it indented; 0, none' },
  tabSize: { type: 'number', default: 4, min: 0.5, step: 0.5, unit: 'em', label: 'Tab stops', group: 'Box', description: 'a tab in the text moves to the next stop, one every so many em from the line\'s start' },
};

/** a drop cap drawn at its size (plan I14), once the first line shows, at its first letter's state when animated */
function drawDropCap(ctx: CanvasRenderingContext2D, p: TextProps, host: Host, l: TextBox, shown: number[], st?: PieceState) {
  const c = l.dropCap;
  if (!c || !(shown[0] > 0)) return;
  ctx.save();
  setType(ctx, { ...p, size: c.size }, host);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (st) { ctx.globalAlpha *= Math.max(0, Math.min(1, st.opacity)); ctx.translate(st.dx, st.dy); }
  ctx.fillText(c.text, c.x, c.y);
  ctx.restore();
}

/** a list's marks drawn in the margin (plan I14), each with its item's first line once that line shows */
function drawMarkers(ctx: CanvasRenderingContext2D, l: TextBox, shown: number[], state?: (line: number) => PieceState | undefined) {
  if (!l.markers?.length) return;
  const align = ctx.textAlign;
  ctx.textAlign = 'right';
  for (const m of l.markers) {
    if (!(shown[m.line] > 0)) continue;
    const st = state?.(m.line);
    if (!st) { ctx.fillText(m.text, m.x, m.y); continue; }
    ctx.save();
    ctx.globalAlpha *= Math.max(0, Math.min(1, st.opacity));
    ctx.translate(m.x + st.dx, m.y + st.dy);
    if (st.scale !== 1) ctx.scale(st.scale, st.scale);
    ctx.fillText(m.text, 0, 0);
    ctx.restore();
  }
  ctx.textAlign = align;
}

/** a text's lines set as its settings say, measured with the type set on ctx (plan I1) */
export function textLayout(ctx: CanvasRenderingContext2D, p: TextProps, host?: Host): TextBox {
  const base = cachedMeasure(`${ctx.font}|${p.tracking}`, (s: string) => runWidth(ctx, s, p));
  // runs in several styles (plan I3): each piece of a line measured in its own type
  const runs = isRuns(p.text) ? p.text : null;
  // the project's language: its word breaks (plan I10)
  return layoutTextBox(host?.lang ? { ...p, lang: host.lang } : p, (s, size) => base(s) * (size / p.size), runs ? (from, to, hyphen, size) => runsWidth(ctx, runs, p, host, size, from, to, hyphen) : undefined);
}

/** a text with its alignment on the page (start and end made left or right by the way it runs) and that way (plan I11) */
export function directed<T extends { align: string; text?: unknown; direction?: Direction }>(p: T, host?: Pick<Host, 'lang'>): T & { align: 'left' | 'center' | 'right'; dir: 'ltr' | 'rtl' } {
  const dir = textDirection(p.direction, plainText(p.text as never), host?.lang);
  return { ...p, align: physicalAlign(p.align, dir), dir };
}

/** a text's lines where the preview draws them (their text, the start of each and its baseline) and the size they are set at (plan I7) */
export function laidText(p0: TextProps, host?: Host): { size: number; lines: { text: string; x: number; y: number; at: number[] }[] } {
  const p = directed(p0, host), ctx = measureCtx();
  // with no host, the type measured in the browser's own sans serif
  setType(ctx, p, host ?? ({ asset: () => 'sans-serif' } as unknown as Host));
  const l = textLayout(ctx, { ...p, text: p.text || ' ' }, host);
  // where each character starts, as the whole line puts it (its kerning and tracking included)
  const starts = (text: string) => { const cps = [...text]; return cps.map((_, k) => (k ? ctx.measureText(cps.slice(0, k).join('')).width : 0)); };
  return { size: l.size, lines: l.lines.map((line) => ({ text: line.text, x: line.x, y: line.y, at: starts(line.text) })) };
}

/** the type of a run: the layer's, changed by the run's style (its size relative, at the size the lines are set at) */
const runType = (p: TextProps, st: TextRunStyle, size: number) => ({
  wdth: p.wdth, slnt: p.slnt, opsz: p.opsz, axes: p.axes, features: p.features, fallback: p.fallback,
  font: st.font !== undefined ? st.font : p.font, size: size * (st.size ?? 1), weight: st.weight ?? p.weight, italic: st.italic ?? p.italic,
  tracking: st.tracking ?? p.tracking, color: st.color ?? p.color,
});

const SOFT = /\u00AD/g;
const plainHost = { asset: () => 'sans-serif' } as unknown as Host;

/** how far a run's piece moves the pen, in its own type (its tracking after each letter counted) */
function runAdvance(ctx: CanvasRenderingContext2D, p: TextProps, st: TextRunStyle, size: number, host: Host | undefined, text: string): number {
  // measured on the drawing's own context, its type put back after
  const font = ctx.font, spacing = ctx.letterSpacing, fill = ctx.fillStyle;
  setType(ctx, runType(p, st, size), host ?? plainHost);
  const w = cachedMeasure(`${ctx.font}|${ctx.letterSpacing}`, (x: string) => ctx.measureText(x).width)(text.replace(SOFT, ''));
  ctx.font = font; ctx.letterSpacing = spacing; ctx.fillStyle = fill;
  return w;
}

/** the width of the text between two places, each piece in its run's type, the tracking after the last letter not counted */
const runsWidth = (ctx: CanvasRenderingContext2D, runs: TextRun[], p: TextProps, host: Host | undefined, size: number, from: number, to: number, hyphen: boolean) =>
  runsWidthBetween(runs, from, to, hyphen, (st, t) => runAdvance(ctx, p, st, size, host, t), (st) => { const t = runType(p, st, size); return t.tracking * t.size; });

/** a piece of a laid text that an animator moves: where it sits, in which run's style, which word and line it is in */
interface Piece { text: string; chunk: number; at: number; w: number; word: number; line: number; space: boolean; shown: boolean }

/**
 * A text with animators drawn piece by piece (plan I5): its pieces (letters as a reader counts them, words where
 * letters join) placed where the whole line puts them (the line measured whole, so the font's spacing holds), each
 * moved, scaled, turned, faded, blurred, tinted, spaced or slanted by what its animators do now. Pieces at rest
 * next to each other are drawn as one stroke, so a text at rest is the text as it always was.
 */
function drawAnimated(ctx: CanvasRenderingContext2D, p: TextProps, host: Host, l: TextBox, shown: number[]) {
  const runs = isRuns(p.text) ? p.text : null, lineOf = (y: number) => Math.max(0, l.lines.findIndex((line) => Math.abs(line.y - y) < 1e-6));
  type Chunk = { text: string; x: number; y: number; line: number; st: TextRunStyle };
  const chunks: Chunk[] = runs
    ? runChunks(l, runs, p.justify, (st, t) => runAdvance(ctx, p, st, l.size, host, t)).map((c) => ({ text: c.text, x: c.x, y: c.y - (c.style.shift ?? 0) * l.size, line: lineOf(c.y), st: c.style }))
    : l.lines.flatMap((line, i) => (p.justify && l.column != null && !line.end ? wordsOn(ctx, p, l, line).map((w) => ({ text: w.text, x: w.x, y: line.y, line: i, st: {} })) : [{ text: line.text, x: line.x, y: line.y, line: i, st: {} }]));
  // the pieces, measured in their chunk's type: where each starts is how far the chunk's text before it moves the pen
  const pieces: Piece[] = [], used = new Array<number>(l.lines.length).fill(0);
  let word = -1, lastSpace = true, lastLine = -1;
  chunks.forEach((c, k) => {
    setType(ctx, runType(p, c.st, l.size), host);
    let before = '';
    for (const text of textUnits(c.text).units) {
      const space = !/\S/u.test(text), g = graphemes(text).length;
      if (!space && (lastSpace || c.line !== lastLine)) word++;
      lastSpace = space; lastLine = c.line;
      const visible = used[c.line] + g <= (shown[c.line] ?? Infinity);
      used[c.line] += g;
      pieces.push({ text, chunk: k, at: before ? ctx.measureText(before).width : 0, w: runWidth(ctx, text, { tracking: runType(p, c.st, l.size).tracking, size: l.size * (c.st.size ?? 1) }), word: Math.max(0, word), line: c.line, space, shown: visible });
      before += text;
    }
  });
  const letters = pieces.filter((x) => !x.space);
  // a list's items (its paragraphs, plan I14), counted in order: what an animator by item moves together
  const itemOf = new Map<number, number>();
  for (const line of l.lines) { const k = line.paragraph ?? -1; if (!itemOf.has(k)) itemOf.set(k, itemOf.size); }
  const item = (line: number) => itemOf.get(l.lines[line]?.paragraph ?? -1) ?? 0;
  const states = animatorStates(p.animators as TextAnimator[], { letter: letters.length, word: word + 1, line: l.lines.length, item: itemOf.size }, (i) => ({ ...letters[i], item: item(letters[i].line) }), host.t, host.layerIn ?? 0, host.layerOut ?? Infinity);
  const stateOf = new Map<Piece, PieceState>(letters.map((x, i) => [x, states[i]]));
  // extra space an animator puts after a piece pushes what follows on its line
  const shift = new Map<Piece, number>(), pushed = new Array<number>(l.lines.length).fill(0);
  for (const x of pieces) { shift.set(x, pushed[x.line]); const st = stateOf.get(x); if (st) pushed[x.line] += st.tracking * l.size * ((chunks[x.chunk].st.size ?? 1)); }

  const behind = p.strokePosition !== 'front', w1 = Math.max(0, p.strokeWidth);
  const strokeOf = (st: TextRunStyle) => (st.stroke !== undefined ? st.stroke : p.stroke), widthOf = (st: TextRunStyle) => Math.max(0, st.strokeWidth ?? w1);
  /** one pass over the pieces: an outline or the letters themselves */
  const pass = (kind: 'stroke' | 'fill', paint: (st: TextRunStyle) => Paint | null | undefined, width: (st: TextRunStyle) => number) => {
    chunks.forEach((c, k) => {
      const t = runType(p, c.st, l.size), pt = paint(c.st), lw = width(c.st);
      if (!pt || (kind === 'stroke' && !(lw > 0))) return;
      setType(ctx, t, host);
      const f = canvasPaint(ctx, pt);
      if (!f) return;
      ctx.save();
      if (kind === 'stroke') { ctx.strokeStyle = f; ctx.lineWidth = lw; ctx.lineJoin = p.strokeJoin; ctx.miterLimit = 3; } else ctx.fillStyle = f;
      const draw = (text: string, x: number, y: number) => (kind === 'stroke' ? ctx.strokeText(text, x, y) : ctx.fillText(text, x, y));
      const mine = pieces.filter((x) => x.chunk === k);
      for (let i = 0; i < mine.length;) {
        const x = mine[i], st = stateOf.get(x), dx = shift.get(x) ?? 0;
        if (!x.shown) { i++; continue; }
        if (!st || atRest(st)) {
          // at rest: the run of pieces at rest with the same push, drawn as one
          let j = i, text = '';
          while (j < mine.length && mine[j].shown && (shift.get(mine[j]) ?? 0) === dx && (!stateOf.get(mine[j]) || atRest(stateOf.get(mine[j])!))) text += mine[j++].text;
          draw(text, c.x + x.at + dx, c.y);
          i = j;
          continue;
        }
        if (st.opacity > 0.001) {
          ctx.save();
          const cx = c.x + x.at + dx + x.w / 2 + st.dx;
          ctx.translate(cx, c.y + st.dy);
          if (st.rotation) ctx.rotate((st.rotation * Math.PI) / 180);
          if (st.skew) ctx.transform(1, 0, Math.tan((-st.skew * Math.PI) / 180), 1, 0, 0);
          if (st.scale !== 1) ctx.scale(st.scale, st.scale);
          ctx.globalAlpha *= Math.max(0, Math.min(1, st.opacity));
          if (st.blur > 0.05) ctx.filter = `blur(${st.blur.toFixed(2)}px)`;
          if (kind === 'fill' && st.color && st.colorAmount > 0 && typeof pt === 'string') { try { ctx.fillStyle = mixColor(pt, st.color, st.colorAmount); } catch { /* a colour this cannot mix */ } }
          draw(x.text, -x.w / 2, 0);
          ctx.restore();
        }
        i++;
      }
      ctx.restore();
    });
  };
  if (p.stroke2) pass('stroke', () => p.stroke2, (st) => (widthOf(st) * (strokeOf(st) ? 1 : 0) + Math.max(0, p.stroke2Width)) * (behind ? 2 : 1) + (behind ? 0 : widthOf(st)));
  if (behind) pass('stroke', strokeOf, (st) => widthOf(st) * 2);
  pass('fill', (st) => st.color ?? p.color, () => 1);
  if (!behind) pass('stroke', strokeOf, widthOf);
  // a list's marks, each with the state of its item's first letter
  setType(ctx, runType(p, {}, l.size), host);
  drawMarkers(ctx, l, shown, (line) => { const x = letters.find((y) => y.line === line); return x ? stateOf.get(x) : undefined; });
  drawDropCap(ctx, p, host, l, shown, letters[0] ? stateOf.get(letters[0]) : undefined);
}

/**
 * A text in runs drawn line by line (plan I3): each piece in its run's type, colour, outline and background, raised by
 * its shift; the layer's outline and lines go round them all; a justified line spreads at its spaces; a typewriter
 * shows whole letters in reading order.
 */
function drawRuns(ctx: CanvasRenderingContext2D, p: TextProps, host: Host, l: TextBox, runs: TextRun[], reveal: number[]) {
  const behind = p.strokePosition !== 'front', w1 = Math.max(0, p.strokeWidth);
  type Chunk = { text: string; x: number; y: number; st: TextRunStyle };
  const chunks: Chunk[] = runChunks(l, runs, p.justify, (st, t) => runAdvance(ctx, p, st, l.size, host, t), reveal).map((c) => ({ text: c.text, x: c.x, y: c.y - (c.style.shift ?? 0) * l.size, st: c.style }));
  const each = (draw: (c: Chunk) => void) => { for (const c of chunks) { setType(ctx, runType(p, c.st, l.size), host); draw(c); } };
  // the runs' own backgrounds, behind everything
  each((c) => { if (!c.st.box) return; const f = canvasPaint(ctx, c.st.box); if (!f) return; const keep = ctx.fillStyle, sz = l.size * (c.st.size ?? 1); ctx.fillStyle = f; ctx.fillRect(c.x - sz * 0.08, c.y + l.top + (l.size - sz) * 0.8, runWidth(ctx, c.text, { tracking: runType(p, c.st, l.size).tracking, size: sz }) + sz * 0.16, sz); ctx.fillStyle = keep; });
  const outline = (paint: (st: TextRunStyle) => Paint | null | undefined, width: (st: TextRunStyle) => number) => each((c) => {
    const pt = paint(c.st), w = width(c.st), f = pt && w > 0 && canvasPaint(ctx, pt);
    if (!f) return;
    ctx.save(); ctx.strokeStyle = f; ctx.lineWidth = w; ctx.lineJoin = p.strokeJoin; ctx.miterLimit = 3; ctx.strokeText(c.text, c.x, c.y); ctx.restore();
  });
  const strokeOf = (st: TextRunStyle) => (st.stroke !== undefined ? st.stroke : p.stroke), widthOf = (st: TextRunStyle) => Math.max(0, st.strokeWidth ?? w1);
  if (p.stroke2) outline(() => p.stroke2, (st) => (widthOf(st) * (strokeOf(st) ? 1 : 0) + Math.max(0, p.stroke2Width)) * (behind ? 2 : 1) + (behind ? 0 : widthOf(st)));
  if (behind) outline(strokeOf, (st) => widthOf(st) * 2);
  each((c) => ctx.fillText(c.text, c.x, c.y));
  if (!behind) outline(strokeOf, widthOf);
}

/** where each word of a laid line is drawn, measured with the type set on ctx */
const wordsOn = (ctx: CanvasRenderingContext2D, p: TextProps, l: TextBox, line: TextBox['lines'][number]) =>
  lineWords(l, line, p.justify, (s) => ctx.measureText(s).width, (s) => runWidth(ctx, s, p));

/** the backgrounds behind a text: one box, a box per line or a box per word, the padding around each */
function drawBoxes(ctx: CanvasRenderingContext2D, p: TextProps, l: TextBox) {
  const fill = canvasPaint(ctx, p.box!);
  if (!fill) return;
  const keep = ctx.fillStyle, r = Math.max(0, p.boxRadius);
  ctx.fillStyle = fill;
  for (const b of textBackgrounds(l, p.boxMode, p.padding, p.justify, (line) => wordsOn(ctx, p, l, line))) { roundRect(ctx, b.x, b.y, b.w, b.h, r); ctx.fill(); }
  ctx.fillStyle = keep;
}

export const text: NodeType<TextProps> = {
  type: 'text', title: 'Text', category: 'Text',
  flat: true,
  props: {
    text: { type: 'text', default: 'Text', label: 'Text', rich: true },
    ...TYPE,
    // start and end follow the way the text runs (plan I11)
    align: { ...TYPE.align, options: ['left', 'center', 'right', 'start', 'end'] },
    direction: { type: 'enum', default: 'auto', options: ['auto', 'ltr', 'rtl'], label: 'Direction', group: 'Typography', animatable: false, description: 'the way the text runs: by its letters (auto), from left to right, or from right to left; start and end alignments follow it' },
    lineHeight: { type: 'number', default: 1.2, label: 'Line height', step: 0.05, unit: 'em', group: 'Typography' },
    baseline: { type: 'enum', default: 'alphabetic', options: ['alphabetic', 'top', 'middle', 'bottom'], label: "Baseline", group: 'Typography' },
    reveal: { type: 'number', default: 1, min: 0, max: 1, step: 0.01, label: 'Letters shown', group: 'Appearance', description: 'the share of its letters drawn, in reading order, each in its place (a typewriter): 1 shows them all' },
    ...TEXT_BOX,
    ...TEXT_LINES,
    ...TEXT_FONT,
    ...TEXT_PATH,
  },
  bounds(p0, host) {
    const p = directed(p0, host), ctx = measureCtx();
    setType(ctx, p, host);
    // on a path: the path's box, a type size all round (the letters stand on it, or hang under it)
    const pv = textPathOf(p, host), box = pv && pathBounds(pv);
    if (box) return { x: box.x - p.size, y: box.y - p.size, w: box.w + p.size * 2, h: box.h + p.size * 2 };
    return textLayout(ctx, { ...p, text: p.text || ' ' }).box;
  },
  // a column's sides set its width, a box's bottom its height (plan I1); its corners set the size (the viewport's own)
  handles(p0) {
    const p = directed(p0);
    // a circle's or an arc's radius, by its top (plan I6)
    if (p.onPath === 'circle' || p.onPath === 'arc') return [{ prop: 'pathRadius', kind: 'distance', axis: 'y', at: [0, -Math.max(1, p.pathRadius)], from: [0, 0], min: 1 }];
    if (!(typeof p.width === 'number' && p.width > 0)) return [];
    const w = p.width, pad = Math.max(0, p.padding ?? 0), top = typeTop(p.baseline, p.size), mid = top + p.size / 2;
    const left = alignX(p.align, w), right = left + w;
    const out: Handle[] = p.align === 'right'
      ? [{ prop: 'width', kind: 'distance', axis: 'x', at: [left - pad, mid], from: [-pad, mid], min: 1 }]
      : p.align === 'center'
        ? [{ prop: 'width', kind: 'distance', axis: 'x', at: [right + pad, mid], from: [pad, mid], factor: 2, min: 1 }, { prop: 'width', kind: 'distance', axis: 'x', at: [left - pad, mid], from: [-pad, mid], factor: 2, min: 1 }]
        : [{ prop: 'width', kind: 'distance', axis: 'x', at: [right + pad, mid], from: [pad, mid], min: 1 }];
    if (typeof p.height === 'number' && p.height > 0) out.push({ prop: 'height', kind: 'distance', axis: 'y', at: [left + w / 2, top + p.height + pad], from: [0, top + pad], min: 1 });
    return out;
  },
  render: {
    canvas2d(ctx, p0, host) {
      if (!p0.text) return;
      // its alignment on the page, and the way it runs (plan I11)
      const p = directed(p0, host);
      ctx.direction = p.dir;
      setType(ctx, p, host);
      // on a path (plan I6): one line along it
      const pv = textPathOf(p, host);
      if (pv) { ctx.textBaseline = p.baseline; ctx.textAlign = 'left'; drawOnPath(ctx, p, host, pv); return; }
      const l = textLayout(ctx, p, host);
      // shrunk or filled: the type set again at the size that fits
      if (l.size !== p.size) setType(ctx, { ...p, size: l.size }, host);
      const q = { ...p, size: l.size };
      if (p.box) drawBoxes(ctx, q, l);
      ctx.textBaseline = p.baseline;
      ctx.textAlign = 'left';
      const spread = p.justify && l.column != null;
      // a typewriter: whole letters (as a reader counts them) in reading order, each where the whole line puts it
      const all = l.lines.map((line) => graphemes(line.text)), total = all.reduce((n, g) => n + g.length, 0);
      const shownOf = (): number[] => { let left = p.reveal < 1 ? Math.floor(Math.max(0, p.reveal) * total + 1e-6) : Infinity; return all.map((g) => { const n = Math.max(0, Math.min(g.length, left)); left -= g.length; return n; }); };
      const shown = shownOf();
      /** each run of letters shown, where it goes: a line, or each word of a justified line */
      const runs = (draw: (s: string, x: number, y: number) => void) => l.lines.forEach((line, i) => {
        const n0 = shown[i];
        if (n0 <= 0) return;
        if (spread && !line.end) {
          let n = n0;
          for (const w of wordsOn(ctx, q, l, line)) { if (n <= 0) break; const g = graphemes(w.text); draw(g.slice(0, n).join(''), w.x, line.y); n -= g.length + 1; }
        } else draw(n0 >= all[i].length ? line.text : all[i].slice(0, n0).join(''), line.x, line.y);
      });
      const lines = p.underline || p.strike || p.highlight ? textDecorations(l, { justify: p.justify, underline: p.underline ? { offset: p.underlineOffset, width: p.underlineWidth } : null, strike: p.strike ? { width: p.underlineWidth } : null, highlight: !!p.highlight, shown: shown.map((n, i) => (all[i].length ? n / all[i].length : 0)) }) : null;
      const bands = (list: { x: number; y: number; w: number; h: number }[], paint: Paint | null) => { const f = paint && canvasPaint(ctx, paint); if (!f || !list.length) return; const keep = ctx.fillStyle; ctx.fillStyle = f; for (const b of list) ctx.fillRect(b.x, b.y, b.w, b.h); ctx.fillStyle = keep; };
      if (lines) bands(lines.highlight, p.highlight);
      // outlines: the second around the first, both behind the letters unless asked over them
      const outline = (paint: Paint | null, width: number) => {
        const f = paint && width > 0 && canvasPaint(ctx, paint);
        if (!f) return;
        ctx.save(); ctx.strokeStyle = f; ctx.lineWidth = width; ctx.lineJoin = p.strokeJoin; ctx.miterLimit = 3;
        runs((s, x, y) => ctx.strokeText(s, x, y));
        ctx.restore();
      };
      const behind = p.strokePosition !== 'front', w1 = Math.max(0, p.strokeWidth);
      // animators (plan I5): letters, words or lines each drawn at their own state; those at rest in one stroke
      if (Array.isArray(p.animators) && p.animators.length && !animatorsIssue(p.animators)) drawAnimated(ctx, q, host, l, shown);
      else if (isRuns(p.text)) drawRuns(ctx, q, host, l, p.text, shown);
      else {
        if (p.stroke2) outline(p.stroke2, (w1 * (p.stroke ? 1 : 0) + Math.max(0, p.stroke2Width)) * (behind ? 2 : 1) + (behind ? 0 : w1));
        if (p.stroke && behind) outline(p.stroke, w1 * 2);
        runs((s, x, y) => ctx.fillText(s, x, y));
        if (p.stroke && !behind) outline(p.stroke, w1);
      }
      setType(ctx, q, host);
      if (!(Array.isArray(p.animators) && p.animators.length && !animatorsIssue(p.animators))) { drawMarkers(ctx, l, shown); drawDropCap(ctx, q, host, l, shown); }
      if (lines) { bands(lines.underline, p.underlineColor ?? p.color); bands(lines.strike, p.underlineColor ?? p.color); }
    },
  },
};

interface CounterProps extends TypeProps { from: string; to: string; progress: number; turns: number; direction: 'up' | 'down'; ascent: number; lineHeight: number }

/**
 * A number rolling like a counter wheel from `from` to `to` (strings of the
 * same length). Each changing digit scrolls through the digits in between
 * inside a window of `lineHeight` em, forward like an odometer, or back for
 * a value that goes down; the last digit makes `turns` extra full turns.
 * `progress` (0..1) usually carries its own ease in keyframes.
 */
/**
 * The width of each character of a counter at `progress`: its digits in equal
 * cells (the widest digit) while they roll, settling to their own widths over
 * the last stretch of the roll, so the number lands set as type ("18", not
 * "1 8"); other signs (separators, units) at their own width.
 */
export function cells(ctx: CanvasRenderingContext2D, s: string, progress = 0): number[] {
  let cw = 0;
  for (const d of '0123456789') cw = Math.max(cw, ctx.measureText(d).width);
  const x = Math.max(0, Math.min(1, (progress - 0.85) / 0.15)), settle = x * x * (3 - 2 * x);
  return [...s].map((ch) => { const own = ctx.measureText(ch).width; return /\d/.test(ch) ? cw + (own - cw) * settle : own; });
}

/**
 * The characters of `from` and `to` paired as a counter rolls them (plan C10): by position when both
 * have the same length (as before), else from the right, digit to digit, a separator to the same
 * separator, so 99 → 100 keeps its units under its units; a digit with nothing facing it rolls in
 * from the void (a: '') or out to it (b: '').
 */
export function counterPairs(from: string, to: string): { a: string; b: string }[] {
  const f = [...from], t = [...to];
  if (f.length === t.length) return t.map((b, i) => ({ a: f[i], b }));
  const out: { a: string; b: string }[] = [];
  let i = f.length - 1, j = t.length - 1;
  while (j >= 0 || i >= 0) {
    const a = i >= 0 ? f[i] : undefined, b = j >= 0 ? t[j] : undefined;
    const da = a !== undefined && /\d/.test(a), db = b !== undefined && /\d/.test(b);
    if (b === undefined) { if (da) out.unshift({ a: a!, b: '' }); i--; continue; }
    if (db && da) { out.unshift({ a: a!, b }); i--; j--; continue; }
    if (db) { if (a !== undefined) { i--; continue; } out.unshift({ a: '', b }); j--; continue; }
    // a separator or a sign of `to`: with the same one of `from`, or alone
    if (a === b) { out.unshift({ a: a!, b }); i--; } else out.unshift({ a: '', b });
    j--;
  }
  return out;
}

export const counter: NodeType<CounterProps> = {
  type: 'text.counter', title: 'Counter', category: 'Text',
  props: {
    from: { type: 'string', default: '00', label: 'Start value' },
    to: { type: 'string', default: '99', label: 'End value' },
    progress: { type: 'number', default: 1, label: 'Progress', min: 0, max: 1, step: 0.01 },
    turns: { type: 'number', default: 1, label: 'Extra turns', min: 0, step: 1 },
    direction: { type: 'enum', default: 'up', options: ['up', 'down'], label: 'Direction', description: 'up rolls the digits forward like an odometer; down rolls them back, for a value that goes down' },
    ...TYPE,
    tracking: { ...TYPE.tracking, default: -0.02 },
    ascent: { type: 'number', default: 0.86, label: 'Window top', step: 0.01, unit: 'em', group: 'Window' },
    lineHeight: { type: 'number', default: 1.02, label: 'Window height', step: 0.01, unit: 'em', group: 'Window' },
  },
  bounds(p, host) {
    const ctx = measureCtx();
    setType(ctx, p, host);
    // where it lands: the number set as type
    const w = cells(ctx, p.to, 1).reduce((a, b) => a + b, 0);
    return { x: alignX(p.align, w), y: -p.size * p.ascent, w, h: p.size * p.lineHeight };
  },
  render: {
    canvas2d(ctx, p, host) {
      setType(ctx, p, host);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      const pairs = counterPairs(p.from, p.to), pr = p.progress;
      // the cells of what lands; a digit that rolls out to nothing narrows away as the number settles
      const landing = cells(ctx, pairs.map((q) => q.b || '0').join(''), pr), x0 = Math.max(0, Math.min(1, (pr - 0.85) / 0.15));
      const widths = pairs.map((q, i) => (q.b ? landing[i] : landing[i] * (1 - x0 * x0 * (3 - 2 * x0))));
      let cw = 0;
      for (const d of '0123456789') cw = Math.max(cw, ctx.measureText(d).width);
      let x = alignX(p.align, widths.reduce((s, w) => s + w, 0));
      const top = -p.size * p.ascent, h = p.size * p.lineHeight, dir = p.direction === 'down' ? -1 : 1;
      for (let i = 0; i < pairs.length; i++) {
        const { a, b } = pairs[i], cx = x + widths[i] / 2;
        x += widths[i];
        // a new leading digit rolls in from the void, a lost one rolls out to it (plan C10)
        if ((!a && /\d/.test(b) || !b && /\d/.test(a)) && pr > 0 && pr < 1) {
          ctx.save();
          ctx.beginPath(); ctx.rect(cx - cw, top, cw * 2, h); ctx.clip();
          if (b) ctx.fillText(b, cx, dir * (1 - pr) * h); else ctx.fillText(a, cx, -dir * pr * h);
          ctx.restore();
          continue;
        }
        if (!/\d/.test(a) || !/\d/.test(b) || pr >= 1 || pr <= 0) { const s = pr <= 0 ? a : b; if (s) ctx.fillText(s, cx, 0); continue; }
        // rolling back: the digits go down through the window, the next one comes from above
        const da = Number(a), db = Number(b);
        const n = ((dir * (db - da) + 10) % 10) + 10 * p.turns * (i === pairs.length - 1 ? 1 : 0);
        const pos = n * pr, k = Math.floor(pos), f = pos - k, digit = (d: number) => String(((d % 10) + 10) % 10);
        ctx.save();
        ctx.beginPath(); ctx.rect(cx - cw, top, cw * 2, h); ctx.clip();
        ctx.fillText(digit(da + dir * k), cx, -dir * f * h);
        ctx.fillText(digit(da + dir * (k + 1)), cx, dir * (1 - f) * h);
        ctx.restore();
      }
    },
  },
};
