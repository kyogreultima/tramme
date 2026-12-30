// The Tramme document, version 1. The JSON file is the source of truth:
// everything the editor, the AI and the renderer know lives here.
// Collections of things that can be edited (layers, assets, tokens,
// compositions) are maps keyed by id, so a patch path stays valid while
// other items are added, removed or reordered. Order lives in explicit arrays.

import type { AudioEffect } from './audio-effects.ts';
import type { ShapedEase } from './eases.ts';

/** where two colours are mixed: straight sRGB (the default, as documents made before had it), OKLab, or OKLCh (the hue around the shorter way) */
export type ColorSpace = 'srgb' | 'oklab' | 'oklch';

export const SCHEMA_VERSION = 'tramme/1';
/** the same format under the tool's former names (trame, before that emotion); read, then saved as tramme/1 */
export const LEGACY_SCHEMA_VERSIONS = ['trame/1', 'emotion/1'];

/** a document of a former name, brought to today's version (the content is the same) */
export function upgradeDoc<T>(raw: T): T {
  if (raw && typeof raw === 'object' && LEGACY_SCHEMA_VERSIONS.includes((raw as { schema?: string }).schema ?? '')) (raw as unknown as { schema: string }).schema = SCHEMA_VERSION;
  return raw;
}

export type Vec2 = [number, number];

/** cubic-bezier control points, CSS style: [x1, y1, x2, y2] */
export type Bezier = [number, number, number, number];

/** ease of the segment that starts at a keyframe: a preset, a curve, an ease token ('@swift'), or a spring, steps or a curve by its points (plan L1) */
export type EaseSpec = 'linear' | 'hold' | Bezier | `@${string}` | ShapedEase;

export interface Keyframe<T = unknown> {
  /** time in seconds, composition time */
  t: number;
  v: T;
  /** ease towards the next keyframe (default linear) */
  ease?: EaseSpec;
  /** where a colour is mixed towards the next keyframe: 'srgb' (default), 'oklab' or 'oklch' (plan B23) */
  space?: ColorSpace;
  /**
   * a point's way through space (plan K8): its tangents, relative to its value, as a curve's handles: `out` towards
   * the next key, `in` from the one before. Without them the point goes straight; with them it follows the curve,
   * at an even speed along it, timed by the ease.
   */
  bend?: { in?: Vec2; out?: Vec2 };
}

/** One editable gain dip, relative to the track fader. */
export interface VolumeBlock { id: string; keys: Keyframe<number>[] }

/** a modifier of the stack applied after the value is computed (see modifiers.ts) */
export interface ModifierSpec { type: string; [param: string]: unknown }

/**
 * A property is one of:
 *   static      the raw JSON value, or { $v: value, $mod: [...] } when modifiers apply to it
 *   keyframes   { $k: [...] }, optionally with an expression on top ($expr reads it as `value`)
 *   expression  { $expr: 'js' }
 *   link        { $link: 'layerId.prop' | 'layerId.transform.position' | '@token' }
 * Every non-raw form may carry $mod, a stack of modifiers applied in order.
 */
/** a distribution's rule taking the colours in turn (`order`) or at random: `colors`, else the document's colour tokens */
export interface PaletteRule { $palette: 'order' | 'random'; seed?: number; colors?: string[] }

export interface StaticProp<T = unknown> { $v: T; $mod?: ModifierSpec[] }
export interface KeyframedProp<T = unknown> { $k: Keyframe<T>[]; $expr?: string; $mod?: ModifierSpec[] }
export interface ExprProp { $expr: string; $mod?: ModifierSpec[] }
export interface LinkProp { $link: string; $mod?: ModifierSpec[] }
/** a point (vec2) whose two axes move on their own (plan L13): each one a number property, with its own keys and curves */
export interface SplitProp { $xy: [Prop<number>, Prop<number>]; $mod?: ModifierSpec[] }
export type Prop<T = unknown> = T | StaticProp<T> | KeyframedProp<T> | ExprProp | LinkProp | SplitProp;

export type TokenType = 'color' | 'number' | 'ease' | 'string' | 'vec2';
export interface Token {
  type: TokenType;
  value: unknown;
  description?: string;
}

export type AssetType = 'image' | 'font' | 'audio' | 'video' | 'module' | 'json' | 'model' | 'lut';
export interface Asset {
  type: AssetType;
  /** path relative to the document, or an absolute URL path served by the host */
  src: string;
  name?: string;
  /** font: CSS family registered for this file, weight range ('200 800'), style */
  family?: string;
  weight?: string;
  style?: string;
  /** image: region of interest in image pixels [x0, y0, x1, y1], used by fit and focus */
  box?: [number, number, number, number];
  /** hash of the file's content, kept at import: a file already in the project is answered with this asset rather than imported again */
  hash?: string;
  /** the models that made this file (a cut-out's matte, a depth map, a transcript), with their version: another model later never changes it */
  madeBy?: string[];
  /** video: the asset of a lighter copy (the proxy tool) the editor's preview may play instead; exports always read this one */
  proxy?: string;
  /** sound or video: the sound asset of its voice cleaned (the denoise tool), timed like it; a layer plays it with its `clean` amount */
  clean?: string;
  /** video: a copy with frames made up between its frames (the interpolate tool), timed like it; a layer slowed under 1× plays it */
  interpolated?: string;
  /** video or audio: this asset is a sub-clip, the range `range` (s) of the media `of`; it is no file of its own and is never loaded, a layer made from it plays the media from its start */
  of?: string;
  range?: [number, number];
  /**
   * data read from a web address (plan P12): where it came from and when it was read (ISO time), with the reading's
   * choices; the file in the project is that reading, frozen: the engine and every export use it, only the person's
   * refresh in the editor reads the address again
   */
  live?: { url: string; at: string; read?: Record<string, unknown> };
  /** the media panel's bin this asset is kept in (a name); the engine ignores it */
  bin?: string;
  /** tags to find it by (lower case, no spaces); the engine ignores them */
  tags?: string[];
  /** a video, gif or Lottie the user gave as a reference to make their film the same way: read, never shown by a layer */
  reference?: true;
  /** the licence the file is used under, kept from the preset or the pack it came with */
  licence?: string;
}

export interface Transform {
  /** point of the layer's local space placed at `position` (px) */
  anchor?: Prop<Vec2>;
  position?: Prop<Vec2>;
  /** factor, 1 = 100 % */
  scale?: Prop<Vec2>;
  /** degrees, clockwise */
  rotation?: Prop<number>;
  /** 0..1 */
  opacity?: Prop<number>;
  /** px behind the screen (negative: in front), for the composition camera */
  depth?: Prop<number>;
  /** degrees: turns the layer around its horizontal axis, in perspective */
  rotationX?: Prop<number>;
  /** degrees: turns the layer around its vertical axis, in perspective */
  rotationY?: Prop<number>;
  /** slants (plan K16), in degrees: x leaning with y, y with x */
  skewX?: Prop<number>;
  skewY?: Prop<number>;
  /** the layer turns with the way it moves (plan K8): its rotation added to its position's direction */
  orient?: boolean;
}

/** a 2.5D camera: layers at a depth move with parallax and blur away from the focus */
export interface Camera {
  pan?: Prop<Vec2>;
  zoom?: Prop<number>;
  perspective?: Prop<number>;
  focus?: Prop<number>;
  blur?: Prop<number>;
}

export type BlendMode = 'normal' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten' | 'add'
  // plan J11: the canvas's own
  | 'color-dodge' | 'color-burn' | 'hard-light' | 'soft-light' | 'difference' | 'exclusion' | 'hue' | 'saturation' | 'color' | 'luminosity'
  // plan J11: mixed by the renderer
  | 'subtract' | 'divide' | 'linear-light' | 'vivid-light' | 'pin-light' | 'dissolve';

export interface Effect {
  id: string;
  type: string;
  enabled?: boolean;
  props?: Record<string, Prop>;
}

/** a mask drawn on a layer: its props follow MASK_SCHEMA (path, mode, feather, expansion, opacity, invert) */
export interface Mask {
  id: string;
  enabled?: boolean;
  props?: Record<string, Prop>;
}

export interface Layer {
  /** node type in the registry: 'shape.rect', 'text', 'image', 'group', 'code', ... */
  type: string;
  name?: string;
  /** visible range in composition time (seconds), in inclusive, out exclusive; defaults to the whole composition */
  in?: number;
  out?: number;
  /** hidden layers are not drawn but can still serve as a clip */
  visible?: boolean;
  locked?: boolean;
  /** id of a layer whose path clips this one (in the same parent space) */
  clip?: string;
  /** sequences: the track this clip sits on */
  track?: string;
  /** sequences: clips sharing a link id move, split and are deleted together (a video and its detached sound) */
  link?: string;
  blend?: BlendMode;
  transform?: Transform;
  props?: Record<string, Prop>;
  effects?: Effect[];
  /** how much of its effects shows, 0 to 1 (1 when absent): the picture they make mixed with the layer's own (plan H1) */
  effectsMix?: number;
  /** drawn masks, in order: each adds to, takes from or intersects what the ones before it let through */
  masks?: Mask[];
  /** container layers only (group): child ids, bottom to top */
  children?: string[];
  /** comp layers (an instance of a component): a value per parameter the composition exposes */
  params?: Record<string, Prop>;
  /** comp layers: properties of the component set for this instance alone, by their address in it ('title.text', 'card.transform.position') */
  overrides?: Record<string, Prop>;
  /** styles and animations of the document applied to this layer, in order: each sets its properties over the layer's own, the later over the earlier */
  styles?: StyleUse[];
  /** comp layers: N instances at once, placed by a layout, each parameter given by a rule */
  distribute?: Distribution;
  /** the clip's own markers: their `t` counts from the layer's `in`, so they follow the clip when it moves */
  markers?: Marker[];
  /** the editor's colour label (#RRGGBB), a band in the layer list and the timeline; never drawn */
  color?: string;
  /** a note kept on the layer (what it is for, what to change) */
  note?: string;
  /** a discreet layer: the editor can hide it from the list and the timeline at once; still drawn */
  shy?: boolean;
}

/** where the instances of a distribution go, in the comp layer's own space (centred on its origin) */
export type Layout =
  /** rows of `columns` (default: as square as the count allows), `spacing` [x, y] apart */
  | { type: 'grid'; columns?: number; spacing?: Vec2 }
  /** a line, `spacing` apart */
  | { type: 'list'; direction?: 'horizontal' | 'vertical'; spacing?: number }
  /** around a circle from `start` degrees (0: right, -90: top) over `sweep` degrees; `rotate` turns each one with its angle */
  | { type: 'circle'; radius?: number; start?: number; sweep?: number; rotate?: boolean }
  /** evenly along a path (vertices and tangents as a shape.path writes them); `rotate` turns each one along it */
  | { type: 'path'; path: { v: Vec2[]; i?: Vec2[]; o?: Vec2[]; closed?: boolean }; rotate?: boolean }
  /** on the vertices of another layer's path, in the same parent: one instance per vertex */
  | { type: 'points'; layer: string }
  /** a spiral out from the middle to `radius`, `turns` times round from `start` degrees (plan J5) */
  | { type: 'spiral'; radius?: number; turns?: number; start?: number; rotate?: boolean }
  /** at random, from `seed`, inside a box or an ellipse of `size`, or inside the shape of another layer of the same parent (plan J5) */
  | { type: 'scatter'; size?: Vec2; shape?: 'box' | 'ellipse'; layer?: string; seed?: number; rotate?: boolean };

/** what changes from one instance to the next (plan J5): each added once more per instance, the colour reached by the last */
export interface RepeatStep {
  offset?: Vec2;
  scale?: Prop<number>;
  rotation?: Prop<number>;
  opacity?: Prop<number>;
  color?: string;
}

/**
 * N instances of a component at once. The count is `count`, else one per
 * row of `rows` (a JSON asset holding an array), else one per point of a
 * `points` layout. Each parameter of `params` is given by a rule: a value
 * (the same for all), an expression reading `index`, `count`, `row` (and
 * `random(seed)`, `noise(x)`, `t`...), or the palette in order or at random.
 */
export interface Distribution {
  /** keyframed, instances come and go (plan J5) */
  count?: number | Prop<number>;
  rows?: string;
  layout: Layout;
  params?: Record<string, unknown>;
  /** each instance plays the component later by a time field over the instances: a wave, a ripple, a liquid time */
  time?: DistributionTime;
  /** what changes from one instance to the next (plan J5) */
  step?: RepeatStep;
}

/**
 * A time field over a distribution's instances (as the timeField modifier
 * reads it): `rank`, `angle`, `distance` (from `center`, in the comp layer's
 * space, its origin by default) or `noise`. `amount` and `seed` may be
 * keyframed: they slide. An instance's time before the component's start or
 * past its end holds the first or the last pose, or goes round with `loop`.
 */
export interface DistributionTime {
  mode: 'rank' | 'angle' | 'distance' | 'noise';
  amount: Prop<number>;
  from?: 'first' | 'last';
  angle?: number;
  center?: Vec2;
  scale?: number;
  speed?: number;
  seed?: Prop<number>;
  loop?: boolean;
}

/**
 * A parameter a composition exposes, which makes it a component: each
 * instance (a comp layer) gives it a value, which lands on every target, an
 * address in the composition ('card.fill', 'title.transform.position',
 * 'glow.effects.blur.radius', '$comp.background'). Without a value from the
 * instance, the default; without a default, the targets keep their own.
 */
export interface ComponentParam {
  /** a property type of the schema: number, vec2, color, text, asset... */
  type: string;
  targets: string[];
  default?: unknown;
  /** enum parameters: the values accepted */
  options?: string[];
  label?: string;
  description?: string;
}

/** a set of properties defined once (a look, or an animation when they are keyframed), applied to any layer that has them */
export interface Style {
  /** by the property's name on the layer ('fill', 'transform.opacity') */
  props: Record<string, Prop>;
  description?: string;
}

/** a style applied to a layer */
export interface StyleUse {
  style: string;
  /** seconds its keyframes are moved by: an animation written from 0 played from `at` */
  at?: number;
  /** a style's property applied to another one of the layer: { 'transform.scale': 'size' } */
  map?: Record<string, string>;
}

export interface Marker {
  id: string;
  t: number;
  label?: string;
  /** free category; the engine knows 'cut' (motion blur never straddles it) and 'hold' (frozen grain after it) */
  kind?: string;
  duration?: number;
  /** its colour in the timeline (#RRGGBB) */
  color?: string;
  /** a note attached to it (what to change here, a comment for the edit) */
  note?: string;
}

export interface MotionBlur {
  /** sub-frames per frame (1 = off) */
  samples: Prop<number>;
  /** shutter as a fraction of the frame duration */
  shutter: Prop<number>;
}

/** a lane of a sequence: its clips follow one another, a video track draws, an audio track plays */
export interface SequenceTrack {
  id: string;
  name?: string;
  /** the editor's colour label (#RRGGBB), a band on the lane; never drawn */
  color?: string;
  /** the editor's folder: tracks side by side with the same folder are shown under one header that folds them */
  folder?: string;
  kind: 'video' | 'audio';
  locked?: boolean;
  hidden?: boolean;
  muted?: boolean;
  /** clips of this track close their gaps by themselves and ripple when one is removed or trimmed */
  magnetic?: boolean;
  /** sound tracks: the fader, in dB over the gain of each sound on the track (animatable: its keys are the automation) */
  volume?: Prop<number>;
  /** editable dips on the track; each group carries four relative dB keyframes and adds to the fader */
  volumeBlocks?: VolumeBlock[];
  /** sound track whose audible clips automatically lower this track, without needing a transcript */
  duckUnder?: string;
  /** sound tracks: where the track sits between left (-1) and right (1) */
  pan?: number;
  /** this track is a bus: it holds no sound, its volume, pan and mute apply to the tracks that feed it */
  bus?: boolean;
  /** the bus (a track with `bus`) this track feeds */
  to?: string;
  /** ordered audio processors after this sound track's clips are summed; also available on a bus */
  effects?: AudioEffect[];
  /** lane height in the timeline, px */
  height?: number;
}

export interface Composition {
  name: string;
  width: number;
  height: number;
  fps: number;
  /** seconds */
  duration: number;
  /** 'sequence': a film put together on `tracks`; the engine reads it like any composition */
  kind?: 'sequence';
  /** the lanes of a sequence, bottom to top */
  tracks?: SequenceTrack[];
  /** plate under the layers; null for a transparent render */
  background?: Prop<string> | null;
  motionBlur?: MotionBlur;
  /** 2.5D camera; without it, depth does nothing */
  camera?: Camera;
  /** the editor keeps its duration at the end of its content (where its last layer ends) after each change */
  fitContent?: boolean;
  markers?: Marker[];
  /** finishing effects applied to the whole frame */
  effects?: Effect[];
  /** how its sound is finished: the master's loudness (LUFS, null: as mixed) and the share of the room the effects have in common */
  sound?: { loudness?: number | null; room?: number; tempo?: number | null };
  layers: Record<string, Layer>;
  /** root stack, bottom to top */
  order: string[];
  /** what it exposes as a component: its comp layers give these values */
  params?: Record<string, ComponentParam>;
  /** the editor's guides (plan K3): vertical lines at x, horizontal ones at y (px), locked or not; never drawn by a render */
  guides?: { x?: number[]; y?: number[]; locked?: boolean };
  /** the editor's layout grid (plan K3): columns and their gutters inside a margin, and a square step (px); never drawn by a render */
  layoutGrid?: { columns?: number; gutter?: number; margin?: number; step?: number };
  /**
   * a format of another composition (plan S5): the editor keeps their layers' content the same (a text changed in one is changed
   * in the other), each its own place and size; never read by a render
   */
  linked?: string;
  /** the picture that stands for another composition where it is published (plan S14): its cover, its thumbnail; never read by a render */
  cover?: string;
}

/**
 * A field of a template (plan S2): what the person fills in, in the order of the film. A text names its layer (in the root
 * composition unless `comp` says otherwise) and its property, with the length it reads well at; an image, a logo or a music its
 * asset; a colour its token; the duration the film's.
 */
export type TemplateField =
  | { kind: 'text'; layer: string; prop?: string; comp?: string; label?: string; max?: number }
  | { kind: 'image'; asset: string; label?: string; fit?: 'cover' | 'contain' }
  | { kind: 'logo'; asset: string; label?: string }
  | { kind: 'music'; asset: string; label?: string }
  | { kind: 'color'; token: string; label?: string }
  | { kind: 'duration'; label?: string; min?: number; max?: number };

export interface TrammeDoc {
  /** optional link to the JSON Schema, for editors */
  $schema?: string;
  schema: typeof SCHEMA_VERSION;
  /** fields: what a template asks to be filled in (plan S2) */
  meta: { title: string; description?: string; fields?: TemplateField[]; [k: string]: unknown };
  tokens: Record<string, Token>;
  assets: Record<string, Asset>;
  /** looks and animations defined once, applied to layers by name (Layer.styles) */
  styles?: Record<string, Style>;
  compositions: Record<string, Composition>;
  /** composition rendered by default */
  root: string;
  /**
   * module assets that extend the vocabulary: each exports `nodes` and/or
   * `effects` (arrays of NodeType / EffectType), registered before validation
   */
  plugins?: string[];
}
