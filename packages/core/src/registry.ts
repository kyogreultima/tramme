// The open vocabulary: every layer type is a node plugin that declares the
// schema of its properties and how to draw itself. The editor's inspector is
// generated from these schemas, the validator checks documents against them,
// and the evaluator fills in their defaults. Effects follow the same shape.
// Plugins may also bring authoring tools for the assistant (tools.ts).

import { markTransition, TRANSITION_SETTINGS, transitionTypeProblem } from './transition-effects.ts';
import type { Asset, ColorSpace, Layer, Vec2 } from './types.ts';
import { BUILTIN_MODIFIERS, type ModifierType } from './modifiers.ts';
import { motion } from './motion-presets.ts';
import type { fitText } from './text-fit.ts';
import type { graphemes, textUnits } from './graphemes.ts';
import type { animatorStates } from './text-animator.ts';
import type { layoutDirection, mirrorCanvas } from './direction.ts';
import { TOOL_NAME, type AiNotes, type KitType, type PromptType, type ToolType } from './tools.ts';
import type { CheckType } from './checks.ts';
import type { Instance } from './components.ts';

export type PropType =
  | 'number' | 'vec2' | 'bool'
  | 'color'        // CSS colour or '@token'
  | 'paint'        // colour, gradient or null
  | 'enum' | 'string' | 'text'
  | 'ease'         // EaseSpec
  | 'path'         // PathValue
  | 'asset'        // asset id
  | 'assets'       // ordered list of asset ids (the drawings of a sequence)
  | 'comp'         // composition id (nested compositions)
  | 'layer'        // id of another layer of the composition (mattes, displacement)
  | 'json';        // free value, not interpolated

/** every property type the engine knows, as a list (a plugin's settings are checked against it) */
export const PROP_TYPES: readonly PropType[] = ['number', 'vec2', 'bool', 'color', 'paint', 'enum', 'string', 'text', 'ease', 'path', 'asset', 'assets', 'comp', 'layer', 'json'];

export interface PropDef {
  type: PropType;
  default: unknown;
  label?: string;
  /** inspector section */
  group?: string;
  description?: string;
  min?: number;
  max?: number;
  step?: number;
  unit?: 'px' | 'deg' | '%' | 'em' | 's' | 'x' | 'dB' | 'LUFS' | 'BPM';
  /** enum values */
  options?: readonly string[];
  /** asset props: accepted asset type */
  assetType?: string;
  /**
   * asset props of a shipped pack's node: the data file beside the pack (plugins/<pack>/<file>) this
   * asset is when the layer is added from the menu, copied into the project as assets/<pack>/<file>,
   * as the pack's own tool does (plan C6)
   */
  packFile?: string;
  /**
   * json props: how the inspector edits it (plan C8), when its value does not say it (an empty list):
   * rows under columns, a list, colour swatches, a field per key, or a few numbers side by side
   */
  shape?: 'table' | 'list' | 'colors' | 'keyvalue' | 'point' | 'size3' | 'box';
  /** json props with a shape: what its elements are, one setting (a list of numbers) or the columns of a row */
  items?: PropDef | Record<string, PropDef>;
  /** true: kept in the document but not offered as a row of the inspector (a property another section edits) */
  hidden?: boolean;
  /**
   * a layer property the renderer fills itself: 'under', the picture already drawn under the layer (frosted glass,
   * plan H4); 'before', the layer itself as it was drawn at the effect's `start` (s of the layer's time), without
   * its effects (a datamosh, plan H7.3); 'frames', the layer drawn as it was (its masks, the effects before this one) at each of the times its
   * effect's `frames()` gives, side by side in one picture (`uniform vec3 u_<name>_grid`: its columns, its rows and how
   * many; the GLSL library's `<frames>` reads one: plan H11)
   */
  reads?: 'under' | 'before' | 'frames';
  /** a json list of [x, y] points an effect's GLSL reads as \`uniform vec2 u_<name>[glPoints]\` and \`u_<name>_count\` (plan H8.4) */
  glPoints?: number;
  /** false: static only (no keyframes, expression or link) */
  animatable?: boolean;
  /** null accepted as a value (paint: no fill) */
  nullable?: boolean;
  /**
   * a 'layer' prop that holds this layer's end to another (plan J1.3): while it names a layer of the same group, the
   * vec2 prop named here is set where a line from the other end meets that layer's box, on the side facing it
   * (linkEnds, the rule of the diagrams' links); `attachGap` names the number prop that keeps that many px clear
   */
  attach?: string;
  attachGap?: string;
  /** a text prop that also takes a list of runs in several styles (the text layer's text: plan I3) */
  rich?: boolean;
  /** text props: edited as code (monospace); path props: a tone curve (points in 0..1, a curve editor, a 1D texture in GL effects); vec2 props: a colour wheel (its angle the hue, its length the amount, up to 1) */
  /** 'curve': a tone curve (x and y 0..1); 'hue-curve': a curve over the hues (x the hue around the circle, 0.5 leaving it as it is); 'wheel': a vec2 on a colour wheel; 'picture': a layer prop that reads a picture (the inspector also offers to import one) */
  format?: 'code' | 'curve' | 'hue-curve' | 'wheel' | 'picture' | 'column';
  /** a string prop with format 'column': the asset prop of the same layer whose table it names a column of (plan P3) */
  columnsOf?: string;
  /**
   * number props: the evaluated layer also carries, under this name, the
   * integral of the value from the layer's in point to t (a speed curve's
   * elapsed file time): exact for a static value, by fixed steps otherwise
   */
  integral?: string;
}

export type PropSchema = Record<string, PropDef>;

export type Paint =
  | string
  | { type: 'linear'; from: Vec2; to: Vec2; stops: [number, string][]; space?: ColorSpace }
  | { type: 'radial'; center: Vec2; radius: number; stops: [number, string][]; space?: ColorSpace }
  /** a conic (angular) gradient round `center`, its first stop at `angle` degrees (0: straight up), clockwise (plan J9.1) */
  | { type: 'conic'; center: Vec2; angle: number; stops: [number, string][]; space?: ColorSpace }
  /** a mesh gradient (plan J9.2): a grid of `columns` × `rows` colours (2 to 4 each way, row by row) spread over `box` [x, y, w, h], each colour mixed smoothly into its neighbours */
  | { type: 'mesh'; box: [number, number, number, number]; columns: number; rows: number; colors: string[]; space?: ColorSpace }
  /** a pattern (plan J9.3): an image of the project repeated (`both` ways, `across`, `down` or `none`), `scale` times its own size, moved by `offset` */
  | { type: 'pattern'; asset: string; scale: number; offset: Vec2; repeat?: PatternRepeat }
  /** an image of the project framed in the layer's box as an image layer frames it (plan J10): `fit`, and `focus` the point of the image kept at the box's middle (0 to 1) */
  | { type: 'image'; asset: string; fit: ImageFit; focus: Vec2 }
  | null;

export const IMAGE_FITS = ['cover', 'contain', 'fill', 'none'] as const;
export type ImageFit = (typeof IMAGE_FITS)[number];

/** where an image of `iw` × `ih` is drawn to frame it in a box (the image layer's own framing, plan J10): its top left and its scale each way */
export function frameImage(iw: number, ih: number, box: { x: number; y: number; w: number; h: number }, fit: ImageFit, focus: Vec2): { x: number; y: number; sx: number; sy: number } {
  const { x, y, w, h } = box;
  const s = fit === 'cover' ? Math.max(w / iw, h / ih) : fit === 'contain' ? Math.min(w / iw, h / ih) : 1;
  const sx = fit === 'fill' ? w / iw : s, sy = fit === 'fill' ? h / ih : s;
  let ox = x + w / 2 - iw * focus[0] * sx, oy = y + h / 2 - ih * focus[1] * sy;
  // covering, it never shows past its own edges
  if (fit === 'cover') { ox = Math.min(x, Math.max(x + w - iw * sx, ox)); oy = Math.min(y, Math.max(y + h - ih * sy, oy)); }
  return { x: ox, y: oy, sx, sy };
}

export const PATTERN_REPEATS = ['both', 'across', 'down', 'none'] as const;
export type PatternRepeat = (typeof PATTERN_REPEATS)[number];

/** a gradient made of stops (not a mesh) */
export type StopGradient = Extract<Paint, { stops: [number, string][] }>;
/** the colours a gradient is made of: its stops', or its mesh's (plan J9.2); a pattern has none of its own */
export const paintColors = (p: Exclude<Paint, string | null>): string[] => (p.type === 'mesh' ? p.colors : p.type === 'pattern' || p.type === 'image' ? [] : p.stops.map((s) => s[1]));

/** a path as in Lottie: vertices, in and out tangents relative to each vertex (optional: straight lines) */
export interface PathValue {
  v: Vec2[];
  i?: Vec2[];
  o?: Vec2[];
  closed?: boolean;
  /** its other contours, filled with it as one shape (the holes of a letter, plan I7): the first contour alone is edited by hand */
  contours?: PathValue[];
}

export interface Rect { x: number; y: number; w: number; h: number }

/**
 * A video asset as the renderer loads it: frames are decoded on demand, so a
 * frame may not be ready when a layer draws. frameAt gives the nearest frame
 * already decoded (exact or not); request decodes the exact one.
 */
export interface VideoAsset {
  width: number;
  height: number;
  /** seconds */
  duration: number;
  hasAudio: boolean;
  frameAt(t: number): { image: CanvasImageSource | null; exact: boolean };
  /**
   * Decodes the frame at t. 'ahead': asked before it is shown (a playback's
   * next frames, the next shot before its cut), it never takes over the
   * reader a playback is on; 'side': from outside the picture (the timeline's
   * thumbnails), on a decoder of its own.
   */
  request(t: number, kind?: 'shown' | 'ahead' | 'side'): Promise<void>;
  /** a picture of `image` (one frameAt gave) at width x height, made quickly on the graphics card; null when it cannot: draw `image` itself */
  quickPicture?(image: CanvasImageSource, width: number, height: number): CanvasImageSource | null;
  /**
   * The size, in canvas pixels, the frame at t lands on: told before it is
   * drawn (even while it is still missing). A host that carries the frames
   * elsewhere (the plugins' sandbox) sends them no bigger than that.
   */
  drawnAt?(t: number, width: number, height: number): void;
}

/** what a node sees while it loads or draws */
export interface Host {
  layerId: string;
  /** a text sized and broken to a width, as the recipes do it (fitText, plan C1): give `measure` from the canvas being drawn on */
  fitText?: typeof fitText;
  /** the letters of a text as a reader counts them (an emoji family, an accented letter: one each; plan C11) */
  graphemes?: typeof graphemes;
  /** the pieces a line moves by: letters, or words where letters join (Arabic, Devanagari, Thai), and whether it reads right to left (plan C11) */
  textUnits?: typeof textUnits;
  /** what a text's animators do to each of its pieces (plan I5): a node that moves its own letters (a pack's) moves them as the text layer does */
  animatorStates?: typeof animatorStates;
  /** a canvas drawn in a mirror whose writing stays readable (plan I11): a module laid out for the left, drawn for the right */
  mirror?: typeof mirrorCanvas;
  /** a module's direction (plan I11): as its prop asks, or (auto) the project's language's */
  layoutDirection?: typeof layoutDirection;
  /** in point of the layer (composition time, s) */
  layerIn?: number;
  /** out point of the layer (composition time, s): where an exit ends */
  layerOut?: number;
  /** the project's language (meta.lang, plan I10): its capitals, its word breaks */
  lang?: string;
  /** the project's colours, its colour tokens in order (plan P5.4): for a node drawn in them */
  palette?: readonly string[];
  /** composition time (s), frame index at the composition rate */
  t: number;
  /**
   * During motion blur, how far this sub-frame is from the frame's own time
   * (s). Footage holds its frame across the shutter (it carries its own blur):
   * a video reads its picture at t − shutter, or two of its frames would blend.
   */
  shutter?: number;
  /**
   * During a fast motion blur (one picture, blurred along each layer's move),
   * how long the shutter stays open (s of this composition's time): a node
   * that draws another composition passes that composition's local times at
   * the shutter's two edges to drawComposition, so what moves inside is
   * blurred too.
   */
  shutterSpan?: number;
  /** the picture may be drawn quickly, a little less finely: the preview while it plays or follows a drag (exports and still frames never) */
  quick?: boolean;
  frame: number;
  fps: number;
  width: number;
  height: number;
  duration: number;
  /** the loaded resource of an asset: HTMLImageElement / ImageBitmap, module namespace, JSON, FontFace family */
  asset<T = unknown>(id: string): T;
  /** the asset's entry in the document (type, src, box...) */
  assetInfo(id: string): Asset;
  /** URL of an asset file, resolved against the document */
  assetUrl(id: string): string;
  /**
   * Something this frame needs is still loading (a video frame being decoded):
   * the picture is drawn with what is there, and drawn again once it has
   * arrived. Exports wait for it; the preview redraws.
   */
  defer?(pending: Promise<unknown>): void;
  /**
   * draw another composition of the document at its local time t, from (0, 0) (nested compositions), read through an instance when it is a component; false when something in it was still loading (deferred).
   * `edges`: its local times at the shutter's edges (shutterSpan), for the fast motion blur of what moves inside it
   */
  drawComposition?(ctx: CanvasRenderingContext2D, compId: string, t: number, instance?: Instance, edges?: [number, number]): boolean | void;
  /** size and duration of a composition of the document */
  compositionSize?(compId: string): { width: number; height: number; duration: number } | null;
  /**
   * draw another layer of the composition at this instant, alone, as it
   * appears in the frame (its transform, effects and parents), even when it
   * is hidden: the context is in frame pixels (layer inputs of effects)
   */
  drawLayer?(ctx: CanvasRenderingContext2D, layerId: string): void;
  /** another layer of the composition at this instant: its evaluated props and transform (in its parent's space), its in and out points, or null */
  layer?(layerId: string): { props: Record<string, unknown>; transform: { anchor: Vec2; position: Vec2; scale: Vec2; rotation: number; opacity: number }; in: number; out: number } | null;
  /** the state of this layer's simulation at this frame (nodes with `simulate`) */
  state?<T = unknown>(): T;
  /** one of this layer's own props at another composition time (an emitter reading its rate, and its particles' settings at their birth) */
  valueAt?(prop: string, t: number): unknown;
}

/** what a node's SVG export reads besides its props: the composition's size, the content of a JSON asset (null when it is not there) */
export interface SvgHost {
  width: number;
  height: number;
  json(assetId: string): unknown;
}

export interface NodeType<P = any> {
  type: string;
  title: string;
  category: string;
  description?: string;
  /** notes for the assistant */
  ai?: AiNotes;
  props: PropSchema;
  /** accepts children (rendered in the node's local space) */
  container?: boolean;
  /** its children are the shapes it combines (plan J4): not drawn themselves, their outlines handed to it as `$path` */
  shapeChildren?: boolean;
  /** props set when the layer is added from a menu: an example that shows what it does (a written formula, the paper on its way), where the defaults draw nothing (plan C6) */
  added?: Partial<P>;
  /** length settings (numbers, or sizes as [w, h]) scaled when the layer is added, so it looks the same in any frame: their defaults are right for a frame whose shorter side is `at` pixels (plan C7) */
  sized?: { at: number; props: string[] };
  /** composes the layers drawn under it instead of drawing (an adjustment layer: its effects apply to what is below) */
  composes?: 'adjust';
  /**
   * The node lays a single coat of paint (a picture, a fill alone, a stroke
   * alone): at a partial opacity it is drawn straight onto the frame. A node
   * that lays more (a fill and a stroke, a card and its text) is drawn alone
   * first, then laid down at its opacity, so its coats do not show through
   * each other during a fade. Without it, the node is taken as laying more.
   */
  flat?: boolean | ((props: P) => boolean);
  /** once per layer, before the first frame; props evaluated at the layer's in point */
  load?(props: P, host: Host): Promise<void> | void;
  /** a playback is about to show the layer at host.t (its next frames, or its first one before its in point): bring in what that frame shows, so it does not wait for it */
  ahead?(props: P, host: Host): void;
  /** outline of the layer in local space: makes it usable as a clip, and selectable in the viewport */
  path?(props: P, host: Host): Path2D | null;
  /**
   * The node's drawing as a path value (plan J1): a shape made of curves, drawn, measured for the stroke that draws
   * itself, written to SVG and Lottie as a path, like `shape.path`. A node that gives it may leave `path`, `bounds` and
   * its exports to it.
   */
  outline?(props: P): PathValue;
  /**
   * A simulation: a state carried from frame to frame (springs, ropes,
   * flocks, trails), computed in order from the layer's in point at the
   * composition's frame rate, so any frame can be rendered in any order and
   * always gives the same picture. `init` gives the state at the in point,
   * `step` the next one from the previous: a new object, never the given one
   * changed (earlier states are kept). Rendering reads it with host.state().
   */
  simulate?: { init(props: P, host: Host): unknown; step(state: any, props: P, dt: number, host: Host): unknown };
  bounds?(props: P, host: Host): Rect | null;
  /**
   * The box of everything the node draws, in its local space, when it reaches
   * past `bounds` (a thick stroke, a mitred corner, particles flying off):
   * the renderer runs effects over it. Null: it may draw anywhere (the whole
   * frame). Without it, the renderer takes `bounds` grown by half of a
   * `strokeWidth` prop and a margin for glyphs and antialiasing.
   */
  inkBounds?(props: P, host: Host): Rect | null;
  /**
   * Points the viewport lets the user drag, in the layer's local space, each
   * editing one property: 'point' sets a vec2 property to the point; 'distance'
   * sets a number property to the distance from `from` (the origin by
   * default), times `factor`.
   */
  handles?(props: P): Handle[];
  /** how the node goes into vector exports, where code cannot run: SVG markup in local space, Lottie shape items (static) */
  export?: { svg?(props: P, host?: SvgHost): string; lottie?(props: P): unknown[] };
  render: {
    canvas2d?(ctx: CanvasRenderingContext2D, props: P, host: Host): void;
    /**
     * A WebGL2 service of the node's own: `g` is the node type's context, kept
     * from frame to frame (uploaded meshes, compiled programs). The node draws
     * `g.width` × `g.height` canvas pixels (viewport 0, 0 to them: the canvas,
     * shared by the type's layers, may be larger); that picture is drawn into
     * the layer after the call, over `area` (its bounds, in the layer's local
     * space, composition pixels).
     */
    gl?(g: NodeGL, props: P, host: Host, area: Rect): void;
  };
}

/**
 * One node type's WebGL2 drawing service: its own canvas and context (lost
 * contexts are restored transparently), programs cached per source, textures
 * made and released by the node.
 */
export interface NodeGL {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  gl: WebGL2RenderingContext;
  /** the picture to draw for this layer, in canvas pixels, from the bottom left (GL's origin) */
  width: number;
  height: number;
  /** a compiled program for this fragment (and vertex) source, made once */
  program(frag: string, vert?: string): WebGLProgram;
  /** a texture of a picture, linear, clamped; the node deletes it when done */
  texture(src: TexImageSource): WebGLTexture;
}

export interface Handle {
  prop: string;
  at: Vec2;
  kind?: 'point' | 'distance';
  from?: Vec2;
  factor?: number;
  /** a distance along one axis of the layer only (a column's width, a box's height: plan I1) */
  axis?: 'x' | 'y';
  /** the smallest value it gives */
  min?: number;
}

/**
 * A point of an effect the editor shows on the picture to be dragged (plan H8.4): where it is in fractions of the
 * layer's box (0, 0 its top left), and which setting it moves (a vec2, or the entry `index` of a points list)
 */
export interface EffectHandle {
  prop: string;
  at: Vec2;
  index?: number;
  /** what `at` is in: fractions of the layer's box (the default), or the composition's pixels (a corner pin: plan K16) */
  space?: 'box' | 'composition';
}

/** a ready-made layer of the add menu (a node with its props, effects and transform), or a stack of effects to push onto the selected layers at once */
export interface PresetType {
  name: string;
  title?: string;
  /** the add menu's section */
  category?: string;
  description?: string;
  /** the layer to add (centred in the composition when it has no position); its children are not supported */
  layer?: Omit<Layer, 'children'>;
  /**
   * true: the layer's numbers are shares of the composition, so it fits any size (plan C19): its
   * position (and keys) as fractions of the width and the height ([0.5, 0.5] the middle); every length
   * (a prop or an effect setting in px, a gradient's centre and radius, a position wiggle's amplitude)
   * as a fraction of the composition's shorter side. presetLayerOf turns them into pixels.
   */
  relative?: boolean;
  /** instead of a layer: effects pushed onto every selected layer at once (their ids are made at apply time) */
  effects?: { type: string; props?: Record<string, unknown> }[];
  /** instead of a layer: a group and what it holds, each layer by its id (`root` the group); ids are made anew at apply time */
  tree?: { root: string; layers: Record<string, Layer> };
  /** instead of a layer: animations given to every selected layer (the animate tool's entrance, exit or loop) */
  motion?: { role: 'in' | 'out' | 'loop'; kind: string; settings?: Record<string, unknown> }[];
  /**
   * instead of a layer: properties moved by the music on every selected layer (plan H14): `prop` a transform property
   * (scale, rotation, opacity, position), or with `effect` that effect's setting (the effect added first); `react` the
   * react modifier's settings, its sound the composition's first sound or video layer
   */
  music?: { prop: string; effect?: { type: string; props?: Record<string, unknown> }; react: Record<string, unknown> }[];
  /** instead of a layer: a text style, the type settings set on every selected layer that has them */
  text?: Record<string, unknown>;
  /** instead of a layer: a colour set as the fill (or the text's colour) of every selected layer */
  color?: string;
  /** made by the person (Save as preset): listed under My presets */
  kept?: boolean;
  /** where it is filed among the person's presets */
  folder?: string;
  /** the licence it is shared under, and its author */
  licence?: string;
  author?: string;
  /** the files it uses (a picture, a font), by the asset id its layers name: kept in its package at `path`, each with its licence */
  files?: Record<string, { path: string; type: string; name?: string; licence?: string }>;
}

export interface EffectType<P = any> {
  type: string;
  title: string;
  category: string;
  description?: string;
  /** notes for the assistant */
  ai?: AiNotes;
  props: PropSchema;
  /** 'finish': applied once to the whole composed frame (compositor); 'layer': to one layer */
  stage: 'finish' | 'layer';
  /** a path modifier (plan J6): it changes a shape's outline, not its pixels; the shape's modifiers apply in order before it is drawn, and it draws nothing itself */
  outline?(pv: PathValue, props: P): PathValue;
  /** props set when the effect is added from a menu, where they differ from the defaults that documents made before keep */
  added?: Partial<P>;
  /** props set when it is added from a menu that depend on where the layer is: its box in composition pixels (a corner pin's corners: plan H1) */
  addedAt?(box: { x: number; y: number; w: number; h: number }): Partial<P>;
  /** the setting it cannot do without (a layer, a file): the inspector asks for it while it is empty (plan H1) */
  needs?: string;
  /** 'motion': the editor measures the shot's movement (flow.ts) into its `motion` and `zoom` when the effect is added, and offers to measure it again */
  measures?: 'motion';
  /** the points the editor shows on the picture to be dragged (plan H8.4) */
  handles?(props: P): EffectHandle[];
  /**
   * the times (s of the layer's time, since its in point) at which the renderer draws the layer, with the effects before this one,
   * into its layer prop that `reads` 'frames' (at most 16; none: the effect has nothing to show then): echoes, a
   * trail, a held frame, a time displacement (plan H11). A time outside the layer's span draws nothing.
   */
  frames?(props: P, layerTime: number, fps: number): number[];
  /** the settings the inspector shows, when they depend on the effect's own values (a code effect's declared parameters: plan H15) */
  schemaOf?(props: P): PropSchema;
  /** 'push': Alt+drag on the picture adds a push to its `points` list (from where it starts to where it ends: plan H8.4) */
  drags?: 'push';
  /**
   * a transition between two shots (plan G1): its `from` setting (type layer) names the outgoing shot, its
   * `duration` (s) runs from the layer's in point. The editor puts it on a cut like the built-in one, the
   * sounds cross over it, the timeline shows its band. A type that says so without both settings is refused.
   */
  transition?: boolean;
  /** who made it and under which licence, when it comes from elsewhere (a collection a pack converts): the credits name it */
  credit?: { author: string; licence: string; source?: string };
  /** true when, at this instant (seconds since the layer's in point, of its span), the effect leaves the picture as it is: it is not drawn at all, so the frame is exactly the layer's own */
  idle?(props: P, layerTime: number, layerSpan: number): boolean;
  /**
   * Layer effects on Canvas2D: the layer is drawn alone on a transparent
   * canvas of the frame's size; apply() may change those pixels, then the
   * canvas is composited with the CSS filter() returns (blur, drop-shadow...).
   * Sizes are in frame pixels.
   */
  canvas2d?: {
    /** scale: canvas pixels per composition pixel (sizes in props are composition pixels) */
    filter?(props: P, scale: number): string;
    /** how far the filter spreads the picture beyond what was drawn, in canvas pixels: only the layer's box grown by it is filtered (a filter without it runs over the whole frame) */
    reach?(props: P, scale: number): number;
    apply?(ctx: CanvasRenderingContext2D, props: P, scale: number, host: Host): void;
  };
  /**
   * The effect as a GLSL pass: `code` defines vec4 effect(vec2 uv), reading
   * uImage (premultiplied), uRes, uTime and u_<prop> for each property
   * (float, vec2, vec4 colour, sampler2D for a layer prop). On a layer, it
   * runs on the layer drawn alone (sRGB); as a finishing effect, on the
   * composed frame in linear light, before the glow and the grain.
   */
  gl?: {
    /** one pass (or give `passes`) */
    /** the pass's GLSL; a function of the effect's values gives a source of its own (a code effect: plan H15), compiled once per source */
    code?: string | ((props: P) => string);
    /**
     * Several passes, in order: each reads `uImage` (the previous pass's
     * result, the effect's input for the first) and `uSource` (the effect's
     * input), and may run at half or a quarter of the size (`uRes` is its
     * own size): a large blur, a thresholded glow, a trail. A pass may
     * include the shared GLSL library by name: `#include <blur>`, `<noise>`,
     * `<color>`, `<sdf>`.
     */
    passes?: { code: string; scale?: 0.5 | 0.25 | ((props: P) => 1 | 0.5 | 0.25) }[];
    /** on a layer, the 8-bit result smoothed by less than a step of noise, so a pushed gradient does not band (grades) */
    dither?: boolean;
  };
}

/** a tool and who brought it ('tramme', or a plugin's id) */
export interface ToolEntry { tool: ToolType; from: string }

/** the version of the plugin API of this tramme: a plugin declaring a higher one is refused */
export const PLUGIN_API = 1;

/** a plugin's card: who it is and the API it was written for */
export interface PluginMeta {
  name?: string;
  /** semver; 0.0.0 when it says none */
  version?: string;
  description?: string;
  /** the plugin API it needs (1 by default) */
  api?: number;
  /** a stable id, `author/name`: made from the name when it says none */
  id?: string;
  licence?: string;
  author?: string;
  homepage?: string;
  /** what an installed plugin may reach, each asked at its first use (apps/editor/src/grants.ts); none when it says none */
  permissions?: PluginPermissions;
}

/** what an installed plugin may reach: none of it unless declared */
export interface PluginPermissions {
  /** origins it may fetch at authoring time (`https://api.example.com`) */
  network?: string[];
  /** provider routes it may call with the user's keys (through the editor, never the keys) */
  providers?: string[];
  /** project folders it may write beyond assets/ (`renders/`) */
  files?: string[];
}

/** what a plugin module may export to extend the vocabulary */
export interface PluginModule {
  meta?: PluginMeta;
  nodes?: NodeType[];
  effects?: EffectType[];
  modifiers?: ModifierType[];
  tools?: ToolType[];
  prompts?: PromptType[];
  checks?: CheckType[];
  kits?: KitType[];
  presets?: PresetType[];
  /** guided tours the editor offers while the plugin is used */
  tours?: unknown[];
  /** interface translations the plugin carries (per language, per key) */
  messages?: unknown;
}

export class Registry {
  private nodes = new Map<string, NodeType>();
  private effects = new Map<string, EffectType>();
  private modifiers = new Map<string, ModifierType>([...BUILTIN_MODIFIERS, motion].map((m) => [m.type, m]));
  private tools = new Map<string, ToolEntry>();
  private prompts = new Map<string, { prompt: PromptType; from: string }>();
  private checks = new Map<string, { check: CheckType; from: string }>();
  private kits = new Map<string, { kit: KitType; from: string }>();
  private presets = new Map<string, { preset: PresetType; from: string }>();

  register(...nodes: NodeType[]): this {
    for (const n of nodes) {
      if (this.nodes.has(n.type)) throw new Error(`node already registered: ${n.type}`);
      if ('transform' in n.props) throw new Error(`${n.type}: "transform" is reserved for the engine`);
      this.nodes.set(n.type, n);
    }
    return this;
  }
  registerEffect(...effects: EffectType[]): this {
    for (const e of effects) {
      if (this.effects.has(e.type)) throw new Error(`effect already registered: ${e.type}`);
      if (e.transition) { const bad = transitionTypeProblem(e); if (bad) throw new Error(bad); markTransition(e.type); }
      // a transition gets the settings every transition has (plan G5.1)
      this.effects.set(e.type, e.transition ? { ...e, props: { ...e.props, ...TRANSITION_SETTINGS } } : e);
    }
    return this;
  }
  registerModifier(...mods: ModifierType[]): this {
    for (const m of mods) this.modifiers.set(m.type, m);
    return this;
  }
  hasModifier(type: string) { return this.modifiers.has(type); }
  modifier(type: string): ModifierType {
    const m = this.modifiers.get(type);
    if (!m) throw new Error(`unknown modifier: ${type}`);
    return m;
  }
  listModifiers() { return [...this.modifiers.values()]; }
  hasNode(type: string) { return this.nodes.has(type); }
  node(type: string): NodeType {
    const n = this.nodes.get(type);
    if (!n) throw new Error(`unknown node type: ${type}`);
    return n;
  }
  hasEffect(type: string) { return this.effects.has(type); }
  effect(type: string): EffectType {
    const e = this.effects.get(type);
    if (!e) throw new Error(`unknown effect type: ${type}`);
    return e;
  }
  listNodes() { return [...this.nodes.values()]; }
  registerTool(...tools: ToolType[]): this {
    for (const t of tools) {
      if (this.tools.has(t.name)) throw new Error(`tool already registered: ${t.name}`);
      this.tools.set(t.name, { tool: t, from: 'tramme' });
    }
    return this;
  }
  hasTool(name: string) { return this.tools.has(name); }
  tool(name: string): ToolEntry {
    const t = this.tools.get(name);
    if (!t) throw new Error(`unknown tool: ${name}`);
    return t;
  }
  listTools() { return [...this.tools.values()]; }
  registerPrompt(...prompts: PromptType[]): this {
    for (const p of prompts) {
      if (this.prompts.has(p.name)) throw new Error(`workflow already registered: ${p.name}`);
      this.prompts.set(p.name, { prompt: p, from: 'tramme' });
    }
    return this;
  }
  /** the workflows offered in the chat (/name), and who brought them */
  listPrompts() { return [...this.prompts.values()]; }
  registerCheck(...checks: CheckType[]): this {
    for (const c of checks) {
      if (this.checks.has(c.name)) throw new Error(`check already registered: ${c.name}`);
      this.checks.set(c.name, { check: c, from: 'tramme' });
    }
    return this;
  }
  /** the quality checks, and who brought them */
  listChecks() { return [...this.checks.values()]; }
  registerKit(...kits: KitType[]): this {
    for (const k of kits) {
      if (this.kits.has(k.name)) throw new Error(`kit already registered: ${k.name}`);
      this.kits.set(k.name, { kit: k, from: 'tramme' });
    }
    return this;
  }
  /** the style kits, and who brought them */
  listKits() { return [...this.kits.values()]; }
  registerPreset(...presets: PresetType[]): this {
    for (const p of presets) {
      if (this.presets.has(p.name)) throw new Error(`preset already registered: ${p.name}`);
      this.presets.set(p.name, { preset: p, from: 'tramme' });
    }
    return this;
  }
  /** the ready-made layers of the add menu, and who brought them */
  listPresets() { return [...this.presets.values()]; }
  /** a copy that can take more plugins without touching this one */
  clone(): Registry {
    const r = new Registry();
    for (const n of this.nodes.values()) r.nodes.set(n.type, n);
    for (const e of this.effects.values()) r.effects.set(e.type, e);
    for (const m of this.modifiers.values()) r.modifiers.set(m.type, m);
    for (const [k, t] of this.tools) r.tools.set(k, t);
    for (const [k, p] of this.prompts) r.prompts.set(k, p);
    for (const [k, c] of this.checks) r.checks.set(k, c);
    for (const [k, c] of this.kits) r.kits.set(k, c);
    for (const [k, p] of this.presets) r.presets.set(k, p);
    return r;
  }
  /**
   * property types plugins write that the engine names otherwise: a whole number is a number of step 1, a list free JSON
   * (plugins published before the engine refused them); any other type unknown refuses the plugin, saying where
   */
  private static known(schema: PropSchema, where: string): PropSchema {
    const alias = (d: PropDef): PropDef => ((d.type as string) === 'integer' ? { ...d, type: 'number', step: d.step ?? 1 } : (d.type as string) === 'array' ? { ...d, type: 'json' } : d);
    for (const [k, d] of Object.entries(schema ?? {})) {
      const type = alias(d)?.type;
      if (!PROP_TYPES.includes(type)) throw new Error(`${where}: setting ${k}, type ${JSON.stringify(d?.type)} unknown (known: ${PROP_TYPES.join(', ')})`);
    }
    return Object.values(schema).some((d) => alias(d) !== d) ? Object.fromEntries(Object.entries(schema).map(([k, d]) => [k, alias(d)])) : schema;
  }
  /** register what a plugin module exports (`nodes`, `effects`, `modifiers`, `tools`, `prompts`, `checks`, `kits`, `presets`); a plugin may replace its own earlier version */
  use(mod: PluginModule, from: string): this {
    const api = mod.meta?.api ?? 1;
    if (typeof api !== 'number' || api > PLUGIN_API) throw new Error(`plugin ${from}${mod.meta?.name ? ` (${mod.meta.name})` : ''} needs the plugin API ${api}; this Tramme has ${PLUGIN_API}: update Tramme`);
    for (const n of mod.nodes || []) {
      if (!n || typeof n.type !== 'string' || !n.props || !n.render) throw new Error(`plugin ${from}: malformed node`);
      const props = Registry.known(n.props, `plugin ${from}, node ${n.type}`);
      this.nodes.set(n.type, props === n.props ? n : { ...n, props });
    }
    for (const e of mod.effects || []) {
      const props = Registry.known(e.props ?? {}, `plugin ${from}, effect ${e.type}`);
      if (e.transition) { const bad = transitionTypeProblem({ ...e, props }); if (bad) throw new Error(`plugin ${from}: ${bad}`); markTransition(e.type); }
      // a transition gets the settings every transition has (plan G5.1)
      this.effects.set(e.type, e.transition ? { ...e, props: { ...props, ...TRANSITION_SETTINGS } } : props === e.props ? e : { ...e, props });
    }
    for (const m of mod.modifiers || []) {
      if (!m || typeof m.apply !== 'function') throw new Error(`plugin ${from}: malformed modifier`);
      const params = Registry.known(m.params ?? {}, `plugin ${from}, modifier ${m.type}`);
      this.modifiers.set(m.type, params === m.params ? m : { ...m, params });
    }
    for (const t of mod.tools || []) {
      if (!t || typeof t.name !== 'string' || !TOOL_NAME.test(t.name) || typeof t.run !== 'function' || typeof t.description !== 'string') throw new Error(`plugin ${from}: malformed tool${t && typeof t.name === 'string' ? ` "${t.name}"` : ''}`);
      this.tools.set(t.name, { tool: t, from });
    }
    for (const p of mod.prompts || []) {
      if (!p || typeof p.name !== 'string' || !TOOL_NAME.test(p.name) || typeof p.prompt !== 'string' || typeof p.description !== 'string') throw new Error(`plugin ${from}: malformed workflow${p && typeof p.name === 'string' ? ` "${p.name}"` : ''}`);
      this.prompts.set(p.name, { prompt: p, from });
    }
    for (const c of mod.checks || []) {
      if (!c || typeof c.name !== 'string' || !TOOL_NAME.test(c.name) || typeof c.run !== 'function') throw new Error(`plugin ${from}: malformed check${c && typeof c.name === 'string' ? ` "${c.name}"` : ''}`);
      this.checks.set(c.name, { check: c, from });
    }
    for (const k of mod.kits || []) {
      if (!k || typeof k.name !== 'string' || !TOOL_NAME.test(k.name) || !k.tokens || typeof k.tokens !== 'object') throw new Error(`plugin ${from}: malformed kit${k && typeof k.name === 'string' ? ` "${k.name}"` : ''}`);
      this.kits.set(k.name, { kit: k, from });
    }
    for (const p of mod.presets || []) {
      const stack = Array.isArray(p?.effects) && p.effects.length > 0 && p.effects.every((e) => e && typeof e.type === 'string');
      // a group (its root among its layers), animations, a text style, a colour (plan F3)
      const tree = !!p?.tree && typeof p.tree.root === 'string' && !!p.tree.layers && typeof p.tree.layers[p.tree.root]?.type === 'string' && Object.values(p.tree.layers).every((l) => l && typeof l.type === 'string');
      const motion = Array.isArray(p?.motion) && p.motion.length > 0 && p.motion.every((x) => x && typeof x.kind === 'string' && ['in', 'out', 'loop'].includes(x.role));
      // properties moved by the music (plan H14)
      const music = Array.isArray(p?.music) && p.music.length > 0 && p.music.every((x) => x && typeof x.prop === 'string' && !!x.react && typeof x.react === 'object');
      const style = motion || music || (!!p?.text && typeof p.text === 'object' && !Array.isArray(p.text)) || typeof p?.color === 'string';
      if (!p || typeof p.name !== 'string' || !TOOL_NAME.test(p.name) || ((!p.layer || typeof p.layer.type !== 'string') && !stack && !tree && !style)) throw new Error(`plugin ${from}: malformed preset${p && typeof p.name === 'string' ? ` "${p.name}"` : ''}`);
      this.presets.set(p.name, { preset: p, from });
    }
    return this;
  }
  listEffects() { return [...this.effects.values()]; }
}

/** schema of the transform shared by every layer (handled by the engine, not the nodes) */
export const TRANSFORM_SCHEMA: PropSchema = {
  anchor: { type: 'vec2', default: [0, 0], label: 'Anchor', unit: 'px' },
  position: { type: 'vec2', default: [0, 0], label: 'Position', unit: 'px' },
  scale: { type: 'vec2', default: [1, 1], label: 'Scale', unit: 'x', step: 0.01 },
  rotation: { type: 'number', default: 0, label: 'Rotation', unit: 'deg' },
  skewX: { type: 'number', default: 0, min: -85, max: 85, label: 'Slant X', unit: 'deg', description: 'leans the layer sideways: its bottom goes right of its top as the angle grows' },
  skewY: { type: 'number', default: 0, min: -85, max: 85, label: 'Slant Y', unit: 'deg', description: 'leans the layer up or down: its right side goes down as the angle grows' },
  opacity: { type: 'number', default: 1, label: 'Opacity', min: 0, max: 1, step: 0.01 },
  depth: { type: 'number', default: 0, label: 'Depth', unit: 'px', step: 10, description: 'behind the screen when positive, in front when negative: parallax and depth blur with the composition camera' },
  rotationX: { type: 'number', default: 0, label: 'Tilt X', unit: 'deg', description: "turns the layer around its horizontal (X) axis through its anchor, seen from the composition camera's perspective (1000 px without a camera): positive brings the bottom toward the viewer" },
  rotationY: { type: 'number', default: 0, label: 'Tilt Y', unit: 'deg', description: "turns the layer around its vertical (Y) axis through its anchor, seen from the composition camera's perspective (1000 px without a camera): positive sends the right side away" },
  orient: { type: 'bool', default: false, label: 'Orient along its path', animatable: false, description: 'the layer turns with the way it moves: its rotation is added to the direction of its position' },
};

/** schema of a layer's drawn mask: its outline in the layer's space, how it combines with the masks before it, its edge */
export const MASK_SCHEMA: PropSchema = {
  path: { type: 'path', default: { v: [[-200, -150], [200, -150], [200, 150], [-200, 150]], closed: true }, label: 'Path', description: "in the layer's own space, like a shape's" },
  mode: { type: 'enum', default: 'add', options: ['add', 'subtract', 'intersect'], label: 'Mode', animatable: false, description: 'add: shown inside; subtract: hidden inside; intersect: shown only where the masks before it and this one meet' },
  feather: { type: 'number', default: 0, min: 0, step: 0.5, unit: 'px', label: 'Feather', description: 'a soft edge' },
  expansion: { type: 'number', default: 0, step: 0.5, unit: 'px', label: 'Expansion', description: 'grows (or under 0, shrinks) the outline' },
  opacity: { type: 'number', default: 1, min: 0, max: 1, step: 0.01, label: 'Opacity' },
  invert: { type: 'bool', default: false, label: 'Invert', animatable: false, description: 'outside rather than inside' },
};

/** schema of the composition camera (2.5D): what it looks at, its zoom, and the depth blur */
export const CAMERA_SCHEMA: PropSchema = {
  pan: { type: 'vec2', default: [0, 0], label: 'Pan', unit: 'px', description: 'the camera moves from the centre of the composition' },
  zoom: { type: 'number', default: 1, label: 'Zoom', min: 0.05, step: 0.01, unit: 'x' },
  perspective: { type: 'number', default: 1000, label: 'Perspective', min: 50, step: 10, unit: 'px', description: 'distance of the eye: shorter gives stronger parallax' },
  focus: { type: 'number', default: 0, label: 'Focus', step: 10, unit: 'px', description: 'the depth that stays sharp' },
  blur: { type: 'number', default: 0, label: 'Depth blur', min: 0, step: 0.5, unit: 'px', description: 'blur of a layer 1000 px away from the focus' },
};

/** schema of the composition-level animatable settings */
/** how a composition's sound is finished */
export const SOUND_MIX_SCHEMA: PropSchema = {
  tempo: { type: 'number', default: null, nullable: true, min: 20, max: 300, step: 1, unit: 'BPM', label: 'Tempo', animatable: false, description: 'the composition tempo for note-valued delays; set it explicitly to sync an echo to beats' },
  loudness: { type: 'number', default: -14, nullable: true, min: -31, max: -6, step: 1, unit: 'LUFS', label: 'Loudness', animatable: false, description: 'the master is brought to it, its true peak under -1 dBTP: -14 punchy (social), -18 calm, -23 broadcast; null leaves the mix as it is' },
  room: { type: 'number', default: 0.15, min: 0, max: 1, step: 0.05, label: 'Room', animatable: false, description: 'one short room the effects share, so recordings from different places sound like one; 0 dry' },
};

export const MOTION_BLUR_SCHEMA: PropSchema = {
  samples: { type: 'number', default: 1, label: 'Sub-frames', min: 1, max: 64, step: 1 },
  shutter: { type: 'number', default: 0.5, label: 'Shutter', min: 0, max: 1, step: 0.05 },
};

/** a layer's props as other layers read them: a shape given as a path (plan J1) shows its drawing as `path`,
 * so a text runs along it and code reads it as it reads a `shape.path` */
export function readableProps(node: Pick<NodeType, 'outline'>, props: Record<string, unknown>): Record<string, unknown> {
  if (props.$outline) return { ...props, path: props.$outline };
  return node.outline && props.path === undefined ? { ...props, path: node.outline(props as never) } : props;
}

/** whether one of the layer's effects changes its outline (plan J6) */
export const hasPathMods = (reg: Registry, effects: { type: string; enabled?: boolean }[] | undefined): boolean =>
  !!effects?.some((e) => e.enabled !== false && reg.hasEffect(e.type) && !!reg.effect(e.type).outline);

/** the node that draws a layer and what it is given: a shape its path modifiers changed (plan J6) is drawn as a path of
 * its outline, with its paint, stroke and trim */
export function drawnAs(reg: Registry, node: NodeType, props: Record<string, unknown>): { node: NodeType; props: Record<string, unknown> } {
  const o = props.$outline;
  if (!o || !reg.hasNode('shape.path')) return { node, props };
  const path = reg.node('shape.path'), base = Object.fromEntries(Object.entries(path.props).map(([k, d]) => [k, d.default]));
  return { node: path, props: { ...base, ...props, path: o, corner: 0 } };
}
