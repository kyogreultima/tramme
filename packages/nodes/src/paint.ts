// Fills and strokes for Canvas2D: a colour string or a gradient in the
// layer's local space (pixels), and Lottie-style paths.

import type { Host, Paint, PathValue, PropSchema, StrokeStyleProps } from '@tramme/core';
import { alongPieces, frameImage, meshColorAt, paintAssetOf, paintBox, taperedStroke, WIDTH_PROFILES, dashRuns, isDashed, mixColor, parseColor, type MeshPaint, pathD, pathLength, runsDash, trimRuns, type ColorSpace } from '@tramme/core';
import type { TrimProps } from '@tramme/core';

/** how many stops at most between two of a gradient's, mixed in its colour space: the canvas then only joins near colours in sRGB (plan B23) */
const BETWEEN = 8;

/**
 * A gradient's stops as the canvas lays them: as they are in sRGB (the canvas mixes there); in OKLab
 * or OKLCh, up to eight more between each two, mixed in that space, so blue to yellow stays coloured in the
 * middle instead of going through grey.
 */
export function gradientStops(stops: [number, string][], space: ColorSpace = 'srgb'): [number, string][] {
  if (space === 'srgb' || stops.length < 2) return stops;
  const sorted = [...stops].sort((x, y) => x[0] - y[0]), out: [number, string][] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const [o0, c0] = sorted[i], [o1, c1] = sorted[i + 1];
    // the canvas keeps a stop's colour in whole steps and dithers between stops: each part between two
    // stops spans two steps at least, or near colours would sit flat between equal stops (bands)
    const A = parseColor(c0), B = parseColor(c1), steps = Math.max(...[0, 1, 2].map((j) => Math.abs(A[j] - B[j])), Math.abs(A[3] - B[3]) * 255);
    const n = Math.max(0, Math.min(BETWEEN, Math.floor(steps / 2) - 1));
    for (let k = 0; k < n + 1; k++) out.push([o0 + ((o1 - o0) * k) / (n + 1), mixColor(c0, c1, k / (n + 1), space, true)]);
  }
  out.push(sorted[sorted.length - 1]);
  return out;
}

/** a mesh gradient's picture (plan J9.2): small, each pixel its colour, kept by its settings; drawn stretched over its box */
const MESH_PX = 96, meshPictures = new Map<string, OffscreenCanvas>();
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** a mixed colour's channels, read without keeping it (thousands per mesh picture: parseColor would keep each) */
const channels = (css: string): [number, number, number, number] => {
  const m = /^rgba?\(([\d.]+),([\d.]+),([\d.]+)(?:,([\d.]+))?\)$/.exec(css);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])] : parseColor(css);
};
function meshPicture(p: MeshPaint): OffscreenCanvas | null {
  if (typeof OffscreenCanvas === 'undefined') return null;
  const key = JSON.stringify([p.columns, p.rows, p.colors, p.space]);
  let pic = meshPictures.get(key);
  if (pic) return pic;
  pic = new OffscreenCanvas(MESH_PX, MESH_PX);
  const g = pic.getContext('2d')!, img = g.createImageData(MESH_PX, MESH_PX);
  // dithered (plan J9.4): under a step of 8-bit colour, shifted in a 4 × 4 pattern, so a soft mesh shows no bands,
  // as the browser does for its own gradients
  for (let y = 0; y < MESH_PX; y++) for (let x = 0; x < MESH_PX; x++) {
    const [r, gr, b, a] = channels(meshColorAt(p, x / (MESH_PX - 1), y / (MESH_PX - 1))), k = (y * MESH_PX + x) * 4, d = BAYER[(y % 4) * 4 + (x % 4)] / 16 - 0.47;
    img.data[k] = Math.round(r + d); img.data[k + 1] = Math.round(gr + d); img.data[k + 2] = Math.round(b + d); img.data[k + 3] = Math.round(a * 255);
  }
  g.putImageData(img, 0, 0);
  if (meshPictures.size > 64) meshPictures.delete(meshPictures.keys().next().value!);
  meshPictures.set(key, pic);
  return pic;
}

const PATTERN_MODE = { both: 'repeat', across: 'repeat-x', down: 'repeat-y', none: 'no-repeat' } as const;

export function canvasPaint(ctx: CanvasRenderingContext2D, paint: Paint): string | CanvasGradient | CanvasPattern | null {
  if (paint === null || paint === undefined) return null;
  if (typeof paint === 'string') return paint;
  // an image framed in the layer's box (plan J10)
  if (paint.type === 'image') {
    const img = paintAssetOf<CanvasImageSource & { width: number; height: number; naturalWidth?: number; naturalHeight?: number }>(paint.asset), b = paintBox();
    const iw = img ? img.naturalWidth || img.width : 0, ih = img ? img.naturalHeight || img.height : 0;
    const pat = img && b && iw && ih ? ctx.createPattern(img, 'no-repeat') : null;
    if (!pat || !b) return null;
    const f = frameImage(iw, ih, b, paint.fit, paint.focus);
    pat.setTransform(new DOMMatrix([f.sx, 0, 0, f.sy, f.x, f.y]));
    return pat;
  }
  if (paint.type === 'pattern') {
    const img = paintAssetOf<CanvasImageSource>(paint.asset);
    const pat = img && ctx.createPattern(img, PATTERN_MODE[paint.repeat ?? 'both']);
    if (!pat) return null;
    pat.setTransform(new DOMMatrix([paint.scale, 0, 0, paint.scale, paint.offset[0], paint.offset[1]]));
    return pat;
  }
  if (paint.type === 'mesh') {
    const pic = meshPicture(paint), pat = pic && ctx.createPattern(pic, 'no-repeat');
    if (!pat) return paint.colors[0] ?? null;
    const [x, y, w, h] = paint.box;
    // the picture's pixel centres on the box's edges
    pat.setTransform(new DOMMatrix([w / (MESH_PX - 1), 0, 0, h / (MESH_PX - 1), x - (0.5 * w) / (MESH_PX - 1), y - (0.5 * h) / (MESH_PX - 1)]));
    return pat;
  }
  const g = paint.type === 'linear'
    ? ctx.createLinearGradient(paint.from[0], paint.from[1], paint.to[0], paint.to[1])
    // a conic gradient's angle from straight up (the canvas starts at 3 o'clock), clockwise (plan J9.1)
    : paint.type === 'conic' ? ctx.createConicGradient(((paint.angle - 90) * Math.PI) / 180, paint.center[0], paint.center[1])
    : ctx.createRadialGradient(paint.center[0], paint.center[1], 0, paint.center[0], paint.center[1], paint.radius);
  for (const [offset, color] of gradientStops(paint.stops, paint.space)) g.addColorStop(Math.min(1, Math.max(0, offset)), color);
  return g;
}

/** a rounded rectangle as the current path, its radius kept within its size */
export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, h / 2, w / 2));
}

/** fill then stroke a path with the node's paint props; a trim draws only the window's part of the stroke */
/** a fill or a stroke, not both: one coat of paint (NodeType.flat) */
export const oneCoat = (p: { fill: Paint; stroke: Paint; strokeWidth: number }): boolean => !p.fill || !p.stroke || !(p.strokeWidth > 0);

/** a stroke's dashes and where it is drawn, for every shape (plan J3.1) */
export const STROKE_STYLE: PropSchema = {
  dash: { type: 'number', default: 0, min: 0, label: 'Dashes', group: 'Appearance', unit: 'px', description: 'each dash this long; 0 draws the stroke whole' },
  dashGap: { type: 'number', default: 10, min: 0, label: 'Gap between dashes', group: 'Appearance', unit: 'px' },
  dashOffset: { type: 'number', default: 0, label: 'Dash offset', group: 'Appearance', unit: 'px', description: 'moves the dashes along; keyframed, they march round the shape' },
  strokeAlign: { type: 'enum', default: 'center', options: ['center', 'inside', 'outside'], label: 'Stroke position', group: 'Appearance', description: 'on the outline, inside it or outside it (an open line draws it on the outline)' },
  // a second stroke round the first, and a gradient along the stroke (plan J3.2)
  stroke2: { type: 'paint', default: null, nullable: true, label: 'Second stroke', group: 'Appearance', description: 'a stroke round the first, behind the shape' },
  stroke2Width: { type: 'number', default: 6, min: 0, label: 'Second stroke thickness', group: 'Appearance', unit: 'px', description: 'how far it reaches beyond the first stroke, on each side' },
  strokeAlong: { type: 'bool', default: false, label: 'Gradient along the stroke', group: 'Appearance', description: 'a gradient stroke runs from its first colour at the start of the outline to its last at the end' },
  // a width that changes along the stroke, and a width kept when the layer grows (plan J3.3)
  widthProfile: { type: 'enum', default: 'even', options: WIDTH_PROFILES, label: 'Stroke width along', group: 'Appearance', description: 'even, or thin at the start, at the end, at both ends or in the middle' },
  widthMin: { type: 'number', default: 0.1, min: 0, max: 1, step: 0.01, label: 'Thinnest', group: 'Appearance', description: 'the thinnest part of a stroke whose width changes, as a share of its thickness' },
  strokeFixed: { type: 'bool', default: false, label: 'Keep the stroke\'s thickness', group: 'Appearance', description: 'the stroke keeps its thickness when the layer is scaled' },
};

/** a shape's props with its strokes made as thick as asked whatever the layer's own scale, when it keeps them (plan J3.3) */
export function keptStrokes<P extends { strokeWidth: number } & StrokeStyleProps>(p: P, host?: Host): P {
  if (!p.strokeFixed || !host?.layer || !host.layerId) return p;
  const s = host.layer(host.layerId)?.transform.scale;
  const k = s ? Math.sqrt(Math.abs(s[0] * s[1])) : 1;
  return k > 1e-6 && k !== 1 ? { ...p, strokeWidth: p.strokeWidth / k, stroke2Width: (p.stroke2Width ?? 0) / k } : p;
}

/** how wide a stroke reaches out of its outline, counted as a centred stroke's width: twice as far outside, not at all inside */
export const reachWidth = (p: { stroke?: Paint; strokeWidth: number } & StrokeStyleProps): number => {
  const own = p.strokeAlign === 'outside' ? p.strokeWidth * 2 : p.strokeAlign === 'inside' ? 0 : p.strokeWidth;
  return p.stroke2 && (p.stroke2Width ?? 0) > 0 ? Math.max(own, secondWidth(p)) : own;
};
/** the second stroke's whole width: the first's, and as much again on each side */
const secondWidth = (p: { stroke?: Paint; strokeWidth: number } & StrokeStyleProps) => (p.stroke && p.strokeWidth > 0 ? p.strokeWidth : 0) + 2 * (p.stroke2Width ?? 0);

export function fillStroke(ctx: CanvasRenderingContext2D, path: Path2D, p: { fill: Paint; stroke: Paint; strokeWidth: number } & StrokeStyleProps, trim?: TrimProps & { total: number }, total?: () => number, shape?: () => PathValue) {
  // the second stroke, behind the shape: round the first, on the outline
  const second = canvasPaint(ctx, p.stroke2 ?? null);
  if (second && (p.stroke2Width ?? 0) > 0) {
    ctx.strokeStyle = second; ctx.lineWidth = secondWidth(p);
    if (!(trim && strokeTrimmed(ctx, path, trim))) ctx.stroke(path);
  }
  const fill = canvasPaint(ctx, p.fill);
  if (fill) { ctx.fillStyle = fill; ctx.fill(path); }
  // a width that changes along the stroke: the stroke as a shape, filled with its paint, inside the trim and the dashes
  if (p.widthProfile && p.widthProfile !== 'even' && p.stroke && p.strokeWidth > 0 && shape) {
    const pv = shape(), runs = trim ? trimRuns(trim) : null, L = trim?.total ?? total?.() ?? pathLength(pv);
    const kept = isDashed(p) ? dashRuns(L, p.dash!, p.dashGap ?? p.dash!, p.dashOffset ?? 0, runs) : runs;
    const body = kept && !kept.length ? null : taperedStroke(pv, p.strokeWidth, p.widthProfile, p.widthMin ?? 0.1, kept);
    const paint = canvasPaint(ctx, p.stroke);
    if (body && paint) { ctx.fillStyle = paint; ctx.fill(toPath2D(body)); }
    return;
  }
  // a gradient along the stroke: short pieces each of its colour, inside the trim and the dashes
  if (p.strokeAlong && p.stroke && typeof p.stroke === 'object' && 'stops' in p.stroke && p.strokeWidth > 0 && shape) {
    const pv = shape(), runs = trim ? trimRuns(trim) : null, L = trim?.total ?? total?.() ?? pathLength(pv);
    const kept = isDashed(p) ? dashRuns(L, p.dash!, p.dashGap ?? p.dash!, p.dashOffset ?? 0, runs) : runs;
    ctx.lineWidth = p.strokeWidth;
    const cap = ctx.lineCap; ctx.lineCap = cap === 'butt' ? 'round' : cap;
    for (const piece of alongPieces(pv, p.stroke.stops, kept, p.stroke.space)) {
      ctx.strokeStyle = piece.color; ctx.beginPath(); ctx.moveTo(...piece.a); ctx.lineTo(...piece.b); ctx.stroke();
    }
    ctx.lineCap = cap;
    return;
  }
  const stroke = canvasPaint(ctx, p.stroke);
  if (stroke && p.strokeWidth > 0) {
    ctx.strokeStyle = stroke;
    // inside or outside (plan J3.1): twice as wide, half of it cut away by the shape
    const align = p.strokeAlign ?? 'center';
    ctx.lineWidth = align === 'center' ? p.strokeWidth : p.strokeWidth * 2;
    if (align !== 'center') {
      ctx.save();
      if (align === 'inside') ctx.clip(path);
      else { const out = new Path2D(); out.rect(-1e6, -1e6, 2e6, 2e6); out.addPath(path); ctx.clip(out, 'evenodd'); }
    }
    if (isDashed(p)) strokeDashed(ctx, path, p, trim, total);
    else if (!(trim && strokeTrimmed(ctx, path, trim))) ctx.stroke(path); // trimmed: stroked inside, the dash set and reset there
    if (align !== 'center') ctx.restore();
  }
}

/** a dashed stroke (plan J3.1): the canvas's own dashes, or, trimmed, the dashes inside the trim spelled out */
function strokeDashed(ctx: CanvasRenderingContext2D, path: Path2D, p: StrokeStyleProps, trim?: TrimProps & { total: number }, total?: () => number) {
  const prevDash = ctx.getLineDash(), prevOffset = ctx.lineDashOffset;
  const runs = trim ? trimRuns(trim) : null;
  const L = trim?.total ?? (runs ? total?.() : undefined);
  const spelled = runs && L ? dashRuns(L, p.dash!, p.dashGap ?? p.dash!, p.dashOffset ?? 0, runs) : null;
  if (runs && !runs.length) return;
  if (spelled && L) { ctx.setLineDash(runsDash(spelled).map((x) => x * L)); ctx.lineDashOffset = 0; }
  else { ctx.setLineDash([p.dash!, Math.max(0, p.dashGap ?? p.dash!)]); ctx.lineDashOffset = -(p.dashOffset ?? 0); }
  ctx.stroke(path);
  ctx.setLineDash(prevDash);
  ctx.lineDashOffset = prevOffset;
}

// ── trim: the stroke that draws itself ───────────────────────
// (isTrimmed and trimRuns live in @tramme/core, shared with the SVG export)

/** stroke only the trimmed window: a dash over the whole length, offset to it. Returns false when nothing is trimmed (a plain stroke, left to the caller). */
export function strokeTrimmed(ctx: CanvasRenderingContext2D, path: Path2D, t: TrimProps & { total: number }): boolean {
  const runs = trimRuns(t);
  if (!runs) return false;
  const L = t.total;
  if (!runs.length || !(L > 0)) return true; // nothing shows (or the path has no length to show)
  const prevDash = ctx.getLineDash(), prevOffset = ctx.lineDashOffset;
  // L is measured on the flattened path, a little shorter than the curve the canvas strokes: the pattern
  // never starts again before the true end (a long last gap), and a run that reaches the end runs past it
  if (runs.length === 1) {
    const [a, b] = runs[0];
    ctx.setLineDash([(b - a) * L + (b >= 1 ? L : 0), 3 * L]);
    ctx.lineDashOffset = -a * L;
  } else {
    const [a] = runs[0], [, b] = runs[1];
    // on over the head, a gap, on over the tail to the end and past it
    ctx.setLineDash([b * L, (a - b) * L, (2 - a) * L, 3 * L]);
    ctx.lineDashOffset = 0;
  }
  ctx.stroke(path);
  ctx.setLineDash(prevDash);
  ctx.lineDashOffset = prevOffset;
  return true;
}

/** Path2D of a path value, from its SVG form (pathD of @tramme/core) */
export function toPath2D(pv: PathValue): Path2D {
  return new Path2D(pathD(pv));
}
