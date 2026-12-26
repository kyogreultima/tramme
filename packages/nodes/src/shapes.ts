// Vector shapes. Rectangles and ellipses are centred on the layer origin, so
// scale and rotation act around their centre with the default anchor. Their
// trim (start, end, offset, fractions of the outline's length) draws the
// stroke by a window of the path — a stroke that draws itself, chases itself
// around the shape; the fill stays whole.

import type { NodeType, Paint, PathValue, PropSchema, StrokeStyleProps, Vec2 } from '@tramme/core';
import { ARROW_HEADS, CORNER_STYLES, cornersAsked, drawnPathOf, ellipseOutline, isTrimmed, pathBounds, pathLength, rectCornersOutline, type ArrowHead, type CornerProps } from '@tramme/core';
import type { TrimProps } from '@tramme/core';
import { fillStroke, keptStrokes, oneCoat, reachWidth, STROKE_STYLE, toPath2D } from './paint.ts';

/** a centred box grown by the stroke's half width (times `corner` for mitred corners) */
function inked(p: PaintProps & { size: Vec2 }, corner = 1) {
  const [w, h] = [Math.abs(p.size[0]), Math.abs(p.size[1])], m = p.stroke && p.strokeWidth > 0 ? (reachWidth(p) / 2) * corner : 0;
  return { x: -w / 2 - m, y: -h / 2 - m, w: w + 2 * m, h: h + 2 * m };
}

const PAINT: PropSchema = {
  fill: { type: 'paint', default: '#FFFFFF', label: 'Fill', group: 'Appearance', nullable: true },
  stroke: { type: 'paint', default: null, label: 'Stroke', group: 'Appearance', nullable: true },
  strokeWidth: { type: 'number', default: 2, label: 'Thickness', group: 'Appearance', min: 0, unit: 'px' },
  ...STROKE_STYLE,
};
interface PaintProps extends StrokeStyleProps { fill: Paint; stroke: Paint; strokeWidth: number }

const TRIM: PropSchema = {
  trimStart: { type: 'number', default: 0, min: 0, max: 1, step: 0.01, label: 'Trim start', group: 'Trim', description: "the stroke drawn from this fraction of the outline's length; draw it on by animating this from 0, or the end from 0" },
  trimEnd: { type: 'number', default: 1, min: 0, max: 1, step: 0.01, label: 'Trim end', group: 'Trim', description: 'the stroke drawn up to this fraction; under the start, the two swap (as in Lottie)' },
  trimOffset: { type: 'number', default: 0, min: 0, max: 1, step: 0.01, label: 'Trim offset', group: 'Trim', description: 'shifts the window along the outline; keyframed, a run chases itself around the shape' },
};


interface RectProps extends PaintProps, TrimProps, CornerProps { size: Vec2; radius: number }
export const rect: NodeType<RectProps> = {
  type: 'shape.rect', title: 'Rectangle', category: 'Shapes',
  flat: oneCoat,
  props: {
    size: { type: 'vec2', default: [200, 200], label: 'Size', unit: 'px' },
    radius: { type: 'number', default: 0, label: 'Corner radius', min: 0, unit: 'px' },
    // each corner its own radius, in px or as a share, and its style (plan J2): unset, a corner takes the radius
    radiusTopLeft: { type: 'number', default: null, nullable: true, min: 0, label: 'Top left', group: 'Corners', description: 'this corner\'s radius; empty, it takes the corner radius' },
    radiusTopRight: { type: 'number', default: null, nullable: true, min: 0, label: 'Top right', group: 'Corners', description: 'this corner\'s radius; empty, it takes the corner radius' },
    radiusBottomRight: { type: 'number', default: null, nullable: true, min: 0, label: 'Bottom right', group: 'Corners', description: 'this corner\'s radius; empty, it takes the corner radius' },
    radiusBottomLeft: { type: 'number', default: null, nullable: true, min: 0, label: 'Bottom left', group: 'Corners', description: 'this corner\'s radius; empty, it takes the corner radius' },
    cornerStyle: { type: 'enum', default: 'round', options: CORNER_STYLES, label: 'Corners', group: 'Corners', description: 'round; smooth, a continuous corner that eases in (a squircle); inverted, turned into the shape; bevel, cut straight; notch, cut square' },
    radiusUnit: { type: 'enum', default: 'px', options: ['px', '%'], label: 'Radius in', group: 'Corners', description: '%: a share of half the shorter side, so 100 makes a pill at any size' },
    ...PAINT,
    ...TRIM,
  },
  // the outline starts where Lottie's rectangle does (the right side, under the top right corner) and runs
  // clockwise, so a trim draws the same stretch in the preview and in the exports
  path(props) {
    if (cornersAsked(props)) return toPath2D(rectCornersOutline(props));
    const { size: [w, h], radius } = props;
    const p = new Path2D();
    const aw = Math.abs(w), ah = Math.abs(h); // centred: a negative size draws the same box
    const r = Math.max(0, Math.min(radius, aw / 2, ah / 2));
    const x0 = -aw / 2, x1 = aw / 2, y0 = -ah / 2, y1 = ah / 2;
    p.moveTo(x1, y0 + r);
    p.lineTo(x1, y1 - r);
    if (r > 0) p.arc(x1 - r, y1 - r, r, 0, Math.PI / 2);
    p.lineTo(x0 + r, y1);
    if (r > 0) p.arc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI);
    p.lineTo(x0, y0 + r);
    if (r > 0) p.arc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5);
    p.lineTo(x1 - r, y0);
    if (r > 0) p.arc(x1 - r, y0 + r, r, Math.PI * 1.5, Math.PI * 2);
    p.closePath();
    return p;
  },
  bounds: ({ size: [w, h] }) => ({ x: -w / 2, y: -h / 2, w, h }),
  // its stroke's half all round; a square corner's mitre reaches √2 times that
  inkBounds: (p) => inked(p, Math.SQRT2),
  // the corner radius, dragged along the top edge from the corner
  handles: (p) => {
    const { size: [w, h] } = p, most = Math.min(Math.abs(w), Math.abs(h)) / 2;
    const r = Math.min(p.radiusUnit === '%' ? (p.radius / 100) * most : p.radius, most);
    return [{ prop: 'radius', kind: 'distance', at: [w / 2 - r, -h / 2], from: [w / 2, -h / 2], ...(p.radiusUnit === '%' ? { factor: 100 / Math.max(1, most) } : {}) }];
  },
  render: { canvas2d(ctx, props, host) { const p = keptStrokes(props, host); fillStroke(ctx, rect.path!(p, host)!, p, trimStrokeOf(p, () => rectLength(p)), () => rectLength(p), () => rectCornersOutline(p)); } },
};

/** the outline's length of a rounded rectangle, exactly */
function rectLength(props: RectProps): number {
  if (cornersAsked(props)) return pathLength(rectCornersOutline(props));
  const { size: [w, h], radius } = props;
  const r = Math.min(radius, Math.abs(w) / 2, Math.abs(h) / 2);
  if (!(r > 0)) return 2 * (Math.abs(w) + Math.abs(h));
  return 2 * (Math.abs(w) - 2 * r) + 2 * (Math.abs(h) - 2 * r) + 2 * Math.PI * r;
}

interface EllipseProps extends PaintProps, TrimProps { size: Vec2 }
export const ellipse: NodeType<EllipseProps> = {
  type: 'shape.ellipse', title: 'Ellipse', category: 'Shapes',
  flat: oneCoat,
  props: {
    size: { type: 'vec2', default: [200, 200], label: 'Size', unit: 'px' },
    ...PAINT,
    ...TRIM,
  },
  path({ size: [w, h] }) {
    // from the top, clockwise, as Lottie's ellipse: a trim draws the same stretch in the preview and the exports
    const p = new Path2D();
    p.ellipse(0, 0, Math.abs(w) / 2, Math.abs(h) / 2, 0, -Math.PI / 2, Math.PI * 1.5);
    p.closePath();
    return p;
  },
  bounds: ({ size: [w, h] }) => ({ x: -w / 2, y: -h / 2, w, h }),
  inkBounds: (p) => inked(p),
  render: { canvas2d(ctx, props, host) { const p = keptStrokes(props, host); fillStroke(ctx, ellipse.path!(p, host)!, p, trimStrokeOf(p, () => ellipseLength(p)), () => ellipseLength(p), () => ellipseOutline(p.size)); } },
};

/** the outline's length of an ellipse, by Ramanujan's approximation */
function ellipseLength({ size: [w, h] }: EllipseProps): number {
  const a = Math.abs(w) / 2, b = Math.abs(h) / 2;
  if (!(a > 0 && b > 0)) return 0;
  const q = (a - b) / (a + b);
  return Math.PI * (a + b) * (1 + (3 * q * q) / (10 + Math.sqrt(4 - 3 * q * q)));
}

interface PathProps extends PaintProps, TrimProps { path: PathValue; lineCap: CanvasLineCap; lineJoin: CanvasLineJoin; corner: number; startHead: ArrowHead; endHead: ArrowHead; headSize: number }
export const path: NodeType<PathProps> = {
  type: 'shape.path', title: 'Path', category: 'Shapes',
  flat: oneCoat,
  props: {
    path: { type: 'path', default: { v: [[-100, -100], [100, -100], [100, 100], [-100, 100]], closed: true }, label: 'Path' },
    ...PAINT,
    lineCap: { type: 'enum', default: 'butt', options: ['butt', 'round', 'square'], label: 'Caps', group: 'Appearance' },
    lineJoin: { type: 'enum', default: 'miter', options: ['miter', 'round', 'bevel'], label: 'Joins', group: 'Appearance' },
    corner: { type: 'number', default: 0, min: 0, label: 'Round corners', unit: 'px', description: 'its sharp points rounded by this radius' },
    // heads at its ends, the arrow's (plan J3.2): an open path only
    startHead: { type: 'enum', default: 'none', options: ARROW_HEADS, label: 'Start head', group: 'Ends' },
    endHead: { type: 'enum', default: 'none', options: ARROW_HEADS, label: 'End head', group: 'Ends' },
    headSize: { type: 'number', default: 24, min: 0, label: 'Head size', group: 'Ends', unit: 'px' },
    ...TRIM,
  },
  path: (p) => toPath2D(drawnPath(p)),
  // its curves' extrema, its stroke's half width, caps and mitred tips: everything it draws
  bounds: (p) => pathBounds(drawnPath(p), p.stroke ? { width: reachWidth(p), join: p.lineJoin, cap: p.lineCap } : undefined),
  // the box already holds its stroke, caps and mitred tips
  inkBounds: (p) => path.bounds!(p, undefined as never),
  render: {
    canvas2d(ctx, props, host) {
      const p = keptStrokes(props, host);
      ctx.lineCap = p.lineCap; ctx.lineJoin = p.lineJoin;
      const drawn = drawnPath(p);
      fillStroke(ctx, toPath2D(drawn), p, trimStrokeOf(p, () => pathLength(drawn)), () => pathLength(drawn), () => drawn);
    },
  },
};

/** a path as it is drawn: its sharp points rounded by its corner radius (plan J2) */
const drawnPath = (p: PathProps): PathValue => drawnPathOf(p);

/** the trim handed to fillStroke when the shape is trimmed (its length measured only then), undefined when the whole stroke shows */
function trimStrokeOf(p: TrimProps, total: () => number): (TrimProps & { total: number }) | undefined {
  return isTrimmed(p) ? { trimStart: p.trimStart, trimEnd: p.trimEnd, trimOffset: p.trimOffset, total: total() } : undefined;
}
