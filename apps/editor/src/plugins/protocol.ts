// The messages between the editor and the plugin sandbox: one browser worker
// per project, where the plugins' tools and checks run with no page rights
// (docs/plugin-isolation.md, stage 1). The worker imports the plugin modules,
// answers with what they declare, and runs their authoring-time code against
// a context bridged over these messages. Everything that crosses is plain
// data: live objects (elements, Path2D, functions) stay on their own side.

import type { BuildData } from '../build-kit.ts';
import type { CheckType, NodeType, EffectType, KitType, ModifierType, PluginMeta, PresetType, PromptType, ToolType, EvaluatedTransform, SoundCue, MediaClock, MotionReport, Quad, QualityIssue } from '@tramme/core';

/** plain evaluated values used by selection geometry; node callbacks stay in the worker */
export type LayerSample = { id: string; props: Record<string, unknown>; transform: EvaluatedTransform; masks: { id: string; props: Record<string, unknown> }[] } | { id: string; err: string };
/** placed layer data for area selection; node callbacks and raw properties stay in the worker */
export type PlacedSample = { id: string; name: string; type: string; box: { x: number; y: number; w: number; h: number } | null; opacity: number; locked?: boolean; textSize?: number; hasText?: boolean };
/** file/composition time mapping for authoring tools; no evaluator callback crosses */
export type ClockSample = { clock: MediaClock; fileTimes: number[]; moments: number[][] };
export type MotionSample = { times: number[]; motion: number[] };

/** a plugin as the sandbox sees it: its declarations, without any function */
export interface PluginDecl {
  id: string;
  meta?: PluginMeta;
  /** the tools, without their `run` (the page wraps them) */
  tools: Omit<ToolType, 'run'>[];
  /** the checks, without their `run` */
  checks: Omit<CheckType, 'run'>[];
  /** the nodes' schemas, for the tools that read the vocabulary */
  nodes: SchemaNode[];
  effects: SchemaEffect[];
  modifiers: SchemaModifier[];
  /** the tours, as the page's tour engine reads them */
  tours: unknown[];
  /** the interface translations the module carries */
  messages: unknown;
  /** its data exports, plain already: the workflows, the style kits, the add menu's presets (an installed plugin's reach the page only this way) */
  prompts?: PromptType[];
  kits?: KitType[];
  presets?: PresetType[];
}

/** a node without its code: what a tool inside the sandbox may still read */
export interface SchemaNode {
  type: string;
  title: string;
  category: string;
  description?: string;
  ai?: NodeType['ai'];
  props: NodeType['props'];
  container?: boolean;
  /** the props it takes when added from a menu (plain data) */
  added?: NodeType['added'];
  sized?: NodeType['sized'];
  /** the node declares a `path` (its outline can be read as data by the draw protocol) */
  hasPath?: boolean;
  /** the node declares viewport `handles` */
  hasHandles?: boolean;
  /** the node declares a vector `export` */
  hasExport?: boolean;
}

export interface SchemaEffect {
  type: string;
  title: string;
  category: string;
  description?: string;
  ai?: EffectType['ai'];
  props: EffectType['props'];
  stage: EffectType['stage'];
  /** a transition between two shots (plan G1) */
  transition?: boolean;
}

export interface SchemaModifier {
  type: string;
  title: string;
  description: string;
  ai?: ModifierType['ai'];
  params: ModifierType['params'];
}

/** what a tool run ships across: the document and its moment, the project's base */
export interface ToolCtxData {
  doc: unknown;
  compId: string;
  time: number;
  selection: string[];
  docUrl: string;
}

/** what a check run ships across: the sampled composition as plain data */
export interface CheckCtxData {
  doc: unknown;
  compId: string;
  comp: unknown;
  step: number;
  /** each placed layer with its node's schema in place of the node itself */
  samples: unknown[];
}

// ── the sandboxed drawing (stage 2) ───────────────────────────

/** a composition's layer as the sandboxed draw code may read it (host.layer) */
export interface LayerSnapshot {
  id: string;
  props: unknown;
  transform: { anchor: [number, number]; position: [number, number]; scale: [number, number]; rotation: number; opacity: number };
  in: number;
  out: number;
}

/** the document's side of the sandbox, shipped when it changes */
export interface SandboxDoc {
  doc: unknown;
  docUrl: string;
  /** the loaded pictures of the document's image assets (copied, not transferred) */
  images: Record<string, unknown>;
  /** the parsed json assets */
  json: Record<string, unknown>;
  /** approved model bytes, copied into the worker with the document */
  models?: Record<string, ArrayBuffer>;
  /** approved font bytes supplied by the host; the worker cannot fetch URLs */
  fonts: { url: string; family: string; weight?: string; data?: ArrayBuffer }[];
}

/** one sandboxed layer to draw for a frame */
export interface DrawItem {
  /** the layer id */
  id: string;
  /** the node type */
  type: string;
  /** the evaluated props at this instant */
  props: unknown;
  /** the simulation state at this frame, when the node simulates (the state stays computed on the page) */
  state?: unknown;
  /** composition time and frame index */
  t: number;
  frame: number;
}

/** a frame's drawing order: what every item's host may read */
export interface DrawPayload {
  frame: number;
  comp: { width: number; height: number; duration: number; fps: number };
  /** the composition's layers at this instant (host.layer) */
  layers: LayerSnapshot[];
  items: DrawItem[];
}

/** a whole composition to evaluate and draw in the sandbox */
export interface FramePayload {
  compId: string;
  t: number;
  /** canvas pixels per composition pixel (the preview draws smaller) */
  scale: number;
  /** overrides the composition's motion blur sample count */
  samples?: number;
  shutter?: number;
  motionBlur?: 'velocity';
  width: number;
  height: number;
  /** the video frames the page decoded for this frame, under videoKey(id, t) (copied, not transferred) */
  videos?: Record<string, unknown>;
  /** each video's own size, by asset id: the frames sent while the preview moves are made smaller, the layout keeps the file's */
  videoSizes?: Record<string, [number, number]>;
}

/** a frame of a video asset a sandbox frame draws: its asset, its time in the file, and the canvas pixels it lands on when its layer says */
export interface VideoNeed { id: string; t: number; w?: number; h?: number }

/** what a sandbox frame gives back: its picture and the video frames it drew, or the video frames it still lacks */
export interface FrameAnswer { bitmap?: unknown; err?: string; need?: VideoNeed[]; drew?: VideoNeed[]; /** the layer that failed, when the error is one layer's */ layer?: { id: string; name?: string; compId: string; t: number; reason: string } }

/** a whole SVG still or Lottie file converted in the sandbox, where the document's expressions may run */
export type VectorFormat = 'svg' | 'lottie';
/** an approved asset's bytes for a vector conversion (the sandbox reads no file itself) */
export interface VectorFile { data: Uint8Array; mime: string; width: number; height: number }
/** how an SVG is written (plan D16): its text as outlines rather than with its fonts, the film as an animated SVG rather than a still */
export interface VectorOptions { text?: 'embed' | 'outline'; animated?: boolean }
/** the options a page may ask for, nothing else crossing */
export function vectorOptions(o: unknown): VectorOptions {
  const v = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>;
  return { ...(v.text === 'outline' ? { text: 'outline' as const } : {}), ...(v.animated === true ? { animated: true } : {}) };
}
/** the converted text (SVG markup or Lottie JSON) and what the conversion could not carry */
export interface VectorAnswer { text: string; warnings: string[] }

/** the key a decoded video frame crosses under: the asset and its time in the file, to the microsecond */
export const videoKey = (id: string, t: number) => `${id}@${Math.round(t * 1e6)}`;

/** what one item drew: its picture (over its bounds), or why it failed */
export interface DrawResult {
  id: string;
  ok: boolean;
  /** the picture, of area's size in pixels (or of w × h for gl nodes) */
  bitmap?: unknown;
  /** the bounds the picture covers, in the layer's local space */
  area?: { x: number; y: number; w: number; h: number };
  /** the node's outline as SVG path data (for clips and the viewport) */
  path?: string;
  /** the node's viewport handles at these props */
  handles?: unknown[];
  err?: string;
  /** what the error stands for when it is a layer's state, not a fault (a file loading, missing, nothing chosen; plan B19, C6) */
  failure?: { kind: string; what?: string; prop?: string; file?: string };
}

// ── the messages ──────────────────────────────────────────────

/** the page asks, the sandbox answers or asks back */
export type ToWorker =
  | { kind: 'load'; plugins: { id: string; url: string }[] }
  | { kind: 'tool'; name: string; input: unknown; ctx: ToolCtxData; call: number }
  | { kind: 'check'; name: string; ctx: CheckCtxData; call: number }
  /** a scene builder's script run with the kit (build-kit.ts); answered by a result holding its BuildOutput */
  | { kind: 'build'; code: string; data: BuildData; call: number }
  | { kind: 'doc'; doc: SandboxDoc }
  | { kind: 'draw'; call: number; payload: DrawPayload }
  | { kind: 'render'; call: number; payload: FramePayload }
  | { kind: 'evaluate'; call: number; address: string; t: number; compId: string }
  | { kind: 'evaluateSeries'; call: number; addresses: string[]; times: number[]; compId: string }
  | { kind: 'evaluateLayers'; call: number; ids: string[]; t: number; compId: string }
  | { kind: 'soundCues'; call: number; compId: string }
  | { kind: 'sampleClock'; call: number; compId: string; layerId: string; compTimes: number[]; fileTimes: number[] }
  | { kind: 'pictureMotion'; call: number; compId: string }
  | { kind: 'motionReport'; call: number; compId: string; from: number; to: number }
  | { kind: 'sampleQuads'; call: number; compId: string; layerId: string; times: number[] }
  | { kind: 'qualityChecks'; call: number; compId: string }
  | { kind: 'samplePlaced'; call: number; t: number; compId: string }
  | { kind: 'export'; call: number; type: string; props: unknown }
  | { kind: 'vector'; call: number; format: VectorFormat; doc: unknown; t: number; compId: string; files: Record<string, VectorFile>; opts?: VectorOptions }
  | { kind: 'abort'; call: number }
  | { kind: 'answer'; id: number; ok?: unknown; err?: string };

/** the sandbox speaks */
export type FromWorker =
  /** urls[i]: the address plugins[i] was loaded from (a plugin may be asked again at another one meanwhile) */
  | { kind: 'loaded'; plugins: PluginDecl[]; urls: string[] }
  | { kind: 'loadFailed'; id: string; url: string; message: string }
  | { kind: 'result'; call: number; ok?: unknown; err?: string }
  | { kind: 'drawn'; call: number; frame: number; results: DrawResult[] }
  | { kind: 'rendered'; call: number; bitmap?: unknown; err?: string; need?: VideoNeed[]; drew?: VideoNeed[] }
  | { kind: 'evaluated'; call: number; value?: unknown; err?: string }
  | { kind: 'evaluatedSeries'; call: number; values?: unknown[][]; err?: string }
  | { kind: 'evaluatedLayers'; call: number; values?: LayerSample[]; err?: string }
  | { kind: 'soundCues'; call: number; values?: SoundCue[]; err?: string }
  | { kind: 'sampledClock'; call: number; value?: ClockSample; err?: string }
  | { kind: 'pictureMotion'; call: number; value?: MotionSample; err?: string }
  | { kind: 'motionReport'; call: number; value?: MotionReport; err?: string }
  | { kind: 'sampledQuads'; call: number; value?: Quad[]; err?: string }
  | { kind: 'qualityChecked'; call: number; values?: QualityIssue[]; err?: string }
  | { kind: 'sampledPlaced'; call: number; values?: PlacedSample[]; err?: string }
  | { kind: 'exported'; call: number; svg?: string; lottie?: unknown; err?: string }
  | { kind: 'vectored'; call: number; text?: string; warnings?: string[]; err?: string }
  | { kind: 'ask'; id: number; call: number; q: Ask }
  | { kind: 'progress'; call: number; done: number; total: number; step?: string };

/** what a running tool or check needs from the page */
export type Ask =
  | { kind: 'readText'; path: string }
  | { kind: 'readFile'; path: string }
  | { kind: 'packFile'; path: string }
  | { kind: 'files' }
  | { kind: 'writeFile'; path: string; data: { text: string } | { bytes: ArrayBuffer } }
  | { kind: 'renderStill'; t: number; compId?: string }
  | { kind: 'transcript'; assetId: string; ask: boolean }
  | { kind: 'data'; assetId: string }
  | { kind: 'fetch'; url: string; method?: string; headers?: Record<string, string>; body?: string | ArrayBuffer };
