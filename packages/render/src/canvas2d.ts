// Canvas2D backend: draws an evaluated frame, layer by layer, each in its
// local space (translate position, rotate, scale, minus anchor).
// A layer with effects is drawn alone on an offscreen canvas of the frame's
// size, its effects applied, then composited with its opacity, blend mode and
// filters. Without effects, a group's opacity multiplies into each child (no
// offscreen pass), so overlapping children of a half-transparent group show
// through each other; give the group an effect to composite it as one.
// Effects written in GLSL run on the layer's pixels through the GPU, with
// the layers their props name drawn alone beside it (mattes, displacement).
// When the environment isolates errors (the editor's preview), a layer that
// fails is drawn as a red frame and reported; the rest of the frame renders.

import { applyMat, compositePixel, drawnAs, PASS_BLENDS, withPaintAssets, cameraPlace, effectCost, HEAVY_EFFECT, DEFAULT_PERSPECTIVE, failureOf, isTransitionType, transitionEdge, transitionOther, transitionProgress, LayerError, linearToSrgb, srgbToLinear, type Mat2D, isTilted, layerMatrix, pathD, tiltPoint, type BlendMode, type Quad, type Lut3D, type EffectType, type PathValue, type EvaluatedFrame, type EvaluatedLayer, type EvaluatedTransform, type Host, type Registry } from '@tramme/core';
import { effectSteps, glChain, maxTextureSize, nodeContext, resizeNode, seedOf, warpQuad, type LayerInfo } from './gpu.ts';

const BLEND: Record<BlendMode, GlobalCompositeOperation> = {
  normal: 'source-over', multiply: 'multiply', screen: 'screen', overlay: 'overlay',
  darken: 'darken', lighten: 'lighten', add: 'lighter',
  // plan J11: the canvas's own
  'color-dodge': 'color-dodge', 'color-burn': 'color-burn', 'hard-light': 'hard-light', 'soft-light': 'soft-light', difference: 'difference',
  exclusion: 'exclusion', hue: 'hue', saturation: 'saturation', color: 'color', luminosity: 'luminosity',
  // mixed by the renderer (mixPass); laid down plainly where it cannot (a layer turned in perspective)
  subtract: 'source-over', divide: 'source-over', 'linear-light': 'source-over', 'vivid-light': 'source-over', 'pin-light': 'source-over', dissolve: 'source-over',
};

/**
 * A layer drawn apart (`src`) laid over the frame with a mode the canvas cannot do (plan J11): the frame's pixels
 * under it read, each mixed with the layer's by compositePixel at the frame's current opacity, and written back.
 * Coordinates in the canvas's own pixels; `seed` gives a dissolving layer its own grain.
 */
function mixPass(ctx: CanvasRenderingContext2D, src: CanvasRenderingContext2D, sx: number, sy: number, dx: number, dy: number, w: number, h: number, mode: BlendMode, seed: number) {
  const x0 = Math.max(0, Math.floor(dx)), y0 = Math.max(0, Math.floor(dy));
  const x1 = Math.min(ctx.canvas.width, Math.ceil(dx + w)), y1 = Math.min(ctx.canvas.height, Math.ceil(dy + h));
  if (x1 <= x0 || y1 <= y0) return;
  const W = x1 - x0, H = y1 - y0, under = ctx.getImageData(x0, y0, W, H), over = src.getImageData(Math.round(sx + x0 - dx), Math.round(sy + y0 - dy), W, H);
  const a = ctx.globalAlpha, u = under.data, o = over.data;
  for (let k = 0, n = W * H; k < n; k++) {
    const i = k * 4;
    if (o[i + 3] === 0) continue;
    const px = compositePixel(mode, o.subarray(i, i + 4), u.subarray(i, i + 4), a, x0 + (k % W), y0 + Math.floor(k / W), seed);
    u[i] = px[0]; u[i + 1] = px[1]; u[i + 2] = px[2]; u[i + 3] = px[3];
  }
  ctx.putImageData(under, x0, y0);
}
const passBlend = (L: EvaluatedLayer) => !!L.layer.blend && PASS_BLENDS.has(L.layer.blend);


export const localMatrix = (tr: EvaluatedTransform): DOMMatrix => new DOMMatrix(layerMatrix(tr));

export type HostFactory = (layerId: string) => Host;

/**
 * How a layer moves across the shutter, for the fast motion blur: the
 * transforms that carry it from where it is at the frame's instant to where
 * it is at each edge (`edges`, in its parent's space: before, after), or,
 * when its content itself changes meanwhile (a size, a path, a simulation),
 * the layer evaluated at each sub-frame (`frames`), drawn and averaged.
 */
export type LayerMotion = { edges: [Mat2D, Mat2D] } | { frames: EvaluatedLayer[] };

export { cameraPlace };

/**
 * A 2D context's options. Deep: its pixels kept as half floats (Chrome's
 * colorType 'float16'), so a gradient or a fade keeps more than 256 steps
 * until the compositor, which takes it into a texture of half floats
 * (Compositor's deep); where the browser does not know the option, the canvas
 * stays at 8 bits.
 */
export const canvasOptions = (cpu: boolean, deep = false): CanvasRenderingContext2DSettings =>
  ({ alpha: true, willReadFrequently: cpu, ...(deep ? { colorType: 'float16' } : {}) }) as CanvasRenderingContext2DSettings;

/** offscreen canvases for layer effects, reused from frame to frame */
export class CanvasPool {
  private free: HTMLCanvasElement[] = [];
  private cpu: boolean;
  private maxFree: number;
  private deep: boolean;
  /** deep: canvases at half-float precision (deepCanvas), for exports at more than 8 bits */
  constructor(cpu = true, maxFree = Infinity, deep = false) { this.cpu = cpu; this.maxFree = maxFree; this.deep = deep; }
  /** the canvas class a pool builds (a worker builds OffscreenCanvases) */
  protected make(): HTMLCanvasElement { return document.createElement('canvas'); }
  get(w: number, h: number): CanvasRenderingContext2D {
    const c = this.free.pop() ?? this.make();
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const ctx = c.getContext('2d', canvasOptions(this.cpu, this.deep))!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
    ctx.clearRect(0, 0, w, h);
    return ctx;
  }
  release(ctx: CanvasRenderingContext2D) {
    if (this.free.length < this.maxFree) this.free.push(ctx.canvas);
    else { ctx.canvas.width = 0; ctx.canvas.height = 0; }
  }
}

export interface DrawEnv {
  host: HostFactory;
  registry: Registry;
  pool: CanvasPool;
  /** canvas pixels per composition pixel (previews draw smaller); [1, 1] for exports */
  scale?: [number, number];
  /** set: a layer that fails is drawn as a red frame and reported here instead of failing the frame */
  onError?: (layerId: string, error: Error) => void;
  /** the preview: a layer waits for a setting to be chosen (a transcript, an event list), by its name (plan C6) */
  onWaiting?: (layerId: string, prop: string) => void;
  /** a layer of the composition evaluated at this instant (or at composition time `t`), even hidden (layer inputs of effects) */
  layerAt?: (layerId: string, t?: number) => EvaluatedLayer | null;
  /** the hosts at composition time `t`: a layer drawn as it was then reads its media at that time (a video's frame, plan N16.2) */
  hostAt?: (t: number) => HostFactory;
  /** a morph between two scenes drawn at p, in the incoming scene's frame (plan G9): false when it cannot be */
  morph?: (ctx: CanvasRenderingContext2D, into: EvaluatedLayer, fromId: string, p: number, links: string) => boolean;
  /** the preview while it plays: a layer with a heavy effect has its effects worked out at half size (plan H16); exports never */
  lightEffects?: boolean;
  /** the composition time of the frame (GLSL effects' uTime) */
  t?: number;
  /** the composition camera's perspective, px: the distance layers turned around x or y are seen from (1000 without a camera) */
  perspective?: number;
  /** how a layer moves across the shutter (fast motion blur) */
  motion?: (layer: EvaluatedLayer) => LayerMotion | undefined;
  /** the camera's depth of field on the root layer being drawn: a gaussian of this deviation, canvas pixels, over its finished picture */
  depthBlur?: number;
  /** false: the effects that have both a canvas filter and GLSL (blur, shadow, glow) run as GLSL, as where the canvas has no filter (tests, Safari); this browser's by default */
  canvasFilters?: boolean;
  /** drawFrame paints the composition's background under the layers (sRGB colours from the middle out, its vignette in them): a layer's blend mode then has something to blend with (scenePlate) */
  plate?: string[];
  /** the words the preview draws a layer's state with (choose a file, a folder): English when not given */
  failureLabels?: FailureLabels;
}

/** the words a layer's state is drawn with in the preview (the editor's language; English elsewhere) */
export interface FailureLabels {
  chooseFile: string; chooseFolder: string;
  /** the hint for a setting named by its label (« Choose: Transcript »), in the editor's language */
  choose?: (label: string) => string;
}
const ENGLISH_LABELS: FailureLabels = { chooseFile: 'Choose a file', chooseFolder: 'Choose a folder' };

/**
 * A layer that could not be drawn, shown in the preview where it is and as what it is (plan B19):
 * while its file comes, a discreet dashed outline; a missing file, its pictogram and name; nothing
 * chosen yet, the hint to choose; a real error, the outline in red, hatched.
 */
function drawFailure(ctx: CanvasRenderingContext2D, L: EvaluatedLayer, env: DrawEnv, error: unknown) {
  let b: { x: number; y: number; w: number; h: number } | null = null;
  try { b = drawnBounds(L, env) ?? null; } catch { b = null; }
  const state = failureOf(error);
  // a box to hold the hint when the layer has no size of its own yet
  b ??= state?.kind === 'choose' ? { x: -200, y: -90, w: 400, h: 180 } : { x: -60, y: -60, w: 120, h: 120 };
  // a pixel of the output, in the layer's space: the outline stays as thin at any zoom
  const m = ctx.getTransform(), px = 1 / Math.max(1e-6, Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)));
  ctx.save();
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
  if (state?.kind === 'loading') {
    ctx.strokeStyle = 'rgba(160,160,160,0.7)'; ctx.lineWidth = 1.5 * px; ctx.setLineDash([6 * px, 5 * px]);
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    ctx.restore();
    return;
  }
  if (state) {
    ctx.fillStyle = 'rgba(120,120,120,0.22)'; ctx.strokeStyle = 'rgba(200,200,200,0.85)'; ctx.lineWidth = 1.5 * px;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    const labels = env.failureLabels ?? ENGLISH_LABELS;
    const named = state.prop ? L.node.props[state.prop]?.label ?? state.prop : null;
    const label = state.kind === 'missing' ? (state.file ?? '').split(/[\\/]/).pop() || L.id
      : named ? (labels.choose ?? ENGLISH_LABELS.choose ?? ((x: string) => `Choose: ${x}`))(named)
        : state.what === 'folder' ? labels.chooseFolder : labels.chooseFile;
    const u = Math.min(b.w, b.h, 48 * px * 4) / 4, cx = b.x + b.w / 2, cy = b.y + b.h / 2 - u * 0.35;
    ctx.lineWidth = Math.max(1.5 * px, u / 14); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(230,230,230,0.95)';
    ctx.beginPath();
    if (state.kind === 'missing') {
      // a sheet with its corner folded, struck through
      const w = u * 0.8, h = u, x = cx - w / 2, y = cy - h / 2, f = w * 0.32;
      ctx.moveTo(x, y); ctx.lineTo(x + w - f, y); ctx.lineTo(x + w, y + f); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.closePath();
      ctx.moveTo(x + w - f, y); ctx.lineTo(x + w - f, y + f); ctx.lineTo(x + w, y + f);
      ctx.moveTo(x - w * 0.25, y + h * 1.1); ctx.lineTo(x + w * 1.25, y - h * 0.1);
    } else {
      // a plus: something to add
      ctx.moveTo(cx - u / 2, cy); ctx.lineTo(cx + u / 2, cy); ctx.moveTo(cx, cy - u / 2); ctx.lineTo(cx, cy + u / 2);
    }
    ctx.stroke();
    ctx.fillStyle = 'rgba(240,240,240,0.95)'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.font = `${Math.max(10 * px, u * 0.32)}px sans-serif`;
    ctx.fillText(label, cx, cy + u * 0.7, b.w * 0.9);
    ctx.restore();
    return;
  }
  ctx.strokeStyle = '#FF3B30'; ctx.fillStyle = 'rgba(255,59,48,0.18)'; ctx.lineWidth = 3 * px;
  ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.strokeRect(b.x, b.y, b.w, b.h);
  // hatched: diagonal stripes over the box, a stripe every 14 output pixels
  ctx.save();
  ctx.beginPath(); ctx.rect(b.x, b.y, b.w, b.h); ctx.clip();
  ctx.strokeStyle = 'rgba(255,59,48,0.55)'; ctx.lineWidth = 2 * px;
  const step = 14 * px;
  ctx.beginPath();
  for (let d = -b.h; d < b.w; d += step) { ctx.moveTo(b.x + d, b.y + b.h); ctx.lineTo(b.x + d + b.h, b.y); }
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

/**
 * A node that threw while drawing. In the preview (env.onError) it is shown where it is, and only a
 * missing file or a real error is reported; in an export nothing is drawn for a layer with nothing
 * chosen, and anything else stops the frame.
 */
function nodeFailed(ctx: CanvasRenderingContext2D, L: EvaluatedLayer, env: DrawEnv, e: unknown) {
  const state = failureOf(e);
  if (!env.onError) { if (state?.kind === 'choose') return; throw e; }
  drawFailure(ctx, L, env, e);
  if (state?.kind === 'choose' && state.prop) env.onWaiting?.(L.id, state.prop);
  if (state?.kind !== 'loading' && state?.kind !== 'choose') env.onError(L.id, e as Error);
}

/** the box of what the layer's node draws, of its outline as its path modifiers left it (plan J6) */
function drawnBounds(L: EvaluatedLayer, env: DrawEnv) {
  const as = drawnAs(env.registry, L.node, L.props);
  return as.node.bounds?.(as.props, env.host(L.id));
}

/** the node and its children, in the layer's local space (transform already applied) */
function drawContent(ctx: CanvasRenderingContext2D, L: EvaluatedLayer, env: DrawEnv) {
  drawNode(ctx, L, env);
  // a boolean group's children are its geometry, drawn by it combined (plan J4)
  if (L.node.shapeChildren) return;
  if (!L.children.some((c) => c.node.composes === 'adjust')) { for (const child of L.children) drawLayer(ctx, child, env); return; }
  // an adjustment inside the group treats the group's layers under it, nothing else: the group is drawn apart, then laid down
  const { width: w, height: h } = ctx.canvas, apart = env.pool.get(w, h);
  apart.setTransform(ctx.getTransform());
  drawLayers(apart, L.children, env);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(apart.canvas, 0, 0);
  ctx.restore();
  env.pool.release(apart);
}

/** the node's own drawing alone (its canvas drawing, its WebGL picture), in the layer's local space: no children, no effects */
export function drawNode(ctx: CanvasRenderingContext2D, L: EvaluatedLayer, env: DrawEnv) {
  // a shape its path modifiers changed is drawn as its outline (plan J6)
  const as = drawnAs(env.registry, L.node, L.props), draw = as.node.render.canvas2d;
  if (draw) {
    ctx.save();
    // a pattern paint's image found through the layer's host (plan J9.3)
    try { const host = env.host(L.id); let b = null; try { b = as.node.bounds?.(as.props, host) ?? null; } catch { b = null; } withPaintAssets((id) => host.asset<CanvasImageSource>(id), () => draw(ctx, as.props, host), b); }
    catch (e) { ctx.restore(); ctx.save(); nodeFailed(ctx, L, env, e); }
    ctx.restore();
  }
  const glo = L.node.render.gl;
  if (glo) {
    // the node's own WebGL2 context, sized to its bounds (at most 2048: a zoomed or huge node would ask the GPU for a canvas as big as the frame); the picture lands on the layer over the area
    const k = env.scale ? (env.scale[0] + env.scale[1]) / 2 : 1;
    const b = drawnBounds(L, env) ?? { x: -60, y: -60, w: 120, h: 120 };
    const w = Math.min(2048, Math.max(1, Math.round(b.w * k))), h = Math.min(2048, Math.max(1, Math.round(b.h * k)));
    ctx.save();
    try {
      const g = nodeContext(L.node.type);
      resizeNode(g, w, h);
      glo(g, L.props, env.host(L.id), b);
      // the node drew its corner of the shared canvas: w × h from GL's bottom left, the top of the canvas below it
      ctx.drawImage(g.canvas as CanvasImageSource, 0, g.canvas.height - h, w, h, b.x, b.y, b.w, b.h);
    } catch (e) { nodeFailed(ctx, L, env, e); }
    ctx.restore();
  }
}

/** the most pixels the frames of one effect may take together: past it each is drawn smaller (plan H11) */
const SHEET_PIXELS = 24_000_000;

/**
 * The layer at several times, each drawn as it was then with its masks and the effects before the one asking
 * (`upTo`, its id), side by side in one picture (columns, then rows, from the top left; a null draws nothing):
 * the cells are the size of the layer's canvas (w × h, at x, y in the frame), smaller when they would take too much
 */
function frameSheet(layers: (EvaluatedLayer | null)[], upTo: string, parent: DOMMatrix, w: number, h: number, x: number, y: number, env: DrawEnv, at_: (number | null)[] = []): { ctx: CanvasRenderingContext2D; grid: [number, number, number] } {
  const n = layers.length, cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
  const s = Math.min(1, Math.sqrt(SHEET_PIXELS / Math.max(1, n * w * h)));
  const cw = Math.max(1, Math.floor(w * s)), ch = Math.max(1, Math.floor(h * s));
  const ctx = env.pool.get(cw * cols, ch * rows), one = env.pool.get(w, h);
  const inner = { ...env, motion: undefined };
  try {
    layers.forEach((B, i) => {
      if (!B) return;
      const at = B.effects.findIndex((f) => f.id === upTo);
      one.save(); one.setTransform(1, 0, 0, 1, 0, 0); one.clearRect(0, 0, w, h); one.restore();
      one.setTransform(new DOMMatrix([1, 0, 0, 1, -x, -y]).multiply(parent));
      // each drawn with the hosts of its own time, so a video shows its frame of then (a shape needs only its props)
      const when = at_[i], here = when !== null && when !== undefined && env.hostAt ? { ...inner, host: env.hostAt(when), t: when } : inner;
      drawLayer(one, { ...B, effects: at >= 0 ? B.effects.slice(0, at) : [], layer: { ...B.layer, blend: undefined } }, here);
      ctx.drawImage(one.canvas, 0, 0, w, h, (i % cols) * cw, Math.floor(i / cols) * ch, cw, ch);
    });
  } finally { env.pool.release(one); }
  return { ctx, grid: [cols, rows, n] };
}

/** another layer drawn alone on a canvas of the frame's size, as it shows in the frame (an effect's layer input) */
/**
 * Where an effect's source layer is drawn in the picture being treated (plan B22). `follow`: the
 * layer's own space (`place`: the canvas transform of that space): the source is laid as if it were
 * a child of the treated layer, so it moves, turns, scales and tilts with it, drawn at the size the
 * layer has there. Otherwise it stays where it is in the frame; on a tilted layer drawn flat (`flat`),
 * the frame's picture (the canvas the quad lands on, `canvas` its size) is carried back onto the flat one.
 */
interface SourcePlace { follow: boolean; place: DOMMatrix; flat?: FlatPlan & { canvas: [number, number] }; under?: CanvasImageSource; before?: CanvasImageSource; frames?: Map<unknown, { canvas: CanvasImageSource; grid: [number, number, number] }> }

function layerPicture(like: CanvasRenderingContext2D, id: string, env: DrawEnv, at: SourcePlace): CanvasRenderingContext2D | null {
  const L = env.layerAt?.(id);
  if (!L) return null;
  // drawn even when hidden: a matte layer is usually hidden
  const shown = { ...L, layer: { ...L.layer, visible: true } };
  const off = env.pool.get(like.canvas.width, like.canvas.height);
  if (at.follow) {
    off.setTransform(at.place);
    drawLayer(off, shown, env);
    off.setTransform(1, 0, 0, 1, 0, 0);
    return off;
  }
  if (!at.flat) {
    if (env.scale) off.setTransform(env.scale[0], 0, 0, env.scale[1], 0, 0);
    drawLayer(off, shown, env);
    off.setTransform(1, 0, 0, 1, 0, 0);
    return off;
  }
  // the frame's picture of it, at the frame's size, carried from the tilted quad back to the flat layer
  const frame = env.pool.get(at.flat.canvas[0], at.flat.canvas[1]);
  if (env.scale) frame.setTransform(env.scale[0], 0, 0, env.scale[1], 0, 0);
  drawLayer(frame, shown, env);
  frame.setTransform(1, 0, 0, 1, 0, 0);
  warpQuad(off, frame.canvas, at.flat.to, at.flat.from);
  env.pool.release(frame);
  return off;
}

/**
 * A layer's drawn masks, applied to its picture (`off`, in canvas pixels):
 * each mask's outline drawn in the layer's space (`at`: the canvas transform
 * of the layer), grown or shrunk, feathered, inverted, at its opacity, then
 * combined with the masks before it (add: union; subtract: taken out;
 * intersect: kept where both are). The picture keeps what they let through.
 */
function applyMasks(off: CanvasRenderingContext2D, masks: EvaluatedLayer['masks'], at: DOMMatrix, env: DrawEnv) {
  const { width: w, height: h } = off.canvas;
  const k = env.scale ? (env.scale[0] + env.scale[1]) / 2 : 1;
  const all = env.pool.get(w, h), one = env.pool.get(w, h);
  masks.forEach((mk, i) => {
    const p = mk.props, mode = String(p.mode ?? 'add');
    const feather = Math.max(0, Number(p.feather) || 0), grow = Number(p.expansion) || 0, opacity = Math.min(1, Math.max(0, Number(p.opacity ?? 1)));
    const outline = new Path2D(pathD(p.path as PathValue));
    one.setTransform(1, 0, 0, 1, 0, 0);
    one.globalCompositeOperation = 'source-over';
    one.filter = 'none';
    one.clearRect(0, 0, w, h);
    one.setTransform(at);
    one.fillStyle = one.strokeStyle = '#ffffff';
    one.lineJoin = 'round';
    one.fill(outline);
    // grown: its edge stroked on; shrunk: its edge stroked off (sharp: the feather blurs the result once)
    if (grow !== 0) {
      one.lineWidth = Math.abs(grow) * 2;
      one.globalCompositeOperation = grow > 0 ? 'source-over' : 'destination-out';
      one.stroke(outline);
    }
    if (feather > 0) { one.setTransform(1, 0, 0, 1, 0, 0); one.globalCompositeOperation = 'source-over'; blurPicture(one, (feather * k) / 2, env); }
    // inverted: what lies outside it
    if (p.invert === true) {
      one.setTransform(1, 0, 0, 1, 0, 0);
      one.filter = 'none';
      one.globalCompositeOperation = 'xor';
      one.fillStyle = '#ffffff';
      one.fillRect(0, 0, w, h);
    }
    // what the masks before it let through: everything, when the first one takes away or intersects
    if (i === 0 && mode !== 'add') all.fillRect(0, 0, w, h);
    all.globalAlpha = opacity;
    all.globalCompositeOperation = mode === 'subtract' ? 'destination-out' : mode === 'intersect' ? 'destination-in' : 'source-over';
    all.drawImage(one.canvas, 0, 0);
  });
  off.save();
  off.setTransform(1, 0, 0, 1, 0, 0);
  off.globalAlpha = 1;
  off.filter = 'none';
  off.globalCompositeOperation = 'destination-in';
  off.drawImage(all.canvas, 0, 0);
  off.restore();
  env.pool.release(one);
  env.pool.release(all);
}

/** the LUT tables an effect's lut props name, as the asset store loaded them */
const lutsOf = (env: DrawEnv, id: string) => (_name: string, value: unknown): Lut3D | null => {
  if (typeof value !== 'string' || !value) return null;
  try { const v = env.host(id).asset<Lut3D>(value); return v && v.kind === 'lut3d' ? v : null; } catch { return null; }
};

/** a layer's corner pin in canvas pixels, when it has one set (the four corners are not all the same) */
function pinOf(L: EvaluatedLayer, env: DrawEnv): Quad | null {
  const e = L.effects.find((x) => x.type === 'fx.pin');
  if (!e) return null;
  const [kx, ky] = env.scale ?? [1, 1], c = ['tl', 'tr', 'br', 'bl'].map((k) => e.props[k] as [number, number] | undefined);
  if (c.some((p) => !p) || c.every((p) => p![0] === c[0]![0] && p![1] === c[0]![1])) return null;
  return c.map((p) => [p![0] * kx, p![1] * ky]) as Quad;
}

/** the box of a layer and what it holds, in its own space: its node's bounds, and its children's through their transforms (a group has no bounds of its own) */
function contentBox(L: EvaluatedLayer, env: DrawEnv): { x: number; y: number; w: number; h: number } | null {
  const pts: [number, number][] = [];
  const add = (b: { x: number; y: number; w: number; h: number }, m?: ReturnType<typeof layerMatrix>) => {
    for (const p of [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]] as [number, number][]) pts.push(m ? applyMat(m, p) : p);
  };
  try { const b = drawnBounds(L, env); if (b) add(b); } catch { /* none */ }
  for (const c of L.children) { const b = contentBox(c, env); if (b) add(b, layerMatrix(c.transform)); }
  if (!pts.length) return null;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/**
 * Where a warped layer's picture goes: the corners of its box as drawn flat
 * (`from`, canvas pixels), and where they land when it is pinned or turned in
 * perspective (`to`). Null when it is not drawn: a corner behind the eye.
 */
function warpOf(L: EvaluatedLayer, env: DrawEnv, at: DOMMatrix, parent: DOMMatrix): { from: Quad; to: Quad } | null | 'flat' {
  const perspective = env.perspective ?? DEFAULT_PERSPECTIVE;
  const pin = pinOf(L, env);
  if (!pin && !isTilted(L.transform)) return 'flat';
  const b = contentBox(L, env);
  if (!b) return 'flat';
  const local: [number, number][] = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]];
  const from = local.map(([x, y]) => { const p = at.transformPoint({ x, y }); return [p.x, p.y]; }) as Quad;
  if (pin) return { from, to: pin };
  const up: [number, number, number, number, number, number] = [parent.a, parent.b, parent.c, parent.d, parent.e, parent.f];
  const to: [number, number][] = [];
  for (const p of local) {
    const q = tiltPoint(p, L.transform, up, perspective);
    if (!q) return null;
    to.push(q);
  }
  return { from, to: to as Quad };
}

/** the largest side of a layer drawn flat at its own size (B8): its picture is never larger, a huge layer drawn coarser */
const FLAT_MAX = 4096;

/**
 * How a warped layer (turned around x or y, or pinned) is drawn flat at its
 * own size before it is carried onto its quad: its box in its own space
 * (what it holds, the ink past its bounds, its effects' reach), the pixels
 * per unit of that space (the largest magnification of the quad it lands
 * on, so its nearest edge stays sharp; bounded by FLAT_MAX and the card's
 * texture limit), and the corners of its content box flat and where they
 * land. Null when it fits in the frame drawn flat: it is drawn there, as
 * before, to the pixel. 'hidden': a corner behind the eye.
 */
interface FlatPlan { box: Box; r: number; W: number; H: number; from: Quad; to: Quad; scaleAt: number }
function flatPlan(ctx: CanvasRenderingContext2D, L: EvaluatedLayer, env: DrawEnv, at: DOMMatrix, parent: DOMMatrix, fx: LayerFx): FlatPlan | 'hidden' | null {
  if (L.node.simulate) return null;
  const b = contentBox(L, env);
  if (!b || !(b.w > 0 && b.h > 0) || ![b.x, b.y, b.w, b.h].every(Number.isFinite)) return null;
  const { width: w, height: h } = ctx.canvas;
  const k = env.scale ? (env.scale[0] + env.scale[1]) / 2 : 1;
  let reach = 0;
  for (const { e, type } of fx) if (type?.canvas2d?.reach) reach += type.canvas2d.reach(e.props, k);
  const scaleAt = Math.sqrt(Math.abs(at.a * at.d - at.b * at.c)) || 1;
  // what it holds, grown by its ink (its own, or the usual margin for its children) and its effects' reach
  const own = L.node.render.canvas2d || L.node.render.gl ? inkBox(L, env) : null;
  const inked = own ? { x: Math.min(b.x - INK, own.x), y: Math.min(b.y - INK, own.y), w: 0, h: 0 } : null;
  const x0 = inked ? inked.x : b.x - INK - 0.05 * Math.max(b.w, b.h), y0 = inked ? inked.y : b.y - INK - 0.05 * Math.max(b.w, b.h);
  const x1 = own ? Math.max(b.x + b.w + INK, own.x + own.w) : b.x + b.w + INK + 0.05 * Math.max(b.w, b.h), y1 = own ? Math.max(b.y + b.h + INK, own.y + own.h) : b.y + b.h + INK + 0.05 * Math.max(b.w, b.h);
  const box = grow({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, Number.isFinite(reach) ? reach / scaleAt : 0);
  const corners = (q: Box): [number, number][] => [[q.x, q.y], [q.x + q.w, q.y], [q.x + q.w, q.y + q.h], [q.x, q.y + q.h]];
  // drawn flat in the frame, it stays inside: nothing changes
  if (corners(box).every(([x, y]) => { const p = at.transformPoint({ x, y }); return p.x >= 0 && p.y >= 0 && p.x <= w && p.y <= h; })) return null;
  const local = corners(b);
  let to: Quad | null = pinOf(L, env);
  if (!to) {
    const up: Mat2D = [parent.a, parent.b, parent.c, parent.d, parent.e, parent.f], perspective = env.perspective ?? DEFAULT_PERSPECTIVE;
    const pts: [number, number][] = [];
    for (const p of local) { const q = tiltPoint(p, L.transform, up, perspective); if (!q) return 'hidden'; pts.push(q); }
    to = pts as Quad;
  }
  // the largest magnification of an edge: the nearest part of a floor keeps its detail
  let r = 0;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, flat = Math.hypot(local[j][0] - local[i][0], local[j][1] - local[i][1]);
    if (flat > 0) r = Math.max(r, Math.hypot(to[j][0] - to[i][0], to[j][1] - to[i][1]) / flat);
  }
  const side = Math.min(FLAT_MAX, maxTextureSize());
  r = Math.min(Math.max(r, 1e-3), side / box.w, side / box.h);
  const W = Math.max(1, Math.ceil(box.w * r)), H = Math.max(1, Math.ceil(box.h * r));
  const from = local.map(([x, y]) => [(x - box.x) * r, (y - box.y) * r]) as Quad;
  return { box, r, W, H, from, to, scaleAt };
}

/** a warped layer drawn flat at its own size (flatPlan), its masks and effects there, then carried onto its quad */
function drawFlat(ctx: CanvasRenderingContext2D, L: EvaluatedLayer, env: DrawEnv, plan: FlatPlan, fx: LayerFx, masks: NonNullable<EvaluatedLayer['masks']>, depth: number) {
  const { box, r, W, H } = plan;
  const off = env.pool.get(W, H);
  off.setTransform(r, 0, 0, r, -box.x * r, -box.y * r);
  drawContent(off, L, env);
  if (masks.length) applyMasks(off, masks, off.getTransform(), env);
  // effect sizes are in composition pixels: here a unit of the layer's space is r pixels, not the frame's
  const k = env.scale ? (env.scale[0] + env.scale[1]) / 2 : 1;
  const baked = runEffects(off, fx, L, env, (k * r) / plan.scaleAt, { place: new DOMMatrix([r, 0, 0, r, -box.x * r, -box.y * r]), flat: { ...plan, canvas: [ctx.canvas.width, ctx.canvas.height] } });
  const filter = baked ? '' : filterOf(fx, env, k);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha *= L.transform.opacity;
  if (L.layer.blend && L.layer.blend !== 'normal') ctx.globalCompositeOperation = BLEND[L.layer.blend];
  if (filter) ctx.filter = filter;
  if (depth) {
    const { width: w, height: h } = ctx.canvas, seen = env.pool.get(w, h);
    warpQuad(seen, off.canvas, plan.from, plan.to);
    blurPicture(seen, depth, env);
    ctx.drawImage(seen.canvas, 0, 0);
    env.pool.release(seen);
  } else warpQuad(ctx, off.canvas, plan.from, plan.to);
  env.pool.release(off);
}

/**
 * A move across the shutter as the shader follows it: about a pivot (the
 * layer's position on the canvas, in the picture's pixels, y down), on each
 * side the pivot's shift, a turn, a scale and a shear, each taken a fraction
 * of the way at each tap, so a turn follows its arc.
 */
type Move = { move: [number, number]; turn: number; size: [number, number]; shear: number };
function moveOf(r: DOMMatrix, pivot: DOMPoint): Move {
  const sx = Math.hypot(r.a, r.b) || 1e-6, turn = Math.atan2(r.b, r.a);
  const p = r.transformPoint(pivot);
  return { move: [p.x - pivot.x, p.y - pivot.y], turn, size: [sx, (r.a * r.d - r.b * r.c) / sx], shear: (r.a * r.c + r.b * r.d) / sx };
}
/** where a point lands a fraction f of the way along a move */
function moved(m: Move, pivot: [number, number], f: number, [x, y]: [number, number]): [number, number] {
  const th = m.turn * f, c = Math.cos(th), s = Math.sin(th);
  const sx = 1 + (m.size[0] - 1) * f, sy = 1 + (m.size[1] - 1) * f, sh = m.shear * f;
  const u = (x - pivot[0]) * sx + (y - pivot[1]) * sh, v = (y - pivot[1]) * sy;
  return [pivot[0] + m.move[0] * f + c * u - s * v, pivot[1] + m.move[1] * f + s * u + c * v];
}
const MOVE_PROPS = (side: string) => ({ [`move${side}`]: { type: 'vec2', default: [0, 0] }, [`turn${side}`]: { type: 'number', default: 0 }, [`size${side}`]: { type: 'vec2', default: [1, 1] }, [`shear${side}`]: { type: 'number', default: 0 } });
const MOTION_SCHEMA = { pivot: { type: 'vec2', default: [0, 0] }, ...MOVE_PROPS('A'), ...MOVE_PROPS('B') } as Record<string, { type: 'vec2' | 'number'; default: unknown }>;
const MOTION_SHADER = `
// the point of the picture (at the frame's instant) that shows at q, a fraction f of the way along a move
vec2 source(vec2 q, float f, vec2 move, float turn, vec2 size, float shear) {
  float th = turn * f;
  float sx = mix(1.0, size.x, f), sy = mix(1.0, size.y, f), sh = shear * f;
  sx = abs(sx) < 1e-4 ? 1e-4 : sx; sy = abs(sy) < 1e-4 ? 1e-4 : sy;
  vec2 r = q - u_pivot - move * f;
  r = vec2(cos(th) * r.x + sin(th) * r.y, -sin(th) * r.x + cos(th) * r.y);
  r = vec2(r.x / sx - sh * r.y / (sx * sy), r.y / sy);
  return u_pivot + r;
}
vec4 effect(vec2 uv) {
  vec2 q = vec2(uv.x, 1.0 - uv.y) * uRes;
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 16; ++i) {
    float s = (float(i) + 0.5) / 16.0;
    vec2 p = s < 0.5 ? source(q, 1.0 - 2.0 * s, u_moveA, u_turnA, u_sizeA, u_shearA) : source(q, 2.0 * s - 1.0, u_moveB, u_turnB, u_sizeB, u_shearB);
    vec2 st = vec2(p.x, uRes.y - p.y) / uRes;
    if (all(greaterThanEqual(st, vec2(0.0))) && all(lessThanEqual(st, vec2(1.0)))) sum += texture(uImage, st);
  }
  return sum / 16.0;
}
`;

/** a gaussian blur of `sigma` canvas pixels, in two passes (across, then down), on the graphics card: Safari's canvas has no filter */
const BLUR_SHADER = `
#include <blur>
vec4 effect(vec2 uv) { return blur1d(uImage, uv, u_dir, u_sigma, uRes); }
`;
const BLUR_SCHEMA = { sigma: { type: 'number', default: 0 }, dir: { type: 'vec2', default: [1, 0] } } as const;
/**
 * A picture blurred in place by a gaussian of `sigma` canvas pixels, over
 * `box` grown by its reach when given: by the canvas's filter where it has
 * one (much faster without a graphics card), else on the graphics card.
 */
function blurPicture(pic: CanvasRenderingContext2D, sigma: number, env: DrawEnv, box?: Box | null) {
  const { width: w, height: h } = pic.canvas, r = Math.ceil(3 * sigma) + 2;
  const x0 = box ? Math.max(0, Math.floor(box.x - r)) : 0, y0 = box ? Math.max(0, Math.floor(box.y - r)) : 0;
  const x1 = box ? Math.min(w, Math.ceil(box.x + box.w + r)) : w, y1 = box ? Math.min(h, Math.ceil(box.y + box.h + r)) : h;
  if (x1 <= x0 || y1 <= y0) return;
  const part = env.pool.get(x1 - x0, y1 - y0);
  part.drawImage(pic.canvas, -x0, -y0);
  if (env.canvasFilters ?? CANVAS_FILTERS) {
    const out = env.pool.get(x1 - x0, y1 - y0);
    out.filter = `blur(${sigma}px)`;
    out.drawImage(part.canvas, 0, 0);
    out.filter = 'none';
    env.pool.release(part);
    pic.save(); pic.setTransform(1, 0, 0, 1, 0, 0); pic.clearRect(x0, y0, x1 - x0, y1 - y0); pic.drawImage(out.canvas, x0, y0); pic.restore();
    env.pool.release(out);
    return;
  }
  glChain(part, blurSteps(sigma), env.t ?? 0, 1);
  pic.save(); pic.setTransform(1, 0, 0, 1, 0, 0); pic.clearRect(x0, y0, x1 - x0, y1 - y0); pic.drawImage(part.canvas, x0, y0); pic.restore();
  env.pool.release(part);
}

const blurSteps = (sigma: number) => [[1, 0], [0, 1]].map((dir) => ({ code: BLUR_SHADER, schema: BLUR_SCHEMA, props: { sigma, dir } }));

/**
 * A layer drawn, its failure kept to it: in the preview (env.onError) it is
 * reported and the frame goes on; elsewhere (an export) the frame stops with
 * a LayerError that names the layer, the instant and the cause.
 */
/** layers painted since the count was last read: a measure of a frame's work, never of its time (plan E13) */
export const layerPaints = { n: 0 };

function drawLayer(ctx: CanvasRenderingContext2D, L: EvaluatedLayer, env: DrawEnv) {
  layerPaints.n++;
  try { paintLayer(ctx, L, env); }
  catch (e) {
    const err = e instanceof LayerError ? e : new LayerError(L.id, L.layer.name, '', env.t ?? 0, e instanceof Error ? e : new Error(String(e)));
    if (!env.onError) throw err;
    // what the layer saved and could not give back
    ctx.restore();
    env.onError(L.id, err.reason);
  }
}

function paintLayer(ctx: CanvasRenderingContext2D, L: EvaluatedLayer, env: DrawEnv) {
  if (L.transform.opacity <= 0) return;
  // the depth blur is the root layer's, once, over its finished picture: its children are drawn sharp inside it
  const depth = (env.depthBlur ?? 0) > 0.25 ? env.depthBlur! : 0;
  if (env.depthBlur !== undefined) env = { ...env, depthBlur: undefined };
  if (!L.node.render.canvas2d && !L.node.render.gl && !L.children.length) return;
  ctx.save();
  if (L.clip?.node.path) {
    const outline = L.clip.node.path(L.clip.props, env.host(L.clip.id));
    if (outline) {
      const p = new Path2D();
      p.addPath(outline, localMatrix(L.clip.transform));
      ctx.clip(p);
    }
  }
  const m = localMatrix(L.transform);
  const fx = L.effects
    .map((e) => ({ e, type: env.registry.hasEffect(e.type) ? env.registry.effect(e.type) : null }))
    .filter((x) => x.type?.stage === 'layer' && (x.type.canvas2d || x.type.gl));
  const masks = L.masks ?? [];
  // a layer turned around x or y, or pinned, is drawn alone as it would be flat, then carried onto its quad
  const warped = isTilted(L.transform) || !!pinOf(L, env);
  const motion = warped ? undefined : env.motion?.(L);
  // a warped layer that reaches past the frame when drawn flat is drawn at its own size instead
  if (warped) {
    const parent = ctx.getTransform(), plan = flatPlan(ctx, L, env, parent.multiply(m), parent, fx);
    if (plan) { if (plan !== 'hidden') drawFlat(ctx, L, env, plan, fx, masks, depth); ctx.restore(); return; }
  }
  if (motion && 'frames' in motion) { drawFrames(ctx, L, motion.frames, env, depth); ctx.restore(); return; }
  const parent = motion || fx.length || masks.length || warped || depth ? ctx.getTransform() : null;
  // the moves on the canvas: the parent-space transforms carried into canvas pixels, about the layer's position
  const pivot = parent ? parent.transformPoint(new DOMPoint(L.transform.position[0], L.transform.position[1])) : null;
  const moves = motion && parent ? motion.edges.map((e) => moveOf(parent.multiply(new DOMMatrix(e)).multiply(parent.inverse()), pivot!)) as [Move, Move] : null;
  const moving = !!moves && movesFar(L, env, parent!.multiply(m), moves, [pivot!.x, pivot!.y]);
  if (fx.length || masks.length || warped || moving || depth) {
    const { width: w, height: h } = ctx.canvas;
    const at = parent!.multiply(m);
    // Keep the texture small for simple, bounded layers. Effects, masks and
    // children can read or draw outside those bounds and use the full canvas.
    const crop = moving && moves && !fx.length && !masks.length && !L.children.length && !depth
      ? motionBox(L, env, at, moves, [pivot!.x, pivot!.y], w, h) : null;
    if (crop && (crop.w <= 0 || crop.h <= 0)) { ctx.restore(); return; }
    const x = crop?.x ?? 0, y = crop?.y ?? 0;
    const off = env.pool.get(crop?.w ?? w, crop?.h ?? h);
    off.setTransform(at.a, at.b, at.c, at.d, at.e - x, at.f - y);
    drawContent(off, L, env);
    // the masks cut the picture before its effects: a feathered mask then blurs with the layer, as in an editor
    if (masks.length) applyMasks(off, masks, at, env);
    // effect sizes are in composition pixels: they follow the render scale
    const k = env.scale ? (env.scale[0] + env.scale[1]) / 2 : 1;
    // effects run as GLSL go over the layer's box grown by their reach, not the whole frame, when each says how far it reaches
    let baked = false;
    // while the preview plays, a heavy effect is worked out at half size (plan H16)
    const light = !!env.lightEffects && fx.some(({ e, type }) => !!type && effectCost(type, e.props, k) >= HEAVY_EFFECT);
    const glBox = !light && fx.some(({ type }) => usesGl(type!, env)) && !moving && !crop && mixOf(L) >= 1 && fx.every(({ type }) => !Object.values(type!.props).some((d) => d.type === 'layer'))
      ? filterBox(L, env, at, fx, k, w, h, 0, true) : null;
    if (glBox && glBox.w > 0 && glBox.h > 0 && glBox.w * glBox.h < 0.6 * w * h) {
      const part = env.pool.get(glBox.w, glBox.h);
      part.drawImage(off.canvas, -glBox.x, -glBox.y);
      runEffects(part, fx, L, env, k, { place: new DOMMatrix([at.a, at.b, at.c, at.d, at.e - glBox.x, at.f - glBox.y]) });
      off.save(); off.setTransform(1, 0, 0, 1, 0, 0); off.clearRect(0, 0, w, h); off.drawImage(part.canvas, glBox.x, glBox.y); off.restore();
      env.pool.release(part);
    } else {
      // an effect that shows what is under the layer (frosted glass) reads the picture drawn so far, before the layer
      const under = fx.some(({ type }) => Object.values(type!.props).some((d) => d.reads === 'under')) ? env.pool.get(off.canvas.width, off.canvas.height) : null;
      under?.drawImage(ctx.canvas, x, y, off.canvas.width, off.canvas.height, 0, 0, off.canvas.width, off.canvas.height);
      // an effect that reads the layer as it was (a datamosh) gets it drawn at its start, where it was then, without its effects
      const was = fx.find(({ type }) => Object.values(type!.props).some((d) => d.reads === 'before'));
      const then = was && env.layerAt && env.t !== undefined ? (L.layer.in ?? 0) + Number(was.e.props.start ?? 0) : null;
      const B = then !== null && env.t! > then ? env.layerAt!(L.id, then) : null;
      const before = B ? env.pool.get(off.canvas.width, off.canvas.height) : null;
      if (B && before) {
        const bm = parent!.multiply(localMatrix(B.transform));
        before.setTransform(bm.a, bm.b, bm.c, bm.d, bm.e - x, bm.f - y);
        drawContent(before, { ...B, effects: [] }, { ...env, motion: undefined });
      }
      // an effect that reads the layer at other times (echoes, a trail, a held frame: plan H11) gets them side by side
      const frames = new Map<unknown, { canvas: CanvasImageSource; grid: [number, number, number] }>(), sheets: CanvasRenderingContext2D[] = [];
      for (const { e, type } of fx) {
        if (!type?.frames || env.t === undefined || !env.layerAt) continue;
        const start = L.layer.in ?? 0, now = env.t - start, span = (L.layer.out ?? Infinity) - start;
        const times = type.frames(e.props as never, now, env.host(L.id).fps ?? 30).slice(0, 16);
        if (!times.length) continue;
        const sheet = frameSheet(times.map((lt) => lt < 0 || lt > span ? null : env.layerAt!(L.id, start + lt)), e.id, parent!, off.canvas.width, off.canvas.height, x, y, env, times.map((lt) => start + lt));
        sheets.push(sheet.ctx);
        frames.set(e, { canvas: sheet.ctx.canvas, grid: sheet.grid });
      }
      const place = new DOMMatrix([at.a, at.b, at.c, at.d, at.e - x, at.f - y]);
      try {
        if (!light) baked = runEffects(off, fx, L, env, k, { place, under: under?.canvas, before: before?.canvas, frames });
        else {
          // the layer at half size: its effects and their filters worked out there, then laid back at full size
          const W2 = Math.max(1, Math.ceil(w / 2)), H2 = Math.max(1, Math.ceil(h / 2)), half = env.pool.get(W2, H2), done = env.pool.get(W2, H2);
          const env2 = { ...env, scale: [(env.scale?.[0] ?? 1) / 2, (env.scale?.[1] ?? 1) / 2] as [number, number] };
          try {
            half.drawImage(off.canvas, 0, 0, W2, H2);
            const filtered = runEffects(half, fx, L, env2, k / 2, { place: new DOMMatrix([0.5, 0, 0, 0.5, 0, 0]).multiply(place), under: under?.canvas, before: before?.canvas, frames });
            const f2 = filtered ? '' : filterOf(fx, env2, k / 2);
            done.save(); if (f2) done.filter = f2; done.drawImage(half.canvas, 0, 0); done.restore();
            off.save(); off.setTransform(1, 0, 0, 1, 0, 0); off.clearRect(0, 0, w, h); off.drawImage(done.canvas, 0, 0, W2, H2, 0, 0, w, h); off.restore();
            baked = true;
          } finally { env.pool.release(half); env.pool.release(done); }
        }
      }
      finally { if (under) env.pool.release(under); if (before) env.pool.release(before); for (const c of sheets) env.pool.release(c); }
    }
    if (moving && moves) {
      const [A, B] = moves;
      const props = { pivot: [pivot!.x - x, pivot!.y - y], moveA: A.move, turnA: A.turn, sizeA: A.size, shearA: A.shear, moveB: B.move, turnB: B.turn, sizeB: B.size, shearB: B.shear };
      glChain(off, [{ code: MOTION_SHADER, schema: MOTION_SCHEMA as never, props }], env.t ?? 0, k);
    }
    if (depth) blurPicture(off, depth, env, canvasBox(L, env, at));
    const filter = baked ? '' : filterOf(fx, env, k);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha *= L.transform.opacity;
    if (L.layer.blend && L.layer.blend !== 'normal') ctx.globalCompositeOperation = BLEND[L.layer.blend];
    if (filter) ctx.filter = filter;
    // a filter runs over what it is given: the layer's box grown by the filters' reach, not the whole frame (outside it the layer is empty)
    const box = (filter || depth) && !moving ? filterBox(L, env, at, fx, k, w, h, 3 * depth) : null;
    const warp = warped ? warpOf(L, env, at, parent!) : 'flat';
    if (warp === null) { /* a corner behind the eye: not drawn */ }
    else if (warp !== 'flat') warpQuad(ctx, off.canvas, warp.from, warp.to);
    else if (box) {
      // clipped too: the filter's own layer is as large as the clip
      if (box.w > 0 && box.h > 0) {
        if (passBlend(L) && !filter) mixPass(ctx, off, box.x, box.y, box.x, box.y, box.w, box.h, L.layer.blend!, seedOf(L.id));
        else { ctx.beginPath(); ctx.rect(box.x, box.y, box.w, box.h); ctx.clip(); ctx.drawImage(off.canvas, box.x, box.y, box.w, box.h, box.x, box.y, box.w, box.h); }
      }
    }
    else if (passBlend(L) && !filter) mixPass(ctx, off, 0, 0, x, y, off.canvas.width, off.canvas.height, L.layer.blend!, seedOf(L.id));
    else ctx.drawImage(off.canvas, x, y);
    env.pool.release(off);
  } else if (asOne(L)) {
    // a node of several coats (a fill and its stroke), or a group blended as one, fading or blending: drawn whole first, then laid down at its opacity and blend
    const { width: w, height: h } = ctx.canvas, at = ctx.getTransform().multiply(m);
    const box = canvasBox(L, env, at);
    const x0 = box ? Math.max(0, Math.floor(box.x)) : 0, y0 = box ? Math.max(0, Math.floor(box.y)) : 0;
    const x1 = box ? Math.min(w, Math.ceil(box.x + box.w)) : w, y1 = box ? Math.min(h, Math.ceil(box.y + box.h)) : h;
    if (x1 > x0 && y1 > y0) {
      const off = env.pool.get(w, h);
      off.setTransform(at);
      drawContent(off, L, env);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha *= L.transform.opacity;
      if (passBlend(L)) mixPass(ctx, off, x0, y0, x0, y0, x1 - x0, y1 - y0, L.layer.blend!, seedOf(L.id));
      else {
        if (L.layer.blend && L.layer.blend !== 'normal') ctx.globalCompositeOperation = BLEND[L.layer.blend];
        ctx.drawImage(off.canvas, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
      }
      env.pool.release(off);
    }
  } else {
    ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
    ctx.globalAlpha *= L.transform.opacity;
    if (L.layer.blend && L.layer.blend !== 'normal') ctx.globalCompositeOperation = BLEND[L.layer.blend];
    drawContent(ctx, L, env);
  }
  ctx.restore();
}

/** whether a layer is drawn whole before its opacity and blend apply: a node of several coats, a group blended as one ("isolate") */
function asOne(L: EvaluatedLayer): boolean {
  const blended = !!L.layer.blend && L.layer.blend !== 'normal';
  if (passBlend(L)) return true;
  if (L.children.length) return L.node.container === true && L.props.isolate === true && (L.transform.opacity < 1 || blended);
  return (L.transform.opacity < 1 || blended) && !flatNode(L);
}

/** whether a layer's node lays a single coat of paint (NodeType.flat): drawn straight at a partial opacity */
function flatNode(L: EvaluatedLayer): boolean {
  const f = L.node.flat;
  if (typeof f === 'function') { try { return f(L.props); } catch { return false; } }
  return f === true || (!L.node.render.canvas2d && !L.node.render.gl);
}

export type Box = { x: number; y: number; w: number; h: number };
/** what a node may draw past its bounds (a stroke's half, a glyph's overhang), in its own pixels */
const INK = 48;

const grow = (b: Box, m: number): Box => ({ x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m });

/**
 * Everything a layer's node draws, in its local space: its own ink box
 * (NodeType.inkBounds, with a pixel for antialiasing), else its bounds grown
 * by half its stroke and a margin for glyphs and antialiasing; null when it
 * cannot say (no bounds; what simulates or holds a composition, without an
 * ink box, may draw anywhere).
 */
export function inkBox(L: EvaluatedLayer, env: DrawEnv): Box | null {
  try {
    if (L.node.inkBounds) { const b = L.node.inkBounds(L.props, env.host(L.id)); return b ? grow(b, 2) : null; }
    if (!L.node.bounds || L.node.simulate || L.node.composes || L.layer.type === 'comp') return null;
    // a text whose animators move its letters may draw them anywhere (plan I5)
    if (Array.isArray(L.props.animators) && L.props.animators.length) return null;
    // a text on a path draws along it, not in its lines' box (plan I6)
    if (L.props.onPath && L.props.onPath !== 'none') return null;
    const b = L.node.bounds(L.props, env.host(L.id));
    if (!b) return null;
    // half a centred stroke; all of one drawn behind (a text's outline: plan I2), and a second outline around it
    const stroke = (L.props.stroke && typeof L.props.strokeWidth === 'number' && L.props.strokeWidth > 0 ? L.props.strokeWidth / (L.props.strokePosition === 'behind' ? 1 : 2) : 0)
      + (L.props.stroke2 && typeof L.props.stroke2Width === 'number' && L.props.stroke2Width > 0 ? L.props.stroke2Width : 0);
    return grow(b, INK + 0.05 * Math.max(b.w, b.h) + stroke);
  } catch { return null; }
}

/** the box of a layer's shape on the canvas (`at`: its canvas transform), not grown for its ink, its children's included; null when nothing says */
function shapeBox(L: EvaluatedLayer, env: DrawEnv, at: DOMMatrix): Box | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  let b: Box | null = null;
  try { b = drawnBounds(L, env) ?? L.node.inkBounds?.(L.props, env.host(L.id)) ?? null; } catch { b = null; }
  if (b) for (const [x, y] of [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]]) {
    const p = at.transformPoint(new DOMPoint(x, y));
    x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
  }
  for (const c of L.children) {
    const cb = shapeBox(c, env, at.multiply(localMatrix(c.transform)));
    if (cb) { x0 = Math.min(x0, cb.x); y0 = Math.min(y0, cb.y); x1 = Math.max(x1, cb.x + cb.w); y1 = Math.max(y1, cb.y + cb.h); }
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** a layer's box on the canvas (`at`: its canvas transform), its children's included; null when one of them cannot say (no bounds, effects of its own) */
function canvasBox(L: EvaluatedLayer, env: DrawEnv, at: DOMMatrix): Box | null {
  let b: Box | null = null;
  if (L.node.render.canvas2d || L.node.render.gl) {
    b = inkBox(L, env);
    if (!b) return null;
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  if (b) for (const [x, y] of [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]]) {
    const px = at.a * x + at.c * y + at.e, py = at.b * x + at.d * y + at.f;
    x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py);
  }
  for (const c of L.children) {
    if (c.effects.length || c.node.composes) return null;
    const m = localMatrix(c.transform), cb = canvasBox(c, env, at.multiply(m));
    if (!cb) return null;
    x0 = Math.min(x0, cb.x); y0 = Math.min(y0, cb.y); x1 = Math.max(x1, cb.x + cb.w); y1 = Math.max(y1, cb.y + cb.h);
  }
  return x0 === Infinity ? { x: 0, y: 0, w: 0, h: 0 } : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** the corners of a box at taps along both moves (the arc of a turn included) */
function sweep(b: Box, moves: [Move, Move], pivot: [number, number]): [number, number][] {
  const corners: [number, number][] = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]];
  const out: [number, number][] = [];
  for (const m of moves) for (let i = 0; i <= 8; i++) for (const c of corners) out.push(moved(m, pivot, i / 8, c));
  return out;
}

/** whether the moves carry any part of the layer more than a quarter pixel (its box, or the canvas when it has none) */
function movesFar(L: EvaluatedLayer, env: DrawEnv, at: DOMMatrix, moves: [Move, Move], pivot: [number, number]): boolean {
  const b = canvasBox(L, env, at) ?? { x: 0, y: 0, w: 0, h: 0 };
  const corners: [number, number][] = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h], pivot];
  return moves.some((m) => corners.some((c) => { const [x, y] = moved(m, pivot, 1, c); return Math.hypot(x - c[0], y - c[1]) > 0.25; }));
}

/** the part of the canvas a moving layer covers across the shutter (the envelope of its box along both moves), in 64 px tiles */
function motionBox(L: EvaluatedLayer, env: DrawEnv, at: DOMMatrix, moves: [Move, Move], pivot: [number, number], w: number, h: number): Box | null {
  if (!['shape.rect', 'shape.ellipse', 'text'].includes(L.layer.type)) return null;
  const b = canvasBox(L, env, at);
  if (!b) return null;
  const pts = sweep(b, moves, pivot);
  const x0 = Math.min(...pts.map((p) => p[0])) - 2, y0 = Math.min(...pts.map((p) => p[1])) - 2;
  const x1 = Math.max(...pts.map((p) => p[0])) + 2, y1 = Math.max(...pts.map((p) => p[1])) + 2;
  // Round to tiles so neighboring frames reuse sizes during a move; never much past the canvas.
  const x = Math.max(-64, Math.floor(x0 / 64) * 64), y = Math.max(-64, Math.floor(y0 / 64) * 64);
  return { x, y, w: Math.min(w + 64, Math.ceil(x1 / 64) * 64) - x, h: Math.min(h + 64, Math.ceil(y1 / 64) * 64) - y };
}

/**
 * A layer whose content changes across the shutter (a size, a path, a
 * simulation): drawn at each sub-frame, sharp, and averaged, then laid down
 * with its blend mode.
 */
function drawFrames(ctx: CanvasRenderingContext2D, L: EvaluatedLayer, frames: EvaluatedLayer[], env: DrawEnv, depth: number) {
  const { width: w, height: h } = ctx.canvas;
  const sum = env.pool.get(w, h), one = env.pool.get(w, h);
  const still: DrawEnv = { ...env, motion: undefined, depthBlur: depth || undefined };
  sum.globalCompositeOperation = 'lighter';
  sum.globalAlpha = 1 / frames.length;
  for (const F of frames) {
    one.setTransform(1, 0, 0, 1, 0, 0);
    one.clearRect(0, 0, w, h);
    one.setTransform(ctx.getTransform());
    drawLayer(one, { ...F, layer: { ...F.layer, blend: 'normal' } }, still);
    sum.drawImage(one.canvas, 0, 0);
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (L.layer.blend && L.layer.blend !== 'normal') ctx.globalCompositeOperation = BLEND[L.layer.blend];
  ctx.drawImage(sum.canvas, 0, 0);
  ctx.restore();
  env.pool.release(one);
  env.pool.release(sum);
}

/**
 * The part of a layer's picture its filters need to run over: its box grown
 * by what each filter spreads, in whole pixels, within the canvas (empty
 * when it falls outside); null for the whole frame, when a filter does not
 * say how far it reaches or an effect draws by code.
 */
export function filterBox(L: EvaluatedLayer, env: DrawEnv, at: DOMMatrix, fx: { e: { props: Record<string, unknown> }; type: { canvas2d?: { filter?: unknown; reach?: (p: any, k: number) => number; apply?: unknown }; gl?: unknown } | null }[], k: number, w: number, h: number, more = 0, glToo = false): Box | null {
  let reach = more;
  for (const { e, type } of fx) {
    if ((!glToo && usesGl(type!, env)) || type!.canvas2d?.apply || !type!.canvas2d?.reach) return null;
    reach += type!.canvas2d.reach(e.props, k);
  }
  const b = canvasBox(L, env, at);
  if (!b || !Number.isFinite(reach)) return null;
  const x0 = Math.max(0, Math.floor(b.x - reach)), y0 = Math.max(0, Math.floor(b.y - reach));
  const x1 = Math.min(w, Math.ceil(b.x + b.w + reach)), y1 = Math.min(h, Math.ceil(b.y + b.h + reach));
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

type LayerFx = { e: EvaluatedLayer['effects'][number]; type: EffectType | null }[];

/** whether this browser's 2D canvas has filters (Safari's long had none) */
export const CANVAS_FILTERS = typeof CanvasRenderingContext2D !== 'undefined' ? 'filter' in CanvasRenderingContext2D.prototype
  : typeof OffscreenCanvasRenderingContext2D !== 'undefined' ? 'filter' in OffscreenCanvasRenderingContext2D.prototype : false;

/**
 * Whether an effect runs as GLSL: one written only in GLSL, or one that
 * also has a canvas filter (blur, shadow, glow) where the canvas has none
 * (DrawEnv.canvasFilters, this browser's by default). Where it has one,
 * the filter draws it: on a machine without a graphics card (a render
 * server) it is many times faster, and the GLSL gives the same picture.
 */
function usesGl(type: { gl?: unknown; canvas2d?: { filter?: unknown } }, env: DrawEnv): boolean {
  if (!type.gl) return false;
  return !type.canvas2d?.filter || !(env.canvasFilters ?? CANVAS_FILTERS);
}

/** the canvas filters of a layer's effects, laid with its picture (those that run as GLSL left out) */
function filterOf(fx: LayerFx, env: DrawEnv, k: number): string {
  return fx.filter(({ type }) => !usesGl(type!, env)).map(({ e, type }) => type!.canvas2d?.filter?.(e.props, k) ?? '').filter(Boolean).join(' ');
}

/**
 * A layer's effects on its picture, in order. The GLSL ones that follow each
 * other run as one chain (gpu.ts): uploaded once, passed between in half
 * floats, so a grade, curves and a LUT in a row lose no precision between
 * them. An effect drawn by the canvas breaks the chain.
 */
/** how much of a layer's effects shows (plan H1): 1 unless its stack is turned down */
const mixOf = (L: EvaluatedLayer) => Math.min(1, Math.max(0, L.layer.effectsMix ?? 1));

/**
 * A layer's effects on its picture, mixed with the picture it had when its stack is turned down (plan H1): then its
 * canvas filters are laid here too, and true says so (the caller lays none)
 */
function runEffects(off: CanvasRenderingContext2D, fx: LayerFx, L: EvaluatedLayer, env: DrawEnv, k: number, at: Omit<SourcePlace, 'follow'>): boolean {
  const mix = mixOf(L);
  if (mix >= 1) { runEffectsFully(off, fx, L, env, k, at); return false; }
  const { width: w, height: h } = off.canvas, orig = env.pool.get(w, h), done = env.pool.get(w, h);
  try {
    orig.drawImage(off.canvas, 0, 0);
    runEffectsFully(off, fx, L, env, k, at);
    const filter = filterOf(fx, env, k);
    done.save(); if (filter) done.filter = filter; done.drawImage(off.canvas, 0, 0); done.restore();
    off.save(); off.setTransform(1, 0, 0, 1, 0, 0); off.clearRect(0, 0, w, h);
    off.globalAlpha = 1 - mix; off.drawImage(orig.canvas, 0, 0);
    off.globalCompositeOperation = 'lighter'; off.globalAlpha = mix; off.drawImage(done.canvas, 0, 0);
    off.restore();
  } finally { env.pool.release(orig); env.pool.release(done); }
  return true;
}

function runEffectsFully(off: CanvasRenderingContext2D, fx: LayerFx, L: EvaluatedLayer, env: DrawEnv, k: number, at: Omit<SourcePlace, 'follow'>) {
  const fail = (type: string, err: unknown) => {
    if (!env.onError) throw err;
    env.onError(L.id, new Error(`effect ${type}: ${(err as Error).message}`));
  };
  let run: LayerFx = [];
  const flush = () => {
    if (!run.length) return;
    const chain = run;
    run = [];
    // the layers named by the effects' layer props, drawn alone beside it
    const held: CanvasRenderingContext2D[] = [];
    try {
      // each effect's passes, and which effect each step is (a step that fails is told by its effect)
      const owner: number[] = [];
      const steps = chain.flatMap(({ e, type }, n) => {
        const layers: Record<string, CanvasImageSource | null> = {}, grids: Record<string, [number, number, number]> = {};
        // an effect with a \`follow\` prop set to 'layer' reads its sources as they sit on the treated layer
        const follow = e.props.follow === 'layer';
        for (const [name, d] of Object.entries(type!.props)) {
          // what is already drawn under the layer, in the same pixels (plan H4)
          if (d.type === 'layer' && d.reads === 'under') { layers[name] = at.under ?? null; continue; }
          // the layer as it was at the effect's start (plan H7.3)
          if (d.type === 'layer' && d.reads === 'before') { layers[name] = at.before ?? null; continue; }
          // the layer at other times, side by side, and how they sit (plan H11)
          if (d.type === 'layer' && d.reads === 'frames') { const f = at.frames?.get(e); layers[name] = f?.canvas ?? null; if (f) grids[`${name}:grid`] = f.grid; continue; }
          if (d.type !== 'layer' || typeof e.props[name] !== 'string' || e.props[name] === L.id) continue;
          const c = layerPicture(off, e.props[name] as string, env, { ...at, follow });
          if (c) held.push(c);
          layers[name] = c?.canvas ?? null;
        }
        const mine = effectSteps(type!.gl!, type!.props, Object.keys(grids).length ? { ...e.props, ...grids } : e.props, layers);
        owner.push(...mine.map(() => n));
        return mine;
      });
      glChain(off, steps, env.t ?? 0, k, layerInfo(off, L, env, at.place), lutsOf(env, L.id), env.onError ? (i, err) => fail(chain[owner[i]].e.type, err) : undefined);
    } catch (err) {
      fail(chain.map((x) => x.e.type).join(' + '), err);
    } finally {
      for (const c of held) env.pool.release(c);
    }
  };
  /**
   * A transition alone (plan G5.1): its progress run through its curve, backwards when reversed (the two shots
   * swapped, so each keeps its place), its pattern mirrored (the pictures flipped in, the result flipped back)
   */
  const transition = ({ e, type }: LayerFx[number]) => {
    const held: CanvasRenderingContext2D[] = [];
    const take = (c: CanvasRenderingContext2D | null) => { if (c) held.push(c); return c; };
    try {
      const { width: w, height: h } = off.canvas, mirror = e.props.mirror === 'horizontal' ? 'h' : e.props.mirror === 'vertical' ? 'v' : null;
      const blank = () => { const c = take(env.pool.get(w, h))!; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h); return c; };
      const flip = (c: CanvasRenderingContext2D) => {
        if (!mirror) return;
        const copy = blank();
        copy.drawImage(c.canvas, 0, 0);
        c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h);
        c.setTransform(mirror === 'h' ? -1 : 1, 0, 0, mirror === 'v' ? -1 : 1, mirror === 'h' ? w : 0, mirror === 'v' ? h : 0);
        c.drawImage(copy.canvas, 0, 0); c.restore();
      };
      const follow = e.props.follow === 'layer', layers: Record<string, CanvasImageSource | null> = {};
      for (const [name, d] of Object.entries(type!.props)) {
        // its sound effect is a layer it names, not a picture it reads (plan G7)
        if (d.type !== 'layer' || name === 'sfx' || typeof e.props[name] !== 'string' || e.props[name] === L.id) continue;
        const c = take(layerPicture(off, e.props[name] as string, env, { ...at, follow }));
        layers[name] = c?.canvas ?? null;
      }
      // what it runs with (plan G6): the outgoing shot, the layer under it (this one laid over it), a colour, nothing
      const other = transitionOther(e), edge = transitionEdge(e), them = blank();
      if (other === 'colour') { them.fillStyle = typeof e.props.colour === 'string' ? e.props.colour : '#000000'; them.fillRect(0, 0, w, h); }
      else if (other !== 'empty' && layers.from) them.drawImage(layers.from, 0, 0);
      const info = layerInfo(off, L, env, at.place), d = Number(e.props.duration) || 0;
      // an exit runs up to the layer's out point: its time counted from the start of its window there
      const lt = (env.t ?? 0) - (L.layer.in ?? 0) - (edge === 'out' ? (info.duration ?? 0) - d : 0);
      // over the layer under it, only inside its window (outside, that layer is drawn as ever: inTransition)
      const own = blank();
      if (other === 'over' && lt >= 0 && lt < d) own.drawImage(them.canvas, 0, 0);
      own.drawImage(off.canvas, 0, 0);
      // an entrance runs from them to it, an exit from it to them; reversed, the other way, backwards (each keeps its place)
      let [from, to] = edge === 'out' ? [own, them] : [them, own];
      if (e.props.reversed === true) [from, to] = [to, from];
      flip(from); flip(to);
      off.save(); off.setTransform(1, 0, 0, 1, 0, 0); off.clearRect(0, 0, w, h); off.drawImage(to.canvas, 0, 0); off.restore();
      layers.from = from.canvas;
      for (const [name, c] of Object.entries(layers)) if (name !== 'from' && c) { const m = blank(); m.drawImage(c, 0, 0); flip(m); layers[name] = m.canvas; }
      // the shader reads its progress as uLayerTime over its duration: the time it is given carries the curve
      const p = transitionProgress(lt, d, { curve: e.props.curve });
      glChain(off, effectSteps(type!.gl!, type!.props, e.props, layers), env.t ?? 0, k, { ...info, in: (env.t ?? 0) - (e.props.reversed === true ? 1 - p : p) * d }, lutsOf(env, L.id), env.onError ? (_, err) => fail(e.type, err) : undefined);
      flip(off);
    } catch (err) {
      fail(e.type, err);
    } finally {
      for (const c of held) env.pool.release(c);
    }
  };
  /** a morph (plan G9): the layer's picture is the two scenes blended, drawn in its place as its own composition would be */
  const morph = ({ e }: LayerFx[number]) => {
    const from = e.props.from, d = Number(e.props.duration) || 0, size = env.host(L.id).compositionSize?.(String(L.props.comp ?? ''));
    if (typeof from !== 'string' || !env.morph || !size) return;
    const lt = (env.t ?? 0) - (L.layer.in ?? 0);
    // outside its window the layer is its own scene, as drawn
    if (lt < 0 || lt >= d) return;
    const p = transitionProgress(lt, d, { curve: e.props.curve, reversed: e.props.reversed });
    const copy = env.pool.get(off.canvas.width, off.canvas.height);
    try {
      copy.setTransform(1, 0, 0, 1, 0, 0); copy.clearRect(0, 0, copy.canvas.width, copy.canvas.height);
      copy.setTransform(at.place.multiply(new DOMMatrix().translate(-size.width / 2, -size.height / 2)));
      if (!env.morph(copy, L, from, p, String(e.props.links ?? ''))) return;
      copy.setTransform(1, 0, 0, 1, 0, 0);
      off.save(); off.setTransform(1, 0, 0, 1, 0, 0); off.clearRect(0, 0, off.canvas.width, off.canvas.height); off.drawImage(copy.canvas, 0, 0); off.restore();
    } catch (err) { fail(e.type, err); } finally { env.pool.release(copy); }
  };
  for (const x of fx) {
    if (x.e.type === 'fx.morph') { flush(); morph(x); continue; }
    if (usesGl(x.type!, env) && isTransitionType(x.e.type) && x.type!.transition) { flush(); transition(x); continue; }
    if (usesGl(x.type!, env)) { run.push(x); continue; }
    // an effect drawn by the canvas's filter is laid with the picture (filterOf)
    if (x.type!.canvas2d?.filter && !x.type!.canvas2d.apply) continue;
    flush();
    try { x.type!.canvas2d?.apply?.(off, x.e.props, k, env.host(L.id)); } catch (err) { fail(x.e.type, err); }
  }
  flush();
}

/** what a layer's GLSL effects read of it (plan B27): its box in the picture (`place`: its space there), its time, its seed */
function layerInfo(off: CanvasRenderingContext2D, L: EvaluatedLayer, env: DrawEnv, place: DOMMatrix): LayerInfo {
  const host = env.host(L.id), { width: w, height: h } = off.canvas;
  let box: [number, number, number, number] = [0, 0, w, h];
  // its shape's own box, and for a group its layers' (plan H3: a group's reflection falls under its layers)
  const b = (() => { try { return shapeBox(L, env, place); } catch { return null; } })();
  if (b && Number.isFinite(b.x + b.y + b.w + b.h) && b.w > 0 && b.h > 0) box = [b.x, b.y, b.x + b.w, b.y + b.h];
  const start = L.layer.in ?? 0;
  return { in: start, aspect: host.width / host.height, frame: host.frame, duration: Math.max(0, (L.layer.out ?? host.duration) - start), seed: seedOf(L.id), box };
}

/** draw layers over what the context already holds (nested compositions) */
/**
 * The shots a transition draws from at this instant (plan G2.3): each is in the transition's picture already
 * (its `from`), so it is not drawn again under it, where a shot with transparent parts would show twice. Before
 * the transition starts the shot is drawn as ever; once it ends the shot has ended too (its overlap).
 */
export function inTransition(layers: readonly EvaluatedLayer[], t: number | undefined, compDuration: number | ((L: EvaluatedLayer) => number) = Infinity): Set<string> {
  const out = new Set<string>();
  if (t === undefined) return out;
  for (const L of layers) for (const e of L.effects) {
    if (!isTransitionType(e.type)) continue;
    // with nothing or a colour, it reads no other layer (plan G6)
    if (transitionOther(e) === 'colour' || transitionOther(e) === 'empty') continue;
    const from = e.props.from, d = Number.isFinite(Number(e.props.duration)) ? Number(e.props.duration) : 0;
    // an exit runs up to the layer's out point
    const lt = transitionEdge(e) === 'out' ? t - ((L.layer.out ?? (typeof compDuration === 'number' ? compDuration : compDuration(L))) - d) : t - (L.layer.in ?? 0);
    if (typeof from === 'string' && from !== L.id && lt >= 0 && lt < d) out.add(from);
  }
  return out;
}

export function drawLayers(ctx: CanvasRenderingContext2D, layers: EvaluatedLayer[], env: DrawEnv) {
  const drawn = inTransition(layers, env.t, (L) => env.host(L.id).duration);
  for (const L of layers) {
    if (drawn.has(L.id)) continue;
    if (L.node.composes === 'adjust') adjustOver(ctx, L, env);
    else drawLayer(ctx, L, env);
  }
}

/**
 * An adjustment layer: everything already drawn on the context is run once
 * more through the layer's effects, then composited back with its opacity and
 * blend mode. The frame is copied only when such a layer exists and carries
 * effects — a composition without one pays nothing.
 */
function adjustOver(ctx: CanvasRenderingContext2D, L: EvaluatedLayer, env: DrawEnv) {
  const fx = L.effects
    .map((e) => ({ e, type: env.registry.hasEffect(e.type) ? env.registry.effect(e.type) : null }))
    .filter((x) => x.type?.stage === 'layer' && (x.type.canvas2d || x.type.gl));
  if (!fx.length || L.transform.opacity <= 0) return;
  const { width: w, height: h } = ctx.canvas;
  const off = env.pool.get(w, h);
  off.drawImage(ctx.canvas, 0, 0);
  // effect sizes are in composition pixels: they follow the render scale
  const k = env.scale ? (env.scale[0] + env.scale[1]) / 2 : 1;
  const baked = runEffects(off, fx, L, env, k, { place: ctx.getTransform().multiply(localMatrix(L.transform)) });
  const filter = baked ? '' : filterOf(fx, env, k);
  const a = ctx.globalAlpha * L.transform.opacity;
  // its masks say where it treats (a face darkened, a plate blurred): their coverage, in the layer's place
  let mask: CanvasRenderingContext2D | null = null;
  if (L.masks?.length) {
    mask = env.pool.get(w, h);
    mask.fillStyle = '#FFFFFF';
    mask.fillRect(0, 0, w, h);
    applyMasks(mask, L.masks, ctx.getTransform().multiply(localMatrix(L.transform)), env);
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (L.layer.blend && L.layer.blend !== 'normal') {
    // another blend: the treated picture composed over what is drawn, as an adjustment in "screen" is expected to
    let treated = off;
    if (mask) { treated = env.pool.get(w, h); if (filter) treated.filter = filter; treated.drawImage(off.canvas, 0, 0); treated.filter = 'none'; treated.globalCompositeOperation = 'destination-in'; treated.drawImage(mask.canvas, 0, 0); }
    ctx.globalAlpha = a;
    ctx.globalCompositeOperation = BLEND[L.layer.blend];
    if (filter && !mask) ctx.filter = filter;
    ctx.drawImage(treated.canvas, 0, 0);
    if (treated !== off) env.pool.release(treated);
  } else {
    // normal: the treated picture replaces what is drawn, mixed by the opacity (original × (1 − a) + treated × a,
    // premultiplied: 'lighter' adds); drawn over it, a blur's soft edge or a shift would let the sharp original through
    let treated = off;
    if (filter) { treated = env.pool.get(w, h); treated.filter = filter; treated.drawImage(off.canvas, 0, 0); treated.filter = 'none'; }
    const mix = env.pool.get(w, h);
    mix.globalCompositeOperation = 'copy';
    mix.globalAlpha = 1 - a;
    mix.drawImage(ctx.canvas, 0, 0);
    mix.globalCompositeOperation = 'lighter';
    mix.globalAlpha = a;
    mix.drawImage(treated.canvas, 0, 0);
    ctx.globalAlpha = 1;
    if (mask) {
      // inside the masks the mix, outside the picture as it was: original × (1 − m) + mix × m
      mix.globalCompositeOperation = 'destination-in';
      mix.globalAlpha = 1;
      mix.drawImage(mask.canvas, 0, 0);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.drawImage(mask.canvas, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
    } else ctx.globalCompositeOperation = 'copy';
    ctx.drawImage(mix.canvas, 0, 0);
    env.pool.release(mix);
    if (treated !== off) env.pool.release(treated);
  }
  ctx.restore();
  env.pool.release(off);
  if (mask) env.pool.release(mask);
}

/**
 * The layers through the composition's 2.5D camera: each root layer at its
 * depth d is scaled by zoom · p / (p + d) around the point the camera looks
 * at, so far layers move less (parallax), and blurred by its distance to the
 * focus. Children follow their parent.
 */
function drawThroughCamera(ctx: CanvasRenderingContext2D, frame: EvaluatedFrame, env: DrawEnv) {
  const cam = frame.camera!, { width: W, height: H } = frame.comp;
  const k = env.scale ? (env.scale[0] + env.scale[1]) / 2 : 1;
  const place = (L: EvaluatedLayer) => cameraPlace(L, cam, W, H);
  // a root layer drawn alone for an effect (a matte, a displacement map) goes through the camera too, so it lines up with what it shapes
  const roots = new Set(frame.comp.order);
  const seen: DrawEnv = { ...env, perspective: cam.perspective, layerAt: (id) => { const L = env.layerAt?.(id) ?? null; return L && roots.has(id) ? place(L) : L; } };
  const drawn = inTransition(frame.layers, env.t, frame.comp.duration);
  for (const L of frame.layers) {
    if (drawn.has(L.id)) continue;
    const placed = place(L);
    if (!placed) continue;
    const d = L.transform.depth ?? 0;
    const blur = cam.blur > 0 ? (cam.blur * Math.abs(d - cam.focus)) / 1000 : 0;
    // an adjustment treats what is already drawn, where it is: the camera does not move it
    if (L.node.composes === 'adjust') adjustOver(ctx, L, env);
    else drawLayer(ctx, placed, blur > 0.25 ? { ...seen, depthBlur: blur * k } : seen);
  }
}

/** the layers of a frame over what the context holds, through its composition's camera when it has one (nested compositions too) */
export function drawComposed(ctx: CanvasRenderingContext2D, frame: EvaluatedFrame, env: DrawEnv) {
  if (frame.camera) drawThroughCamera(ctx, frame, env);
  else drawLayers(ctx, frame.layers, env);
}

/** how far the background's vignette darkens, in the frame's shorter side from its middle (the compositor's smoothstep(1.35, 0.25, d)) */
const VIGNETTE_REACH = 1.35;

/** whether a layer of the frame (or a child of a group, drawn straight into it) has a blend mode */
const blends = (layers: EvaluatedLayer[]): boolean => layers.some((L) => L.layer.visible !== false && ((L.layer.blend && L.layer.blend !== 'normal') || blends(L.children)));

/**
 * The background painted in the scene, when the frame has one and a visible
 * layer blends ("add", "screen"…): over the transparent scene it would have
 * nothing to blend with, and over the compositor's plate it comes too late.
 * The colours of a radial gradient from the middle out, its vignette in
 * them (the compositor's own curve, in linear light); null when the
 * compositor lays the plate as before.
 */
export function scenePlate(frame: EvaluatedFrame, bg: [number, number, number] | null, vignette: number): string[] | null {
  if (!bg || !blends(frame.layers)) return null;
  const smooth = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  const n = vignette > 0 ? 24 : 2;
  return Array.from({ length: n }, (_, i) => {
    const v = 1 + (smooth(VIGNETTE_REACH, 0.25, (i / (n - 1)) * VIGNETTE_REACH) - 1) * vignette;
    const [r, g, b] = bg.map((c) => Math.round(255 * linearToSrgb(srgbToLinear(c / 255) * v)));
    return `rgb(${r},${g},${b})`;
  });
}

/** clear the canvas and draw the frame's layers (the background plate is the compositor's job, unless env.plate puts it in the scene) */
export function drawFrame(ctx: CanvasRenderingContext2D, frame: EvaluatedFrame, env: DrawEnv) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if (env.plate?.length) {
    const { width: w, height: h } = ctx.canvas, g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, VIGNETTE_REACH * Math.min(w, h));
    env.plate.forEach((c, i) => g.addColorStop(i / (env.plate!.length - 1), c));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  if (env.scale) ctx.setTransform(env.scale[0], 0, 0, env.scale[1], 0, 0);
  drawComposed(ctx, frame, env);
}
