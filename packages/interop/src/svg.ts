// Export of one frame as SVG: shapes, paths, text (fonts embedded), images
// (embedded), groups and nested compositions stay vector; clips become
// clipPaths; layer effects become SVG filters; blend modes become
// mix-blend-mode. Nodes drawn on a canvas by code are recorded as vector
// shapes (record2d.ts); what that cannot carry, and nodes drawn with WebGL,
// come as the layer's picture where the caller can draw one (code-drawing.ts),
// and are left out and reported otherwise. Text may come as outlines, its
// fonts left out (text-outline.ts). Finishing effects (grain, bloom) and
// motion blur are not part of a vector frame.

import { drawnAs, frameImage, meshColorAt, mixColor, alongPieces, taperedStroke, drawnPathOf, ellipseOutline, dashRuns, isDashed, runsDash, cornersAsked, rectCornersOutline, type CornerProps, layerMatrix, applyMat, cameraPlace, physicalAlign, textDirection, pathD, pathLength, textPathOf, fontSettings, isRuns, plainText, runChunks, estimateLineWidth, lineWords, textBackgrounds, textDecorations, type LaidLine, type Layer, drawingAt, Evaluator, invertMat, matMul, type Mat2D, isTilted, isTrimmed, localFrame, parseColor, trimRuns, type TrammeDoc, type EvaluatedLayer, type Paint, type PathValue, type Registry, type SvgHost, type TrimProps } from '@tramme/core';
import { toBase64 } from './bytes.ts';
import { frameInLayer, jsonData, plainHost, worldMatrix, type CodeDrawing, type LayerPicture } from './code-drawing.ts';
import { exportedTextBox, fontOf, isBoxText, runAdvanceOf, runTypeOf } from './text-box.ts';

/** a text's axes and features as CSS on its <text> (plan I4) */
const settingsAttr = (p: Record<string, unknown>) => { const f = fontSettings(p); const css = [f.variation && `font-variation-settings: ${f.variation}`, f.feature && `font-feature-settings: ${f.feature}`].filter(Boolean).join('; '); return css ? ` style="${esc(css)}"` : ''; };
import { pngFile } from './png.ts';
import { alphabeticShift, recordDrawing } from './record2d.ts';
import { isVariableFont, textOutline } from './text-outline.ts';

export interface SvgOptions {
  compId?: string;
  readAsset?: (assetId: string) => { data: Uint8Array; mime: string; width: number; height: number } | null;
  /** how layers drawn by code come in: a host to record their canvas drawing with, their picture as a fallback (a page or the sandbox gives them; without, the drawing is recorded with a plain host) */
  code?: CodeDrawing;
  /** the text: its fonts embedded (default), or its letters as outlines and the fonts left out (lighter, and nothing to license) */
  text?: 'embed' | 'outline';
}

export const n = (x: number) => String(Math.round(x * 1000) / 1000);
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const b64 = toBase64;

/** colour and its opacity as SVG attributes */
export function colorAttrs(css: string, name: 'fill' | 'stroke' | 'stop-color' | 'flood-color'): string {
  const [r, g, b, a] = parseColor(css);
  const hex = '#' + [r, g, b].map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
  const op = name === 'stop-color' ? 'stop-opacity' : name === 'flood-color' ? 'flood-opacity' : `${name}-opacity`;
  return a < 1 ? `${name}="${hex}" ${op}="${n(a)}"` : `${name}="${hex}"`;
}

export function matrix(tr: EvaluatedLayer['transform']): string {
  // the engine's own matrix: its turn, its slant (plan K16) and its scale about the anchor
  return `matrix(${layerMatrix(tr).map(n).join(' ')})`;
}

export function pathData(p: PathValue): string {
  if (!p.v.length) return '';
  const z = [0, 0];
  let d = `M${n(p.v[0][0])} ${n(p.v[0][1])}`;
  const seg = (a: number, b: number) => {
    const o = p.o?.[a] ?? z, i = p.i?.[b] ?? z, [ax, ay] = p.v[a], [bx, by] = p.v[b];
    d += !o[0] && !o[1] && !i[0] && !i[1] ? `L${n(bx)} ${n(by)}` : `C${n(ax + o[0])} ${n(ay + o[1])} ${n(bx + i[0])} ${n(by + i[1])} ${n(bx)} ${n(by)}`;
  };
  for (let k = 0; k < p.v.length - 1; k++) seg(k, k + 1);
  if (p.closed) { if (p.v.length > 1) seg(p.v.length - 1, 0); d += 'Z'; }
  // its other contours, in the same shape (plan I7)
  for (const c of p.contours ?? []) d += pathData(c);
  return d;
}

/** a canvas text baseline as SVG writes it */
export const TEXT_BASELINE: Record<string, string> = { top: 'text-before-edge', hanging: 'hanging', middle: 'central', bottom: 'text-after-edge', ideographic: 'ideographic' };

/** a nested composition's own time when its layer shows composition time t */
export function nestedTime(p: { remap?: number | null; start: number; speed: number; loop?: boolean }, layerIn: number, t: number, duration: number): number {
  let lt = p.remap ?? p.start + (t - layerIn) * p.speed;
  if (p.loop && duration > 0) lt = ((lt % duration) + duration) % duration;
  return lt;
}

/** a layer's picture over its box */
function pictureMarkup(pic: LayerPicture): string {
  return `<image href="data:image/png;base64,${b64(pngFile(pic.rgba, pic.width, pic.height))}" x="${n(pic.box.x)}" y="${n(pic.box.y)}" width="${n(pic.box.w)}" height="${n(pic.box.h)}" preserveAspectRatio="none"/>`;
}

export const BLEND: Record<string, string> = {
  multiply: 'multiply', screen: 'screen', overlay: 'overlay', darken: 'darken', lighten: 'lighten', add: 'plus-lighter',
  // plan J11: the CSS ones; subtract, divide, linear, vivid and pin light, dissolve have none (a warning, drawn normally)
  'color-dodge': 'color-dodge', 'color-burn': 'color-burn', 'hard-light': 'hard-light', 'soft-light': 'soft-light', difference: 'difference',
  exclusion: 'exclusion', hue: 'hue', saturation: 'saturation', color: 'color', luminosity: 'luminosity',
};

export class SvgWriter {
  doc: TrammeDoc; ev: Evaluator; reg: Registry; opts: SvgOptions;
  defs: string[] = [];
  fonts = new Set<string>();
  warnings: string[] = [];
  private ids = 0;
  constructor(doc: TrammeDoc, reg: Registry, opts: SvgOptions) { this.doc = doc; this.reg = reg; this.opts = opts; this.ev = new Evaluator(doc, reg, { data: jsonData(opts.code, opts.readAsset) }); }
  id(p: string) { return `${p}${++this.ids}`; }
  warn(s: string) { if (!this.warnings.includes(s)) this.warnings.push(s); }

  paint(p: Paint, attr: 'fill' | 'stroke'): string {
    if (p === null || p === undefined) return `${attr}="none"`;
    if (typeof p === 'string') return colorAttrs(p, attr);
    const id = this.id('g');
    if (p.type === 'conic') { this.defs.push(conicPattern(id, p)); return `${attr}="url(#${id})"`; }
    if (p.type === 'mesh') { this.defs.push(meshPattern(id, p)); return `${attr}="url(#${id})"`; }
    // an image framed in the layer's box (plan J10): one tile far larger than the box, the image where it is framed
    if (p.type === 'image') {
      const file = this.opts.readAsset?.(p.asset), b = this.paintBox;
      if (!file || !b) { this.warn(`image fill "${p.asset}" not embedded`); return `${attr}="none"`; }
      const f = frameImage(file.width, file.height, b, p.fit, p.focus), M = 1e4;
      this.defs.push(`<pattern id="${id}" patternUnits="userSpaceOnUse" x="${n(b.x - M)}" y="${n(b.y - M)}" width="${n(b.w + 2 * M)}" height="${n(b.h + 2 * M)}"><image href="data:${file.mime};base64,${b64(file.data)}" x="${n(f.x - b.x + M)}" y="${n(f.y - b.y + M)}" width="${n(file.width * f.sx)}" height="${n(file.height * f.sy)}" preserveAspectRatio="none"/></pattern>`);
      return `${attr}="url(#${id})"`;
    }
    // a pattern (plan J9.3): its image in a tile, the tile as large as the picture where it does not repeat
    if (p.type === 'pattern') {
      const file = this.opts.readAsset?.(p.asset);
      if (!file) { this.warn(`pattern image "${p.asset}" not embedded`); return `${attr}="none"`; }
      const w = file.width * p.scale, h = file.height * p.scale, rep = p.repeat ?? 'both', M = 1e4;
      const across = rep === 'both' || rep === 'across', down = rep === 'both' || rep === 'down';
      const x = across ? p.offset[0] : p.offset[0] - M, y = down ? p.offset[1] : p.offset[1] - M;
      this.defs.push(`<pattern id="${id}" patternUnits="userSpaceOnUse" x="${n(x)}" y="${n(y)}" width="${n(across ? w : w + 2 * M)}" height="${n(down ? h : h + 2 * M)}"><image href="data:${file.mime};base64,${b64(file.data)}" x="${n(across ? 0 : M)}" y="${n(down ? 0 : M)}" width="${n(w)}" height="${n(h)}" preserveAspectRatio="none"/></pattern>`);
      return `${attr}="url(#${id})"`;
    }
    const stops = p.stops.map(([o, c]) => `<stop offset="${n(o)}" ${colorAttrs(c, 'stop-color')}/>`).join('');
    this.defs.push(p.type === 'linear'
      ? `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n(p.from[0])}" y1="${n(p.from[1])}" x2="${n(p.to[0])}" y2="${n(p.to[1])}">${stops}</linearGradient>`
      : `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${n(p.center[0])}" cy="${n(p.center[1])}" r="${n(p.radius)}">${stops}</radialGradient>`);
    return `${attr}="url(#${id})"`;
  }

  /** a text set in a column or on a background (plan I1): its backgrounds, then its lines (or words, when justified) where the preview puts them */
  boxText(L: { id: string; layer: Layer }, p: any, family: string, color: string, baseline: string): string {
    const familyOf = (f: string) => this.doc.assets[f]?.family || f;
    const l = exportedTextBox(p, family, this.opts.code, familyOf), size = l.size;
    const track = (p.tracking ?? 0) * size, font = fontOf({ ...p, size }, family), measure = this.opts.code?.measure;
    const advance = (s: string) => (measure ? measure(font, s, `${track}px`).width : estimateLineWidth(s, size, p.weight, p.tracking ?? 0) + track);
    const width = (s: string) => advance(s) - track;
    const words = (line: LaidLine) => lineWords(l, line, !!p.justify, advance, width);
    const boxes = p.box ? textBackgrounds(l, p.boxMode ?? 'block', p.padding ?? 0, !!p.justify, words) : [];
    const r = Math.max(0, p.boxRadius ?? 0), bg = p.box ? this.paint(p.box, 'fill') : '';
    const rects = boxes.map((b) => `<rect x="${n(b.x)}" y="${n(b.y)}" width="${n(b.w)}" height="${n(b.h)}"${r > 0 ? ` rx="${n(Math.min(r, b.w / 2, b.h / 2))}"` : ''} ${bg}/>`).join('');
    const lines = l.lines.filter((x) => x.text);
    // lines on the letters and a marker behind them (plan I2)
    const dec = p.underline || p.strike || p.highlight ? textDecorations(l, { justify: !!p.justify, underline: p.underline ? { offset: p.underlineOffset ?? 0.12, width: p.underlineWidth ?? 0.06 } : null, strike: p.strike ? { width: p.underlineWidth ?? 0.06 } : null, highlight: !!p.highlight }) : null;
    const bands = (list: { x: number; y: number; w: number; h: number }[], paint: unknown) => (paint ? list.map((b) => `<rect x="${n(b.x)}" y="${n(b.y)}" width="${n(b.w)}" height="${n(b.h)}" ${this.paint(paint as Paint, 'fill')}/>`).join('') : '');
    const marker = dec ? bands(dec.highlight, p.highlight) : '', ruled = dec ? bands([...dec.underline, ...dec.strike], p.underlineColor ?? p.color) : '';
    // outlines: behind the letters, the stroke's paint first (paint-order) at twice the width; over them, at the width
    const w1 = Math.max(0, p.strokeWidth ?? 4), behind = p.strokePosition !== 'front', join = p.strokeJoin ?? 'round';
    const strokeOf = (paint: unknown, width: number, under: boolean) => (paint && width > 0 ? ` ${this.paint(paint as Paint, 'stroke')} stroke-width="${n(width)}" stroke-linejoin="${join}"${join === 'miter' ? ' stroke-miterlimit="3"' : ''}${under ? ' paint-order="stroke"' : ''}` : '');
    const first = strokeOf(p.stroke, behind ? w1 * 2 : w1, behind);
    const second = p.stroke2 ? strokeOf(p.stroke2, (w1 * (p.stroke ? 1 : 0) + Math.max(0, p.stroke2Width ?? 6)) * (behind ? 2 : 1) + (behind ? 0 : w1), true) : '';
    const fillOf2 = p.stroke2 ? this.paint(p.stroke2 as Paint, 'fill') : '';
    if (this.opts.text === 'outline') {
      const file = p.font ? this.opts.readAsset?.(p.font) : null;
      const dy = l.lines[0]?.y ?? 0;
      const d = file && !isRuns(p.text) && !(p.justify && l.lines.some((x) => !x.end)) ? textOutline(file.data, l.lines.map((x) => x.text), { size, align: p.align, tracking: p.tracking ?? 0, lineHeight: p.lineHeight ?? 1.2, baseline }) : null;
      if (d !== null) {
        const at = dy ? ` transform="translate(0,${n(dy)})"` : '';
        return `<g>${rects}${marker}${second ? `<path d="${d}"${at} ${fillOf2}${second}/>` : ''}<path d="${d}"${at} ${color}${first}/>${ruled}</g>`;
      }
      this.warn(`"${L.layer.name ?? L.id}": its letters could not be outlined${p.justify ? ' (justified)' : isRuns(p.text) ? ' (in several styles)' : ''}, the text stays text in the SVG`);
    }
    if (p.font) this.fonts.add(p.font);
    if (p.fallback) this.fonts.add(p.fallback);
    const y0 = baseline !== 'alphabetic' && measure ? alphabeticShift(measure(font, l.lines[0]?.text || ' ') as Partial<TextMetrics>, baseline, size) : 0;
    const base = !y0 && TEXT_BASELINE[baseline] && !measure ? ` dominant-baseline="${TEXT_BASELINE[baseline]}"` : '';
    // with no column, the SVG aligns each line itself, as a text without a column always went (the measure may be an estimate)
    const own = l.column == null && !l.markers && !plainText(p.text).includes('\t'), anchor = p.align === 'center' ? 'middle' : p.align === 'right' ? 'end' : 'start', ox = p.align === 'center' ? track / 2 : p.align === 'right' ? track : 0;
    const attrs = `font-family="${esc(`"${family}"${p.fallback && this.doc.assets[p.fallback] ? `, "${this.doc.assets[p.fallback].family || p.fallback}"` : ''}`)}, sans-serif" font-size="${n(size)}" font-weight="${Math.round(p.weight)}"${p.italic ? ' font-style="italic"' : ''}${track ? ` letter-spacing="${n(track)}"` : ''}${own && !isRuns(p.text) && anchor !== 'start' ? ` text-anchor="${anchor}"` : ''}${base}${settingsAttr(p)} ${color}`;
    const spans = lines.flatMap((line) => (own ? [{ text: line.text, x: ox, y: line.y }] : p.justify && !line.end ? words(line).map((w) => ({ text: w.text, x: w.x, y: line.y })) : [{ text: line.text, x: line.x, y: line.y }]));
    // runs in several styles (plan I3): each word in a tspan of its run's type, colour and outline, raised by its shift
    const runs = isRuns(p.text) ? p.text : null;
    const chunks = runs ? runChunks(l, runs, !!p.justify, (st, s) => runAdvanceOf(p, st, size, family, familyOf, this.opts.code)(s)) : [];
    const styled = (fill: boolean) => chunks.map((c) => {
      const t = runTypeOf(p, c.style, size), st = c.style;
      if (t.font) this.fonts.add(t.font);
      const look = `${t.font !== (p.font ?? null) ? ` font-family="${esc(`"${familyOf(t.font ?? '') || 'sans-serif'}"`)}, sans-serif"` : ''}${t.size !== size ? ` font-size="${n(t.size)}"` : ''}${t.weight !== p.weight ? ` font-weight="${Math.round(t.weight)}"` : ''}${t.italic !== !!p.italic ? ` font-style="${t.italic ? 'italic' : 'normal'}"` : ''}${t.tracking !== (p.tracking ?? 0) ? ` letter-spacing="${n(t.tracking * t.size)}"` : ''}`;
      const ink = fill && st.color !== undefined ? ` ${this.paint(st.color as Paint, 'fill')}` : '';
      const line = fill && st.stroke !== undefined ? (st.stroke ? strokeOf(st.stroke, (st.strokeWidth ?? w1) * (behind ? 2 : 1), behind) : ' stroke="none"') : '';
      return `<tspan x="${n(c.x)}" y="${n(y0 + c.y - (st.shift ?? 0) * size)}"${look}${ink}${line}>${esc(c.text)}</tspan>`;
    }).join('');
    const boxesOfRuns = chunks.filter((c) => c.style.box).map((c) => { const t = runTypeOf(p, c.style, size), w = runAdvanceOf(p, c.style, size, family, familyOf, this.opts.code)(c.text) - t.tracking * t.size; return `<rect x="${n(c.x - t.size * 0.08)}" y="${n(c.y - (c.style.shift ?? 0) * size + l.top + (size - t.size) * 0.8)}" width="${n(w + t.size * 0.16)}" height="${n(t.size)}" ${this.paint(c.style.box as Paint, 'fill')}/>`; }).join('');
    const body = runs ? styled(true) : spans.map((s) => `<tspan x="${n(s.x)}" y="${n(y0 + s.y)}">${esc(s.text)}</tspan>`).join('');
    const under = second ? `<text ${attrs.replace(color, fillOf2)}${second} xml:space="preserve">${runs ? styled(false) : body}</text>` : '';
    // a list's marks, right-aligned in the margin (plan I14)
    const marks = l.markers?.length ? `<text ${attrs.replace(/ text-anchor="[a-z]+"/, '')} text-anchor="end">${l.markers.map((m) => `<tspan x="${n(m.x)}" y="${n(y0 + m.y)}">${esc(m.text)}</tspan>`).join('')}</text>` : '';
    // a drop cap at its size (plan I14)
    const cap = l.dropCap ? `<text ${attrs.replace(/ text-anchor="[a-z]+"/, '').replace(/font-size="[^"]*"/, `font-size="${n(l.dropCap.size)}"`)}><tspan x="${n(l.dropCap.x)}" y="${n(y0 + l.dropCap.y)}">${esc(l.dropCap.text)}</tspan></text>` : '';
    return `<g>${rects}${boxesOfRuns}${marker}${under}${marks}${cap}<text ${attrs}${first} xml:space="preserve">${body}</text>${ruled}</g>`;
  }

  strokeAttrs(p: Record<string, any>, total?: () => number) {
    if (!p.stroke || !(p.strokeWidth > 0)) return '';
    // a trimmed stroke draws its window: the length is normalized (pathLength 1) and the dash set to the runs
    let trim = '';
    if (isDashed(p)) {
      // dashes (plan J3.1): SVG's own, or, trimmed, the dashes inside the trim spelled out over the normalized length
      const runs = isTrimmed(p) ? trimRuns(p as TrimProps) : null, L = runs ? total?.() : undefined;
      if (runs && !runs.length) return '';
      const spelled = runs && L ? dashRuns(L, p.dash, p.dashGap ?? p.dash, p.dashOffset ?? 0, runs) : null;
      const off = p.dashOffset ?? 0;
      trim = spelled ? ` pathLength="1" stroke-dasharray="${runsDash(spelled).map(n).join(' ')}"` : ` stroke-dasharray="${n(p.dash)} ${n(Math.max(0, p.dashGap ?? p.dash))}"${off ? ` stroke-dashoffset="${n(-off)}"` : ''}`;
    } else if (isTrimmed(p)) {
      const runs = trimRuns(p as TrimProps);
      if (!runs) trim = '';
      else if (!runs.length) return ''; // nothing of the stroke shows
      else if (runs.length === 1) {
        const [a, b] = runs[0];
        trim = ` pathLength="1" stroke-dasharray="${n(b - a)} ${n(1 - (b - a))}"${a > 0 ? ` stroke-dashoffset="${n(-a)}"` : ''}`;
      } else {
        const [a] = runs[0], [, b] = runs[1];
        trim = ` pathLength="1" stroke-dasharray="${n(b)} ${n(a - b)} ${n(1 - a)}"`;
      }
    }
    // a stroke that keeps its thickness when the layer is scaled (plan J3.3)
    if (p.strokeFixed) trim += ' vector-effect="non-scaling-stroke"';
    return ` ${this.paint(p.stroke, 'stroke')} stroke-width="${n(p.strokeWidth)}"${p.lineCap && p.lineCap !== 'butt' ? ` stroke-linecap="${p.lineCap}"` : ''}${p.lineJoin && p.lineJoin !== 'miter' ? ` stroke-linejoin="${p.lineJoin}"` : ''}${trim}`;
  }

  /** the node's own drawing in its local space */
  /** the box of the layer being written: where an image fill is framed (plan J10) */
  paintBox: { x: number; y: number; w: number; h: number } | null = null;

  content(L: EvaluatedLayer, compId: string, t: number): string {
    const was = this.paintBox;
    try { this.paintBox = L.node.bounds?.(L.props as never, {} as never) ?? null; } catch { this.paintBox = null; }
    try { return this.contentOf(L, compId, t); } finally { this.paintBox = was; }
  }

  contentOf(L: EvaluatedLayer, compId: string, t: number): string {
    // a shape its path modifiers changed (plan J6): written as the path of its outline
    if (L.props.$outline) { const as = drawnAs(this.reg, L.node, L.props); return this.content({ ...L, node: as.node, layer: { ...L.layer, type: 'shape.path' }, props: { ...as.props, $outline: undefined } }, compId, t); }
    // a stroke inside or outside a closed shape (plan J3.1): twice as wide, half of it cut away by the shape
    const q = L.props as Record<string, any>;
    // a second stroke round the first, behind the shape (plan J3.2)
    if (q.stroke2 && q.stroke2Width > 0 && this.isShape(L)) {
      const width = (q.stroke && q.strokeWidth > 0 ? q.strokeWidth : 0) + 2 * q.stroke2Width;
      const behind = this.content({ ...L, props: { ...q, fill: null, stroke: q.stroke2, strokeWidth: width, stroke2: null, dash: 0, strokeAlign: 'center', strokeAlong: false } }, compId, t);
      return behind + this.content({ ...L, props: { ...q, stroke2: null } }, compId, t);
    }
    // a width that changes along the stroke (plan J3.3): the stroke as a shape, filled with its paint
    if (q.widthProfile && q.widthProfile !== 'even' && q.stroke && q.strokeWidth > 0 && this.isShape(L)) {
      const shape = this.shapePath(L)!, L0 = pathLength(shape), runs = isTrimmed(q) ? trimRuns(q as TrimProps) : null;
      const kept = isDashed(q) ? dashRuns(L0, q.dash, q.dashGap ?? q.dash, q.dashOffset ?? 0, runs) : runs;
      const body = kept && !kept.length ? null : taperedStroke(shape, q.strokeWidth, q.widthProfile, q.widthMin ?? 0.1, kept);
      return this.drawing({ ...L, props: { ...q, stroke: null } }, compId, t) + (body ? `<path d="${pathData(body)}" ${this.paint(q.stroke, 'fill')}/>` : '');
    }
    // a gradient along the stroke (plan J3.2): pieces of the outline, each of its colour, inside the trim and the dashes
    const pv = q.strokeAlong && q.stroke && typeof q.stroke === 'object' && 'stops' in q.stroke && q.strokeWidth > 0 && this.isShape(L) ? this.shapePath(L) : null;
    if (pv) {
      const L0 = pathLength(pv), runs = isTrimmed(q) ? trimRuns(q as TrimProps) : null;
      const kept = isDashed(q) ? dashRuns(L0, q.dash, q.dashGap ?? q.dash, q.dashOffset ?? 0, runs) : runs;
      const cap = q.lineCap && q.lineCap !== 'butt' ? q.lineCap : 'round';
      const pieces = alongPieces(pv, q.stroke.stops, kept, q.stroke.space).map((x) => `<path d="M${n(x.a[0])} ${n(x.a[1])}L${n(x.b[0])} ${n(x.b[1])}" stroke="${x.color}"/>`).join('');
      return this.drawing({ ...L, props: { ...q, stroke: null } }, compId, t) + `<g fill="none" stroke-width="${n(q.strokeWidth)}" stroke-linecap="${cap}">${pieces}</g>`;
    }
    if (q.stroke && q.strokeWidth > 0 && (q.strokeAlign === 'inside' || q.strokeAlign === 'outside') && this.closedShape(L)) {
      const as = (props: Record<string, unknown>) => this.content({ ...L, props: { ...q, ...props, strokeAlign: 'center' } }, compId, t);
      const fill = as({ stroke: null }), stroke = as({ fill: null, strokeWidth: q.strokeWidth * 2 }), id = this.id('sa');
      if (q.strokeAlign === 'inside') {
        this.defs.push(`<clipPath id="${id}">${as({ stroke: null, fill: '#000000' })}</clipPath>`);
        return `${fill}<g clip-path="url(#${id})">${stroke}</g>`;
      }
      const big = 1e5;
      this.defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="${-big}" y="${-big}" width="${big * 2}" height="${big * 2}"><rect x="${-big}" y="${-big}" width="${big * 2}" height="${big * 2}" fill="#ffffff"/>${as({ stroke: null, fill: '#000000', trimStart: 0, trimEnd: 1, trimOffset: 0 })}</mask>`);
      return `${fill}<g mask="url(#${id})">${stroke}</g>`;
    }
    return this.drawing(L, compId, t);
  }

  /** whether a layer is one of the shapes, which share their strokes' settings */
  isShape(L: EvaluatedLayer): boolean {
    return ['shape.rect', 'shape.ellipse', 'shape.path'].includes(L.layer.type) || !!L.node.outline;
  }

  /** a shape's outline as a path value, when the layer is one */
  shapePath(L: EvaluatedLayer): PathValue | null {
    const p = L.props as Record<string, any>;
    if (L.layer.type === 'shape.rect') return rectCornersOutline(p as CornerProps);
    if (L.layer.type === 'shape.ellipse') return ellipseOutline(p.size);
    if (L.layer.type === 'shape.path') return drawnPathOf(p as never);
    return L.node.outline ? L.node.outline(p) : null;
  }

  /** whether a layer is a closed shape, which has an inside and an outside */
  closedShape(L: EvaluatedLayer): boolean {
    const p = L.props as Record<string, any>;
    if (L.layer.type === 'shape.rect' || L.layer.type === 'shape.ellipse') return true;
    if (L.layer.type === 'shape.path') return !!p.path?.closed;
    return !!L.node.outline && !!L.node.outline(p).closed;
  }

  /** the node's own drawing, as it is */
  drawing(L: EvaluatedLayer, compId: string, t: number): string {
    let p = L.props as Record<string, any>;
    switch (L.layer.type) {
      case 'shape.rect': {
        // corners each its own, or not round (plan J2): written as their path
        if (cornersAsked(p)) { const o = rectCornersOutline(p as CornerProps); return `<path d="${pathData(o)}" ${this.paint(p.fill, 'fill')}${this.strokeAttrs(p, () => pathLength(o))}/>`; }
        const [w, h] = p.size, r = Math.min(p.radius, Math.abs(w) / 2, Math.abs(h) / 2);
        // trimmed, the outline starts where the preview's and Lottie's do: a path, since <rect> starts elsewhere
        if (isTrimmed(p)) return `<path d="${rectOutline(Math.abs(w), Math.abs(h), Math.max(0, r))}" ${this.paint(p.fill, 'fill')}${this.strokeAttrs(p, () => pathLength(rectCornersOutline({ size: p.size, radius: p.radius })))}/>`;
        return `<rect x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}"${r > 0 ? ` rx="${n(r)}"` : ''} ${this.paint(p.fill, 'fill')}${this.strokeAttrs(p)}/>`;
      }
      case 'shape.ellipse': {
        const rx = Math.abs(p.size[0]) / 2, ry = Math.abs(p.size[1]) / 2;
        if (isTrimmed(p)) return `<path d="M0,${n(-ry)}A${n(rx)},${n(ry)} 0 0 1 0,${n(ry)}A${n(rx)},${n(ry)} 0 0 1 0,${n(-ry)}Z" ${this.paint(p.fill, 'fill')}${this.strokeAttrs(p, () => Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry))))}/>`;
        return `<ellipse cx="0" cy="0" rx="${n(rx)}" ry="${n(ry)}" ${this.paint(p.fill, 'fill')}${this.strokeAttrs(p)}/>`;
      }
      case 'shape.path': { const drawn = drawnPathOf(p as never); return `<path d="${pathData(drawn)}" ${this.paint(p.fill, 'fill')}${this.strokeAttrs(p, () => pathLength(drawn))}/>`; }
      // a counter rolls its digits through a window: its canvas drawing, recorded, shows the frame as it is
      case 'text.counter': case 'text.number': return this.drawnByCode(L, compId, t);
      case 'text': {
        // start and end made left or right by the way the text runs (plan I11)
        const dir = textDirection(p.direction, plainText(p.text), typeof this.doc.meta?.lang === 'string' ? this.doc.meta.lang : undefined);
        p = { ...p, align: physicalAlign(p.align, dir) };
        const family = p.font ? this.doc.assets[p.font]?.family || p.font : 'sans-serif';
        const text = plainText(p.text);
        const anchor = p.align === 'center' ? 'middle' : p.align === 'right' ? 'end' : 'start';
        const lines = text.split('\n');
        const baseline = p.baseline ?? 'alphabetic';
        // a text written from the right: its base direction said (plan I11)
        const color = (typeof p.color === 'string' ? colorAttrs(p.color, 'fill') : this.paint(p.color, 'fill')) + (dir === 'rtl' ? ' direction="rtl"' : '');
        // on a path (plan I6): an SVG textPath along the same path, the text where the preview puts it
        if (p.onPath && p.onPath !== 'none') { const on = this.pathText(L, compId, t, p, family, color); if (on !== null) return on; }
        // set in a column or on a background (plan I1): the preview's lines, sizes and boxes
        if (isBoxText(p)) return this.boxText(L, p, family, color, baseline);
        if (this.opts.text === 'outline') {
          const file = p.font ? this.opts.readAsset?.(p.font) : null;
          const d = file ? textOutline(file.data, lines, { size: p.size, align: p.align, tracking: p.tracking ?? 0, lineHeight: p.lineHeight ?? 1.2, baseline }) : null;
          if (d !== null) {
            if (file && Math.round(p.weight) !== 400 && isVariableFont(file.data)) this.warn(`"${L.layer.name ?? L.id}": its font is variable, the outlines come at the font's own weight`);
            return `<path d="${d}" ${color}/>`;
          }
          this.warn(`"${L.layer.name ?? L.id}": its font file could not be read, the text stays text in the SVG`);
        }
        if (p.font) this.fonts.add(p.font);
        if (p.fallback) this.fonts.add(p.fallback);
        // alignment is optical, as the text node draws it: the tracking after the last letter is not counted
        const track = (p.tracking ?? 0) * p.size, x = p.align === 'center' ? track / 2 : p.align === 'right' ? track : 0;
        // the first baseline where the text node puts it: measured as its canvas measures it, else the SVG's own baselines
        const measure = this.opts.code?.measure, font = `${p.italic ? 'italic ' : ''}${Math.round(p.weight)} ${Number(p.size).toFixed(2)}px "${family}", sans-serif`;
        const y0 = baseline !== 'alphabetic' && measure ? alphabeticShift(measure(font, lines[0] || ' ') as Partial<TextMetrics>, baseline, p.size) : 0;
        const base = !y0 && TEXT_BASELINE[baseline] && !measure ? ` dominant-baseline="${TEXT_BASELINE[baseline]}"` : '';
        // the family named as the text node names it on its canvas (quoted, then the generic family): the same font where both are read
        const attrs = `font-family="${esc(`"${family}"${p.fallback && this.doc.assets[p.fallback] ? `, "${this.doc.assets[p.fallback].family || p.fallback}"` : ''}`)}, sans-serif" font-size="${n(p.size)}" font-weight="${Math.round(p.weight)}"${p.italic ? ' font-style="italic"' : ''}${track ? ` letter-spacing="${n(track)}"` : ''} text-anchor="${anchor}"${base}${settingsAttr(p)} ${color}`;
        if (lines.length === 1) return `<text x="${n(x)}" y="${n(y0)}" ${attrs} xml:space="preserve">${esc(text)}</text>`;
        return `<text ${attrs} xml:space="preserve">${lines.map((l, i) => `<tspan x="${n(x)}" y="${n(y0 + i * (p.lineHeight ?? 1.2) * p.size)}">${esc(l)}</tspan>`).join('')}</text>`;
      }
      case 'image': {
        if (!p.image) return '';
        const file = this.opts.readAsset?.(p.image);
        if (!file) { this.warn(`image "${p.image}" not embedded`); return ''; }
        const [w, h] = p.size;
        const box = p.box ?? this.doc.assets[p.image]?.box ?? [0, 0, file.width, file.height];
        const bw = box[2] - box[0], bh = box[3] - box[1];
        const s = p.fit === 'fill' ? [(w / bw) * p.zoom, (h / bh) * p.zoom] : (() => { const k = (p.fit === 'cover' ? Math.max(w / bw, h / bh) : p.fit === 'contain' ? Math.min(w / bw, h / bh) : 1) * p.zoom; return [k, k]; })();
        let ox = -(box[0] + bw * p.focus[0]) * s[0] + p.offset[0], oy = -(box[1] + bh * p.focus[1]) * s[1] + p.offset[1];
        if (p.fit === 'cover') { ox = Math.min(-w / 2, Math.max(w / 2 - file.width * s[0], ox)); oy = Math.min(-h / 2, Math.max(h / 2 - file.height * s[1], oy)); }
        let clip = '';
        if (p.crop) {
          const id = this.id('c');
          this.defs.push(`<clipPath id="${id}"><rect x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}"/></clipPath>`);
          clip = ` clip-path="url(#${id})"`;
        }
        return `<g${clip}><image href="data:${file.mime};base64,${b64(file.data)}" x="${n(ox)}" y="${n(oy)}" width="${n(file.width * s[0])}" height="${n(file.height * s[1])}" preserveAspectRatio="none"/></g>`;
      }
      case 'sequence': {
        const fps = this.doc.compositions[compId].fps;
        const d = drawingAt({ hold: p.hold, sheet: p.sheet, loop: p.loop, offset: p.offset, drawing: p.drawing, count: p.frames.length }, localFrame(t, L.layer.in ?? 0, fps));
        if (d < 0) return '';
        const file = this.opts.readAsset?.(p.frames[d]);
        if (!file) { this.warn(`drawing "${p.frames[d]}" not embedded`); return ''; }
        const [w, h] = p.size;
        const s = p.fit === 'fill' ? [w / file.width, h / file.height] : (() => { const k = p.fit === 'cover' ? Math.max(w / file.width, h / file.height) : p.fit === 'contain' ? Math.min(w / file.width, h / file.height) : 1; return [k, k]; })();
        let clip = '';
        if (p.fit === 'cover') {
          const id = this.id('c');
          this.defs.push(`<clipPath id="${id}"><rect x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}"/></clipPath>`);
          clip = ` clip-path="url(#${id})"`;
        }
        return `<g${clip}><image href="data:${file.mime};base64,${b64(file.data)}" x="${n((-file.width * s[0]) / 2)}" y="${n((-file.height * s[1]) / 2)}" width="${n(file.width * s[0])}" height="${n(file.height * s[1])}" preserveAspectRatio="none"/></g>`;
      }
      case 'comp': {
        const c = p.comp ? this.doc.compositions[p.comp] : null;
        if (!c) return '';
        const lt = nestedTime(p as { start: number; speed: number }, L.layer.in ?? 0, t, c.duration);
        let clip = '';
        if (p.crop) {
          const id = this.id('c');
          this.defs.push(`<clipPath id="${id}"><rect x="0" y="0" width="${c.width}" height="${c.height}"/></clipPath>`);
          clip = ` clip-path="url(#${id})"`;
        }
        return `<g transform="translate(${n(-c.width / 2)} ${n(-c.height / 2)})"${clip}>${this.composition(p.comp, lt, false)}</g>`;
      }
      case 'group': case 'audio': return '';
      default:
        // a shape given as a path (plan J1): written as one, as shape.path is
        if (L.node.outline) { const o = L.node.outline(p); return `<path d="${pathData(o)}" ${this.paint(p.fill, 'fill')}${this.strokeAttrs(p, () => pathLength(o))}/>`; }
        // a plugin node may say how it looks in SVG
        if (L.node.export?.svg) return L.node.export.svg(L.props, this.svgHost(compId));
        return this.drawnByCode(L, compId, t);
    }
  }

  /** a node drawn by code: its canvas drawing recorded as shapes, else its picture, else left out */
  /** a text on a circle, an arc or a path layer (plan I6) as an SVG textPath; null when its path cannot be found */
  pathText(L: EvaluatedLayer, compId: string, t: number, p: any, family: string, color: string): string | null {
    const host = plainHost(this.doc, this.reg, this.ev, this.opts.readAsset, compId, t, L.id);
    const pv = textPathOf(p, host ?? undefined);
    if (!pv) return null;
    const total = pathLength(pv), id = this.id('text-path');
    let at = (p.pathOffset ?? 0.5) * total;
    if (pv.closed) at = ((at % total) + total) % total;
    const anchor = p.pathFit ? 'start' : p.align === 'center' ? 'middle' : p.align === 'right' ? 'end' : 'start';
    if (p.pathOrient === 'upright') this.warn(`"${L.layer.name ?? L.id}": its letters follow the path's turn in SVG (upright letters stay in the preview)`);
    if (Array.isArray(p.animators) && p.animators.length) this.warn(`"${L.layer.name ?? L.id}": its text animators are left out of the SVG (the text at rest)`);
    const track = (p.tracking ?? 0) * p.size;
    const fit = p.pathFit ? ` textLength="${n(total)}" lengthAdjust="spacing"` : '';
    const attrs = `font-family="${esc(`"${family}"`)}, sans-serif" font-size="${n(p.size)}" font-weight="${Math.round(p.weight)}"${p.italic ? ' font-style="italic"' : ''}${track ? ` letter-spacing="${n(track)}"` : ''}${settingsAttr(p)} ${color}`;
    const words = esc(plainText(p.text).replace(/\s*\n\s*/g, ' '));
    const stroke = p.stroke && typeof p.stroke === 'string' && p.strokeWidth > 0 ? ` stroke="${p.stroke}" stroke-width="${n(p.strokePosition === 'front' ? p.strokeWidth : p.strokeWidth * 2)}" stroke-linejoin="${p.strokeJoin ?? 'round'}"${p.strokePosition === 'front' ? '' : ' paint-order="stroke"'}` : '';
    return `<defs><path id="${id}" d="${pathD(pv)}"/></defs><text ${attrs}${stroke} xml:space="preserve"><textPath href="#${id}" startOffset="${n(p.pathFit ? 0 : at)}" text-anchor="${anchor}"${fit}>${words}</textPath></text>`;
  }

  drawnByCode(L: EvaluatedLayer, compId: string, t: number): string {
    const name = `"${L.layer.name ?? L.id}" (${L.layer.type})`;
    const code = this.opts.code ?? {};
    const draw = L.node.render.canvas2d;
    let lossy = '', partial: ReturnType<typeof recordDrawing> | null = null;
    if (draw) {
      const host = code.host ? code.host(L, compId, t) : plainHost(this.doc, this.reg, this.ev, this.opts.readAsset, compId, t, L.id);
      if (host) {
        const c = this.doc.compositions[compId];
        try {
          const rec = recordDrawing((ctx) => draw(ctx, L.props, host), { measure: code.measure, pixels: code.pixels, id: (p) => this.id(p), canvasSize: [c.width, c.height] });
          if (!rec.lossy.size) return this.take(rec);
          lossy = [...rec.lossy].join(', ');
          partial = rec;
        } catch (e) { lossy = (e as Error).message; }
      }
    }
    let pic: LayerPicture | null = null;
    try { pic = code.picture?.(L, compId, t, frameInLayer(this.doc, this.ev, compId, L.id, t)) ?? null; } catch (e) { lossy ||= (e as Error).message; }
    if (pic) {
      this.warn(`${name} comes as a picture in the SVG${lossy ? ` (${lossy})` : ''}`);
      return pictureMarkup(pic);
    }
    if (partial) {
      this.warn(`${name}: drawn without ${lossy} in the SVG`);
      return this.take(partial);
    }
    this.warn(`${name} is drawn by code: left out of the SVG${lossy ? ` (${lossy})` : ''}`);
    return '';
  }

  /** a recording's markup, its defs, and the fonts of the document its text used */
  private take(rec: ReturnType<typeof recordDrawing>): string {
    this.defs.push(...rec.defs);
    for (const family of rec.families) {
      const id = Object.keys(this.doc.assets).find((k) => this.doc.assets[k].type === 'font' && (this.doc.assets[k].family === family || k === family));
      if (id) this.fonts.add(id);
    }
    return rec.svg();
  }

  /** what a plugin node's SVG hook reads besides its props: the composition's size, the JSON assets it drew from */
  private jsonCache = new Map<string, unknown>();
  svgHost(compId: string): SvgHost {
    const c = this.doc.compositions[compId];
    return {
      width: c?.width ?? 0, height: c?.height ?? 0,
      json: (id: string) => {
        if (!this.jsonCache.has(id)) {
          const f = this.opts.readAsset?.(id);
          let v: unknown = null;
          try { v = f ? JSON.parse(new TextDecoder().decode(f.data)) : null; } catch { v = null; }
          this.jsonCache.set(id, v);
        }
        return this.jsonCache.get(id) ?? null;
      },
    };
  }

  /**
   * A track matte (fx.matte) as an SVG mask: the source layer drawn where it is in the frame (or inside the layer, when it
   * follows it), its alpha or its brightness, straight or inverted. The mask is in the space of the layer's parent.
   */
  matte(L: EvaluatedLayer, compId: string, t: number): string {
    const fx = L.effects.find((e) => e.type === 'fx.matte');
    const p = fx?.props as { source?: string | null; mode?: string; follow?: string } | undefined;
    if (!p?.source || !this.doc.compositions[compId]?.layers[p.source]) return '';
    let S: EvaluatedLayer;
    try { S = this.ev.layerAt(p.source, t, compId); } catch { return ''; }
    const drawn = this.layer({ ...S, layer: { ...S.layer, visible: true } }, compId, t, true);
    // where the source lands, in the space of the masked layer's parent
    const place = p.follow === 'layer'
      ? matrix(L.transform)
      : (() => { const back = invertMat(worldMatrix(this.doc, this.ev, compId, L.id, t, false)), to = worldMatrix(this.doc, this.ev, compId, p.source!, t, false); return back ? `matrix(${matMul(back, to).map(n).join(' ')})` : ''; })();
    const c = this.doc.compositions[compId], id = this.id('m');
    const whole = `<rect x="${-c.width * 4}" y="${-c.height * 4}" width="${c.width * 9}" height="${c.height * 9}" fill="#ffffff"/>`;
    const recolor = (values: string) => { const f = this.id('mf'); this.defs.push(`<filter id="${f}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${values}"/></filter>`); return ` filter="url(#${f})"`; };
    const src = (extra = '') => `<g${place ? ` transform="${place}"` : ''}${extra}>${drawn}</g>`;
    const body = p.mode === 'alpha-inverted' ? whole + src(recolor('0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0'))
      : p.mode === 'luma' ? src()
        : p.mode === 'luma-inverted' ? whole + src(recolor('-1 0 0 0 1 0 -1 0 0 1 0 0 -1 0 1 0 0 0 1 0'))
          : src();
    this.defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="${-c.width * 4}" y="${-c.height * 4}" width="${c.width * 9}" height="${c.height * 9}"${!p.mode || p.mode === 'alpha' ? ' style="mask-type:alpha"' : ''}>${body}</mask>`);
    return ` mask="url(#${id})"`;
  }

  filter(L: EvaluatedLayer): string {
    const parts: string[] = [];
    let last = 'SourceGraphic', k = 0;
    const out = () => `f${++k}`;
    for (const fx of L.effects) {
      const p = fx.props as Record<string, any>;
      if (fx.type === 'fx.matte') continue;
      if (fx.type === 'fx.blur') { const o = out(); parts.push(`<feGaussianBlur in="${last}" stdDeviation="${n(p.radius)}" result="${o}"/>`); last = o; }
      else if (fx.type === 'fx.shadow') { const o = out(); parts.push(`<feDropShadow in="${last}" dx="${n(p.offset[0])}" dy="${n(p.offset[1])}" stdDeviation="${n(p.blur / 2)}" ${colorAttrs(p.color, 'flood-color')} result="${o}"/>`); last = o; }
      else if (fx.type === 'fx.glow') { for (let i = 0; i < Math.max(1, Math.round(p.strength)); i++) { const o = out(); parts.push(`<feDropShadow in="${last}" dx="0" dy="0" stdDeviation="${n(p.radius / 2)}" ${colorAttrs(p.color, 'flood-color')} result="${o}"/>`); last = o; } }
      else if (fx.type === 'fx.color') {
        const o1 = out(), o2 = out(), o3 = out();
        const b = p.brightness, c = p.contrast, ic = (1 - c) / 2;
        parts.push(`<feComponentTransfer in="${last}" result="${o1}"><feFuncR type="linear" slope="${n(b * c)}" intercept="${n(ic)}"/><feFuncG type="linear" slope="${n(b * c)}" intercept="${n(ic)}"/><feFuncB type="linear" slope="${n(b * c)}" intercept="${n(ic)}"/></feComponentTransfer>`);
        parts.push(`<feColorMatrix in="${o1}" type="saturate" values="${n(p.saturation)}" result="${o2}"/>`);
        parts.push(`<feColorMatrix in="${o2}" type="hueRotate" values="${n(p.hue)}" result="${o3}"/>`);
        last = o3;
      } else if (fx.type === 'fx.tint') {
        const o1 = out(), o2 = out(), o3 = out();
        parts.push(`<feFlood ${colorAttrs(p.color, 'flood-color')} result="${o1}"/>`, `<feComposite in="${o1}" in2="${last}" operator="in" result="${o2}"/>`);
        parts.push(`<feComposite in="${o2}" in2="${last}" operator="arithmetic" k2="${n(p.amount)}" k3="${n(1 - p.amount)}" result="${o3}"/>`);
        last = o3;
      } else this.warn(`effect ${fx.type}: left out of the SVG`);
    }
    if (!parts.length) return '';
    const id = this.id('fx');
    this.defs.push(`<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%" color-interpolation-filters="sRGB">${parts.join('')}</filter>`);
    return ` filter="url(#${id})"`;
  }

  layer(L: EvaluatedLayer, compId: string, t: number, asMatte = false): string {
    if (L.transform.opacity <= 0) return '';
    if (isTilted(L.transform) || L.effects.some((e) => e.type === 'fx.pin')) this.warn(`"${L.layer.name ?? L.id}" is turned or pinned in perspective: drawn flat in SVG`);
    let clip = '';
    if (L.clip) {
      const id = this.id('c');
      // the clip's own transform on the clipPath: a clipPath holds shapes, a group inside it would clip everything away
      this.defs.push(`<clipPath id="${id}" transform="${matrix(L.clip.transform)}">${this.drawing(L.clip, compId, t)}</clipPath>`);
      clip = ` clip-path="url(#${id})"`;
    }
    const style = L.layer.blend && BLEND[L.layer.blend] ? ` style="mix-blend-mode:${BLEND[L.layer.blend]}"` : '';
    if (L.layer.blend && L.layer.blend !== 'normal' && !BLEND[L.layer.blend]) this.warn(`"${L.layer.name ?? L.id}": blend mode ${L.layer.blend} has no SVG equivalent, drawn normally`);
    const op = L.transform.opacity < 1 ? ` opacity="${n(L.transform.opacity)}"` : '';
    const inner = `<g transform="${matrix(L.transform)}">${this.content(L, compId, t)}${L.node.shapeChildren ? '' : L.children.map((c) => this.layer(c, compId, t)).join('')}</g>`;
    const name = esc(L.layer.name ?? L.id);
    // a matte's own copy carries no id: the layer may be drawn as itself elsewhere
    const mask = asMatte ? '' : this.matte(L, compId, t);
    return `<g${asMatte ? '' : ` id="${esc(L.id)}"`} data-name="${name}"${clip}${op}${style}${mask}${this.filter(L)}>${inner}</g>`;
  }

  composition(compId: string, t: number, root: boolean): string {
    const f = this.ev.frame(t, compId);
    const c = f.comp;
    const bg = f.background ? `<rect width="${c.width}" height="${c.height}" ${colorAttrs(f.background, 'fill')}/>` : '';
    if (root && f.motionBlur.samples > 1) this.warn('motion blur: not shown in a vector image');
    if (root && f.effects.length) this.warn('finishing effects (grain, glow, vignette): not shown in SVG');
    // through the composition's camera: each root layer moved and scaled by its depth, as the renderer places it
    const cam = f.camera;
    if (!cam) return bg + f.layers.map((L) => this.layer(L, compId, t)).join('');
    return bg + f.layers.map((L) => {
      const placed = L.node.composes === 'adjust' ? L : cameraPlace(L, cam, c.width, c.height);
      if (!placed) return '';
      // the camera's depth of field: a blur by the layer's distance to the focus, over its finished picture, as the renderer blurs it
      const blur = cam.blur > 0 ? (cam.blur * Math.abs((L.transform.depth ?? 0) - cam.focus)) / 1000 : 0;
      const out = this.layer(placed, compId, t);
      if (blur <= 0.25 || !out) return out;
      const id = this.id('db');
      this.defs.push(`<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${n(blur)}"/></filter>`);
      return `<g filter="url(#${id})">${out}</g>`;
    }).join('');
  }
}

/** one frame of a composition as an SVG document */
export function toSvg(doc: TrammeDoc, registry: Registry, t: number, opts: SvgOptions = {}): { svg: string; warnings: string[] } {
  const compId = opts.compId ?? doc.root;
  const c = doc.compositions[compId];
  const w = new SvgWriter(doc, registry, opts);
  const body = w.composition(compId, t, true);
  return { svg: svgDocument(w, c.width, c.height, body), warnings: w.warnings };
}

/** the SVG document around a writer's body: its fonts embedded, its defs, and a style sheet of its own (`css`: an animated SVG's keyframes) */
export function svgDocument(w: SvgWriter, width: number, height: number, body: string, css = ''): string {
  const fonts = [...w.fonts].map((id) => {
    const a = w.doc.assets[id], file = w.opts.readAsset?.(id);
    if (!file) return '';
    return `@font-face{font-family:"${esc(a.family || id)}";src:url(data:${file.mime};base64,${b64(file.data)});font-weight:${a.weight || '400'};font-style:${a.style || 'normal'};}`;
  }).join('');
  const style = fonts + css;
  const defs = `${style ? `<style>${style}</style>` : ''}${w.defs.join('')}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>\n`;
}

/** a centred rectangle's outline as the preview and Lottie run it: from the right side under the top right corner, clockwise */
function rectOutline(w: number, h: number, r: number): string {
  const x0 = -w / 2, x1 = w / 2, y0 = -h / 2, y1 = h / 2;
  const arc = (x: number, y: number) => (r > 0 ? `A${n(r)},${n(r)} 0 0 1 ${n(x)},${n(y)}` : '');
  return `M${n(x1)},${n(y0 + r)}L${n(x1)},${n(y1 - r)}${arc(x1 - r, y1)}L${n(x0 + r)},${n(y1)}${arc(x0, y1 - r)}L${n(x0)},${n(y0 + r)}${arc(x0 + r, y0)}L${n(x1 - r)},${n(y0)}${arc(x1, y0 + r)}Z`;
}

/** SVG has no conic gradient (plan J9.1): a pattern of 180 thin wedges round its centre, each the colour its middle has, mixed as the preview mixes */
function conicPattern(id: string, p: Extract<Paint, { type: 'conic' }>): string {
  const N = 180, R = 1e4, [cx, cy] = p.center, sorted = [...p.stops].sort((a, b) => a[0] - b[0]);
  const colourAt = (u: number): string => {
    if (u <= sorted[0][0]) return sorted[0][1];
    for (let k = 0; k < sorted.length - 1; k++) {
      const [o0, c0] = sorted[k], [o1, c1] = sorted[k + 1];
      if (u <= o1) return mixColor(c0, c1, o1 > o0 ? (u - o0) / (o1 - o0) : 0, p.space ?? 'srgb', true);
    }
    return sorted[sorted.length - 1][1];
  };
  const at = (a: number) => { const r = ((p.angle - 90 + a) * Math.PI) / 180; return `${n(cx + Math.cos(r) * R)} ${n(cy + Math.sin(r) * R)}`; };
  const wedges = Array.from({ length: N }, (_, k) => {
    // a hair wider than its share, so no seam shows between two
    const a0 = (k * 360) / N, a1 = ((k + 1) * 360) / N + 0.2;
    return `<path d="M${n(cx)} ${n(cy)}L${at(a0)}L${at(a1)}Z" ${colorAttrs(colourAt((k + 0.5) / N), 'fill')}/>`;
  }).join('');
  return `<pattern id="${id}" patternUnits="userSpaceOnUse" x="${n(cx - R)}" y="${n(cy - R)}" width="${2 * R}" height="${2 * R}"><g transform="translate(${n(R - cx)} ${n(R - cy)})">${wedges}</g></pattern>`;
}

/** SVG has no mesh gradient (plan J9.2): a pattern of 24 × 24 tiny squares over its box, each the colour its middle has */
function meshPattern(id: string, p: Extract<Paint, { type: 'mesh' }>): string {
  const N = 24, [x, y, w, h] = p.box, cw = w / N, ch = h / N;
  const cells: string[] = [];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    // a hair larger than its share, so no seam shows between two
    cells.push(`<rect x="${n(x + c * cw)}" y="${n(y + r * ch)}" width="${n(cw + 0.5)}" height="${n(ch + 0.5)}" ${colorAttrs(meshColorAt(p, (c + 0.5) / N, (r + 0.5) / N), 'fill')}/>`);
  }
  // one tile far larger than the box, so nothing repeats: beyond the box, empty, as in the preview
  const M = 1e4;
  return `<pattern id="${id}" patternUnits="userSpaceOnUse" x="${n(x - M)}" y="${n(y - M)}" width="${n(w + 2 * M)}" height="${n(h + 2 * M)}"><g transform="translate(${n(M - x)} ${n(M - y)})">${cells.join('')}</g></pattern>`;
}

export { parsePathData, readSvg, type SvgItem, type SvgRead, type SvgShape } from './svg-read.ts';
