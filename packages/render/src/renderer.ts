// The frame pipeline, the same for the editor preview and the export:
// evaluate the document at each sub-frame time inside the shutter, draw it
// with the Canvas2D backend, accumulate in linear light, then finish
// (background plate, finishing effects, grain) in the compositor.

import { projectPalette, morphFrame, readableProps, morphLinks, nestedTime, type NestedTiming, assertValid, DocSchema, Evaluator, fitText, graphemes, textUnits, animatorStates, gpuLosses, invertMat, type LayerError, srgbToLinear, layerMatrix, matMul, type EvaluatedLayer, type Mat2D, parseColor, type Composition, type TrammeDoc, type EvaluatedEffect, type EvaluatedFrame, type Host, type Instance, type PluginModule, type Registry, mirrorCanvas, layoutDirection } from '@tramme/core';
import { AssetStore } from './assets.ts';
import { liveContexts } from './gpu.ts';
import { cameraPlace, CanvasPool, canvasOptions, scenePlate, drawComposed, drawFrame, drawLayers, type DrawEnv, type FailureLabels, type HostFactory } from './canvas2d.ts';
import { Compositor, type Finish, type FinishPass, type Look } from './compositor.ts';
import { finishPasses } from './passes.ts';
import { noParts, type FrameParts } from './timing.ts';
import type { VectorScope } from './vector.ts';

export interface RenderOptions {
  /** sub-frames: overrides the composition's motion blur (1 for a fast preview) */
  samples?: number;
  motionBlur?: 'velocity';
  shutter?: number;
  /** render into the float target for readYUV / readRGBA instead of the visible canvas */
  toFbo?: boolean;
  /** overlay drawn over the frame (safe zones, grid), straight alpha */
  hud?: TexImageSource | null;
  /** checkerboard behind transparency (preview) */
  checker?: boolean;
}

/** how long a complete frame waits for what it lacks (a video frame being decoded, a plugin's picture from the sandbox) */
export const SETTLE_LIMIT = 20_000;
/** the first frame of a render opens its files and decoders (a 4K source of 150 MB, several pages at once): it waits longer */
export const FIRST_SETTLE_LIMIT = 120_000;

function shutterLimits(t: number, comp: Composition): [number, number] {
  let lo = 0, hi = comp.duration;
  const cuts = (comp.markers || []).filter((m) => m.kind === 'cut').map((m) => m.t).sort((a, b) => a - b);
  for (const c of cuts) {
    if (c <= t + 1e-9) lo = Math.max(lo, c);
    else { hi = Math.min(hi, c); break; }
  }
  return [lo, hi - 1e-5];
}

/** sample times inside the shutter, never straddling a cut marker or the ends */
export function subTimes(t: number, n: number, shutter: number, comp: Composition): number[] {
  if (n <= 1 || shutter <= 0) return [t];
  const span = shutter / comp.fps;
  const [lo, hi] = shutterLimits(t, comp);
  const ts: number[] = [];
  for (let i = 0; i < n; i++) ts.push(Math.min(hi, Math.max(lo, t + ((i + 0.5) / n - 0.5) * span)));
  return ts;
}

/**
 * How each layer moves across the shutter, for the fast motion blur, from
 * the frame evaluated at the shutter's two edges without drawing them: the
 * layer's whole transform (position, rotation, scale, anchor; the camera's
 * placement for a root layer) at each edge, relative to the frame's
 * instant, in its parent's space. A layer whose content changes meanwhile
 * (its props, effects or masks differ between the edges, or it simulates)
 * cannot be carried as one picture: it is evaluated at `samples` sub-frames
 * instead, drawn at each and averaged.
 */
export function velocityOf(evaluator: Evaluator, frame: EvaluatedFrame, shutter: number, samples = 8, edges?: [number, number]): DrawEnv['motion'] {
  const { comp, t, compId } = frame;
  const [lo, hi] = shutterLimits(t, comp);
  const half = shutter / comp.fps / 2;
  // a nested composition's own times at the edges (its speed, its loop): across a loop's seam, nothing to follow
  if (edges && !(edges[0] <= t && t <= edges[1] && edges[1] > edges[0])) return undefined;
  const t0 = edges ? edges[0] : Math.max(lo, t - half), t1 = edges ? edges[1] : Math.max(t, Math.min(hi, t + half));
  const frameAt = (ts: number) => (ts === t ? frame : evaluator.frame(ts, compId, frame.instance));
  /** every layer of a frame by id, a root one placed by the camera */
  const layersOf = (f: EvaluatedFrame) => {
    const all = new Map<string, EvaluatedLayer>();
    const visit = (layers: EvaluatedLayer[], root: boolean) => {
      for (const L of layers) {
        const placed = root && f.camera ? cameraPlace(L, f.camera, comp.width, comp.height) : L;
        if (placed) all.set(L.id, placed);
        visit(L.children, false);
      }
    };
    visit(f.layers, true);
    return all;
  };
  const now = layersOf(frame);
  const before = layersOf(frameAt(t0));
  const after = layersOf(frameAt(t1));
  const content = (L: EvaluatedLayer) => { try { return JSON.stringify([L.props, L.effects.map((e) => e.props), L.masks?.map((m) => m.props)]); } catch { return null; } };
  let subs: Map<string, EvaluatedLayer>[] | null = null;
  const framesOf = (id: string) => {
    const n = Math.max(2, samples);
    subs ??= (edges ? Array.from({ length: n }, (_, i) => t0 + ((i + 0.5) / n) * (t1 - t0)) : subTimes(t, n, shutter, comp)).map((ts) => layersOf(frameAt(ts)));
    const frames = subs.map((m) => m.get(id)).filter((L): L is EvaluatedLayer => !!L);
    return frames.length ? { frames } : undefined;
  };
  return (layer) => {
    const L = now.get(layer.id), a = before.get(layer.id), b = after.get(layer.id);
    if (!L || !a || !b) return;
    if (L.node.simulate || content(a) !== content(L) || content(b) !== content(L)) return framesOf(layer.id);
    const inv = invertMat(layerMatrix(L.transform));
    if (!inv) return;
    const edges = [matMul(layerMatrix(a.transform), inv), matMul(layerMatrix(b.transform), inv)] as [Mat2D, Mat2D];
    if (edges.every((e) => e.every((v, i) => Math.abs(v - [1, 0, 0, 1, 0, 0][i]) < 1e-9))) return;
    return { edges };
  };
}

/** compositor settings from the composition's finishing effects */
/** how long a frame waits for a graphics card taken back to come back before it stops (plan B24) */
export const RESTORE_WAIT_MS = 10_000;
/** how many times one frame is drawn again across losses before it stops */
const MAX_RESTORES = 5;

/** the graphics card was taken back and did not come back in time: the frame (an export) stops, saying so */
export class GpuLostError extends Error {
  readonly waited: number;
  constructor(waited: number) { super(`graphics context lost: the graphics card did not come back within ${Math.round(waited / 1000)} s`); this.name = 'GpuLostError'; this.waited = waited; }
}

/** what a complete frame takes: the render options, an abort, how long it waits for missing pictures and for a lost graphics card */
export type CompleteOptions = RenderOptions & { signal?: AbortSignal; settleLimit?: number; restoreWait?: number };

export function finishOf(effects: EvaluatedEffect[], frame: number): { fx: Finish; seed: number } {
  const fx: Finish = { bloom: 0, bloomThreshold: 0.85, vignette: 0, grain: 0, exposure: 1 };
  let seed = frame + 1;
  for (const e of effects) {
    const p = e.props as Record<string, number>;
    if (e.type === 'look.vignette') { if ((e.props as { over?: string }).over === 'picture') fx.vignetteAll = p.amount; else fx.vignette = p.amount; }
    else if (e.type === 'look.grain') { fx.grain = p.amount; seed = p.seed; }
    else if (e.type === 'look.bloom') { fx.bloom = p.amount; fx.bloomThreshold = p.threshold; }
    else if (e.type === 'look.exposure') fx.exposure = p.value;
  }
  return { fx, seed };
}

/**
 * What the compositor and the scene take from a frame's background and
 * finishing effects: the finish, the grain's seed, the plate the compositor
 * lays under the layers, or the background painted in the scene instead
 * when a layer blends (scenePlate; the compositor then lays none).
 */
export function frameLook(frame: EvaluatedFrame, checker = false): { fx: Finish; seed: number; look: Look; plate: string[] | null } {
  const { fx, seed } = finishOf(frame.effects, frame.frame);
  const bg = frame.background ? parseColor(frame.background) : null;
  const plate = scenePlate(frame, bg ? [bg[0], bg[1], bg[2]] : null, fx.vignette);
  return { fx, seed, plate, look: { bg: bg && !plate ? [srgbToLinear(bg[0] / 255), srgbToLinear(bg[1] / 255), srgbToLinear(bg[2] / 255)] : null, checker } };
}

/** the size a composition renders at for a scale: width a multiple of 8, even height (the encoders' and compositor's rule) */
export function renderSize(width: number, height: number, scale: number): { width: number; height: number } {
  return { width: Math.max(8, Math.round((width * scale) / 8) * 8), height: Math.max(2, Math.round((height * scale) / 2) * 2) };
}

/** how long before its in point a layer gets ready (s): a seek to a keyframe a second back decodes in well under that */
export const LEAD = 0.6;
/** frames brought in ahead of the one playing */
export const AHEAD_FRAMES = 2;

export interface RendererOptions {
  /** false: blur, shadow and glow run as GLSL even where the canvas has filters (tests; how Safari draws them) */
  canvasFilters?: boolean;
  /** the words the preview draws a layer's state with (choose a file, a folder; plan B19): English when not given */
  failureLabels?: FailureLabels;
  compId?: string;
  /** 'cpu' (default): exact analytic anti-aliasing; 'gpu': faster, less precise on paths */
  raster?: 'cpu' | 'gpu';
  /** render size as a fraction of the composition (previews); 1 for exports */
  scale?: number;
  /** false: the picture is read right after drawing, never later (preview): one copy less per frame */
  preserve?: boolean;
  /** true (the editor's preview): a layer or effect that fails is drawn as a red frame and listed in `errors`, the rest renders; exports keep failing */
  /** heavy effects worked out at half size (the preview while it plays: plan H16) */
  lightEffects?: boolean;
  isolate?: boolean;
  /** true (the editor's preview, when its setting asks): a video with a proxy plays its proxy; exports leave it out */
  proxies?: boolean;
  /**
   * What the registry takes from a plugin module, as the caller wants it: the
   * editor strips the tools and checks, which run in its sandbox instead
   * (docs/plugin-isolation.md) — without the hook, the whole module is used.
   */
  pluginModule?: (mod: PluginModule, id: string) => PluginModule;
  /**
   * The sandbox owns the plugin's modules: the asset store skips them (their
   * code never loads on the page) and the registry takes what
   * `sandboxDeclarations` builds from the sandbox's declarations.
   */
  sandboxModules?: boolean;
  /** the registry module of a plugin, built from the sandbox's declarations (required when sandboxModules) */
  sandboxDeclarations?: (id: string) => PluginModule;
  /**
   * true (exports at more than 8 bits): the layers are drawn on canvases of half floats and composited from
   * them, so no step of the picture is rounded to 8 bits before the encoder (canvasOptions)
   */
  deep?: boolean;
  /**
   * true (the editor served from this machine, the tests): every simulation state is frozen, so a node or a plugin
   * whose step changes the state it is given (forbidden: earlier states are kept as checkpoints) fails at once, named
   */
  freezeStates?: boolean;
}

export class Renderer {
  doc!: TrammeDoc;
  compId!: string;
  comp!: Composition;
  /** the base vocabulary plus the document's plugins */
  registry!: Registry;
  evaluator!: Evaluator;
  readonly assets: AssetStore;
  compositor!: Compositor;
  readonly scene: HTMLCanvasElement;
  readonly out: HTMLCanvasElement;
  private sctx: CanvasRenderingContext2D;
  private pool: CanvasPool;
  private base: Registry;
  /** layer objects already prepared: documents share unchanged layers between versions */
  private loadedLayers = new WeakSet<object>();
  /** requested render scale, and the one applied per axis (sizes rounded for the compositor) */
  /** render size as a fraction of the composition (see setScale) */
  scale = 1;
  private sx = 1;
  private sy = 1;
  /** frames drawn quickly, a little less finely (Host.quick): the preview sets it while it moves; exports keep false */
  quick = false;
  /** heavy effects worked out at half size (plan H16): the preview sets it while it plays, when the person asks for it; exports keep false */
  lightEffects = false;
  /** seed of the last finished frame (for the YUV / RGBA dither) */
  lastSeed = 0;
  /** the picture laid over every frame this renderer finishes, by the frame's time, at the render's size, straight alpha: the watermark of an export (null: none) */
  stamp: ((t: number) => TexImageSource) | null = null;
  /** time spent evaluating, drawing and waiting for video since the last reset (ms; readback and send are the export's) */
  times: FrameParts = noParts();
  /** what the last frame drawn was missing (video frames being decoded) */
  private pending: Promise<unknown>[] = [];
  /** the sub-frame being drawn, from the frame's own time (s): Host.shutter */
  private shutterOffset = 0;
  private preserve = true;
  private isolate = false;
  private canvasFilters: boolean | undefined;
  private failureLabels: FailureLabels | undefined;
  private pluginModule?: RendererOptions['pluginModule'];
  /** the sandbox owns the plugin's modules: the asset store skips them and the registry takes `sandboxDeclarations`; the editor flips it when the setting changes */
  sandboxModules = false;
  private sandboxDeclarations?: RendererOptions['sandboxDeclarations'];
  /** what failed in the last frame drawn (isolate mode): layer id -> message */
  readonly errors = new Map<string, string>();
  /** the preview's layers that wait for a setting to be chosen, with its name, at the last frame drawn (plan C6) */
  readonly waiting = new Map<string, string>();
  /** the layers that failed to evaluate for the frame being rendered (the preview) */
  private evalErrors = new Map<string, string>();
  /** every simulation state frozen (RendererOptions.freezeStates) */
  private freezeStates = false;
  /** simulations: a state every CHECKPOINT frames from the in point, and the last one computed */
  private sims = new Map<string, { checkpoints: Map<number, unknown>; last: { frame: number; state: unknown } | null }>();

  /** the layers kept at half floats (RendererOptions.deep) */
  readonly deep: boolean;

  private constructor(base: Registry, docUrl: string, out: HTMLCanvasElement, raster: 'cpu' | 'gpu', doc: TrammeDoc, deep = false) {
    this.deep = deep;
    this.base = base;
    this.out = out;
    this.assets = new AssetStore(doc, docUrl);
    this.scene = document.createElement('canvas');
    this.sctx = this.scene.getContext('2d', canvasOptions(raster === 'cpu', deep))!;
    this.pool = new CanvasPool(raster === 'cpu', Infinity, deep);
  }

  /** a renderer ready for its first frame: assets and plugins loaded, document validated */
  static async open(doc: TrammeDoc, base: Registry, docUrl: string, out: HTMLCanvasElement, opts: RendererOptions = {}): Promise<Renderer> {
    const r = new Renderer(base, docUrl, out, opts.raster ?? 'cpu', doc, opts.deep);
    r.scale = opts.scale ?? 1;
    r.preserve = opts.preserve ?? true;
    r.isolate = opts.isolate ?? false;
    r.lightEffects = opts.lightEffects ?? false;
    r.canvasFilters = opts.canvasFilters;
    r.failureLabels = opts.failureLabels;
    r.pluginModule = opts.pluginModule;
    r.sandboxModules = opts.sandboxModules ?? false;
    r.sandboxDeclarations = opts.sandboxDeclarations;
    r.freezeStates = opts.freezeStates ?? false;
    r.assets.sandboxModules = r.sandboxModules;
    r.assets.useProxies = opts.proxies ?? false;
    await r.setDoc(doc, { compId: opts.compId });
    return r;
  }

  /**
   * Switch to another version of the document: loads new or changed assets
   * (and `reload` ones), re-registers plugins, validates, prepares new layers.
   * Throws on an invalid document and keeps the previous state.
   * trusted: the caller already validated it (an editor's drafts): no validation.
   * fresh: the registry built again from the base and the plugins (the installed plugins attached to the old one changed).
   */
  async setDoc(doc: TrammeDoc, { compId, reload = [], trusted = false, fresh = false }: { compId?: string; reload?: string[]; trusted?: boolean; fresh?: boolean } = {}): Promise<void> {
    if (!trusted) {
      const parsed = DocSchema.safeParse(doc);
      if (!parsed.success) throw new Error(`invalid document: ${parsed.error.issues[0]?.message}`);
    }
    // pictures are kept no larger than the frames can show: three times the largest composition's side, at most
    this.assets.keptSide = Math.min(8192, 3 * Math.max(1, ...Object.values(doc.compositions).map((c) => Math.max(c.width, c.height))));
    // the preview goes on without a file that is missing; an export refuses, naming every one
    await this.assets.sync(doc, reload, this.isolate);
    const samePlugins = this.registry && !fresh && !reload.length && doc.plugins === this.doc?.plugins && (doc.plugins || []).every((id) => doc.assets[id] === this.doc.assets[id]);
    const registry = samePlugins ? this.registry : this.base.clone();
    if (!samePlugins) for (const id of doc.plugins || []) {
      if (this.sandboxModules) registry.use(this.sandboxDeclarations!(id), id);
      else registry.use(this.pluginModule?.(this.assets.get(id), id) ?? this.assets.get(id), id);
    }
    if (!trusted) assertValid(doc, registry);
    this.doc = doc;
    this.registry = registry;
    // analyses (JSON assets) reach the expressions and modifiers that follow the music
    this.evaluator = new Evaluator(doc, registry, {
      data: (id) => (this.assets.has(id) ? this.assets.get(id) : undefined), allowExpressions: !this.sandboxModules,
      // the preview: a layer that fails to evaluate is drawn as failed and listed, the rest of the frame evaluates
      ...(this.isolate ? { onLayerError: (e: LayerError) => { this.evalErrors.set(e.layerId, e.reason.message); this.errors.set(e.layerId, e.reason.message); } } : {}),
    });
    this.compId = compId ?? (doc.compositions[this.compId] ? this.compId : doc.root);
    const comp = this.evaluator.comp(this.compId);
    const resized = !this.comp || comp.width !== this.comp.width || comp.height !== this.comp.height;
    this.comp = comp;
    if (resized) this.resize();
    if (reload.length) this.loadedLayers = new WeakSet();
    // a simulation may read anything of the document: computed again after any change
    this.sims.clear();
    await this.loadLayers();
  }

  /** render at a fraction of the composition size (previews); exports keep 1 */
  setScale(scale: number) {
    if (Math.abs(scale - this.scale) < 1e-6) return;
    this.scale = scale;
    this.resize();
  }

  /** free the graphics card's resources and the decoded media; `giveBack` (an export, whose canvas is not drawn on again): its context too, at once. The renderer is not drawn with again */
  dispose(giveBack = false) { this.compositor?.dispose(giveBack); this.assets.dispose(); this.sims.clear(); }

  /** canvases and compositor at the render size (width multiple of 8, even height) */
  private resize() {
    const { width: W, height: H } = this.comp;
    const { width: w, height: h } = renderSize(W, H, this.scale);
    this.sx = w / W; this.sy = h / H;
    if (this.scene.width === w && this.scene.height === h && this.compositor && !this.compositor.lost) return;
    this.scene.width = w; this.scene.height = h;
    this.out.width = w; this.out.height = h;
    if (this.compositor?.lost) { this.compositor.dispose(); this.compositor = undefined!; }
    if (this.compositor) this.compositor.resize(w, h);
    else this.compositor = new Compositor(this.out, w, h, { preserve: this.preserve, deep: this.deep });
  }

  /** let each node prepare once per layer state (code modules run their init), in every composition */
  private async loadLayers() {
    for (const [compId, comp] of Object.entries(this.doc.compositions)) {
      for (const [id, layer] of Object.entries(comp.layers)) {
        if (this.loadedLayers.has(layer)) continue;
        const node = this.registry.node(layer.type);
        // Evaluating any layer's props here can execute an expression on the
        // trusted page. The isolated worker prepares and draws those layers.
        if (node.load && !this.sandboxModules) {
          const t = layer.in ?? 0;
          const L = this.evaluator.layerAt(id, t, compId);
          try { await node.load(L.props, this.hostFactory({ t, frame: Math.round(t * comp.fps) }, compId)(id)); }
          catch (e) {
            // the preview opens all the same: the frame draws that layer as what it is (its file missing,
            // a real error), and the load is tried again at the next change; an export stops here
            if (!this.isolate) throw e;
            continue;
          }
        }
        this.loadedLayers.add(layer);
      }
    }
  }

  /** during a fast motion blur: how long the shutter stays open (s, in the time of the composition being drawn), and the sub-frames of a layer drawn at each */
  private blur: { span: number; samples: number } | null = null;

  hostFactory(f: { t: number; frame: number; instance?: Instance }, compId = this.compId): HostFactory {
    const { assets } = this;
    const comp = this.evaluator.comp(compId);
    return (layerId: string): Host => ({
      layerId, layerIn: comp.layers[layerId]?.in ?? 0, layerOut: comp.layers[layerId]?.out ?? comp.duration, lang: typeof this.doc.meta?.lang === 'string' ? this.doc.meta.lang : undefined, palette: projectPalette(this.doc.tokens),
      t: f.t, frame: f.frame, shutter: this.shutterOffset, ...(this.blur ? { shutterSpan: this.blur.span } : {}), quick: this.quick, fps: comp.fps, width: comp.width, height: comp.height, duration: comp.duration,
      asset: <T>(id: string) => assets.use<T>(id, (p) => { this.pending.push(p); }),
      assetInfo: (id: string) => assets.info(id),
      fitText, graphemes, textUnits, animatorStates, mirror: mirrorCanvas, layoutDirection,
      assetUrl: (id: string) => assets.url(id),
      compositionSize: (id: string) => { const c = this.doc.compositions[id]; return c ? { width: c.width, height: c.height, duration: c.duration } : null; },
      // false when something it shows was still loading (it was deferred): a node keeping the picture draws it again
      drawComposition: (ctx: CanvasRenderingContext2D, id: string, t: number, instance?: Instance, edges?: [number, number]) => { const n = this.pending.length; this.drawNested(ctx, id, t, instance, edges); return this.pending.length === n; },
      drawLayer: (ctx: CanvasRenderingContext2D, id: string) => { const L = this.layerOf(id, f.t, compId, f.instance); if (L) drawLayers(ctx, [{ ...L, layer: { ...L.layer, visible: true } }], this.env(f, compId)); },
      layer: (id: string) => { const L = this.layerOf(id, f.t, compId, f.instance); return L ? { props: readableProps(L.node, L.props), transform: L.transform, in: L.layer.in ?? 0, out: L.layer.out ?? comp.duration } : null; },
      state: <T>() => this.simState(compId, layerId, f.t, f.instance) as T,
      valueAt: (prop: string, t: number) => { try { return this.evaluator.value(`${layerId}.${prop}`, t, compId, f.instance); } catch { return undefined; } },
      defer: (p: Promise<unknown>) => { this.pending.push(p); },
    });
  }

  /**
   * The state of a layer's simulation at the frame nearest t: stepped in
   * order from its in point, from the closest checkpoint or the last frame
   * computed, so playing forward costs one step a frame and a jump at most
   * CHECKPOINT steps once the way there was computed.
   */
  private simState(compId: string, id: string, t: number, instance?: Instance): unknown {
    const comp = this.doc.compositions[compId], layer = comp?.layers[id];
    const sim = layer && this.registry.hasNode(layer.type) ? this.registry.node(layer.type).simulate : undefined;
    if (!sim) return undefined;
    const CHECKPOINT = 10, fps = comp.fps, start = layer.in ?? 0;
    const target = Math.max(0, Math.round((t - start) * fps));
    // each instance of a component runs its own
    const key = `${compId}/${id}${instance ? `/${instance.key}` : ''}`;
    let c = this.sims.get(key);
    if (!c) { c = { checkpoints: new Map(), last: null }; this.sims.set(key, c); }
    const at = (frame: number) => {
      const time = start + frame / fps;
      return { props: this.evaluator.layerAt(id, time, compId, instance).props, host: this.hostFactory({ t: time, frame: Math.round(time * fps), instance }, compId)(id) };
    };
    if (c.last?.frame === target) return c.last.state;
    // where to start: the last frame computed if it is just behind, else the highest checkpoint at or before the target
    let frame = -1, state: unknown;
    if (c.last && c.last.frame < target && target - c.last.frame <= CHECKPOINT) ({ frame, state } = c.last);
    else {
      for (let k = Math.floor(target / CHECKPOINT) * CHECKPOINT; k >= 0; k -= CHECKPOINT) if (c.checkpoints.has(k)) { frame = k; state = c.checkpoints.get(k); break; }
      // checkpoints are made in order: the highest one may lie before an older last frame
      if (c.last && c.last.frame < target && c.last.frame > frame) ({ frame, state } = c.last);
    }
    const kept = (x: unknown) => (this.freezeStates ? deepFreeze(x) : x);
    if (frame < 0) {
      const { props, host } = at(0);
      frame = 0; state = kept(sim.init(props, host));
      c.checkpoints.set(0, state);
    }
    while (frame < target) {
      const { props, host } = at(frame + 1);
      try { state = kept(sim.step(state, props, 1 / fps, host)); }
      catch (e) {
        if (this.freezeStates && e instanceof TypeError && /read.only|frozen|not extensible|Cannot (assign|add|delete)/i.test(e.message)) throw new Error(`${layer.type}: its simulation changed the state it was given, which earlier frames keep (${e.message})`);
        throw e;
      }
      frame++;
      if (frame % CHECKPOINT === 0) c.checkpoints.set(frame, state);
    }
    c.last = { frame, state };
    return state;
  }

  /** a layer at time t even when hidden or out of its range (layer inputs), or null */
  private layerOf(id: string, t: number, compId: string, instance?: Instance) {
    try { return this.doc.compositions[compId]?.layers[id] ? this.evaluator.layerAt(id, t, compId, instance) : null; } catch { return null; }
  }

  /** what a vector export draws layers by code with (plan D16): this renderer's hosts and drawing environment, at any time (the assets it uses loaded first: renderComplete) */
  vectorScope(): VectorScope {
    return {
      host: (compId, t) => this.hostFactory({ t, frame: Math.round(t * this.evaluator.comp(compId).fps) }, compId),
      env: (compId, t) => this.env({ t, frame: Math.round(t * this.evaluator.comp(compId).fps) }, compId),
      data: (id) => (this.assets.has(id) ? this.assets.get(id) : undefined),
    };
  }

  private env(frame: { t: number; frame: number; instance?: Instance }, compId = this.compId): DrawEnv {
    return {
      host: this.hostFactory(frame, compId), registry: this.registry, pool: this.pool, scale: [this.sx, this.sy], t: frame.t,
      ...(this.lightEffects ? { lightEffects: true } : {}),
      ...(this.canvasFilters !== undefined ? { canvasFilters: this.canvasFilters } : {}),
      ...(this.failureLabels ? { failureLabels: this.failureLabels } : {}),
      layerAt: (id, t) => this.layerOf(id, t ?? frame.t, compId, frame.instance),
      hostAt: (t) => this.hostFactory({ t, frame: Math.round(t * this.evaluator.comp(compId).fps), instance: frame.instance }, compId),
      morph: (ctx, L, fromId, p, links) => this.drawMorph(ctx, L, fromId, p, links, frame, compId),
      ...(this.isolate ? { onError: (id: string, e: Error) => { this.errors.set(id, e.message); }, onWaiting: (id: string, prop: string) => { this.waiting.set(id, prop); } } : {}),
    };
  }

  /** the morph between two scenes at p (plan G9): both compositions at their own times, blended (core's morphFrame), drawn in the incoming one's frame */
  private drawMorph(ctx: CanvasRenderingContext2D, L: EvaluatedLayer, fromId: string, p: number, links: string, frame: { t: number; instance?: Instance }, compId: string): boolean {
    const A = this.layerOf(fromId, frame.t, compId, frame.instance);
    const ca = String(A?.props.comp ?? ''), cb = String(L.props.comp ?? ''), sa = this.doc.compositions[ca], sb = this.doc.compositions[cb];
    if (!A || A.layer.type !== 'comp' || L.layer.type !== 'comp' || !sa || !sb) return false;
    const fa = this.evaluator.frame(nestedTime(A.props as unknown as NestedTiming, frame.t, A.layer.in ?? 0, sa.duration), ca);
    const fb = this.evaluator.frame(nestedTime(L.props as unknown as NestedTiming, frame.t, L.layer.in ?? 0, sb.duration), cb);
    const m = morphFrame(fa, fb, p, morphLinks(links));
    if (m.background) { ctx.fillStyle = m.background; ctx.fillRect(0, 0, sb.width, sb.height); }
    drawComposed(ctx, m, this.env(m, cb));
    return true;
  }

  /** a nested composition at its local time: background plate, then its layers (through its own camera) */
  private drawNested(ctx: CanvasRenderingContext2D, compId: string, t: number, instance?: Instance, edges?: [number, number]) {
    const f = this.evaluator.frame(t, compId, instance);
    if (f.background) { ctx.fillStyle = f.background; ctx.fillRect(0, 0, f.comp.width, f.comp.height); }
    // a fast motion blur goes on inside, from the composition's own times at the shutter's edges
    const outer = this.blur;
    const motion = outer && edges ? velocityOf(this.evaluator, f, 0, outer.samples, edges) : undefined;
    // the shutter in this composition's own time, for the compositions nested in it
    if (outer) this.blur = edges && edges[1] > edges[0] ? { span: edges[1] - edges[0], samples: outer.samples } : null;
    try { drawComposed(ctx, f, { ...this.env(f, compId), motion }); } finally { this.blur = outer; }
  }

  /** draw the layers of one instant on the scene canvas (no motion blur, no finish) */
  drawScene(frame: EvaluatedFrame, motion?: DrawEnv['motion'], plate?: string[] | null) {
    drawFrame(this.sctx, frame, { ...this.env(frame), motion, ...(plate ? { plate } : {}) });
  }

  /** the images the layers show between `from` and `to` (a nested composition: all of its own), by id */
  private imagesBetween(compId: string, from: number, to: number, out = new Set<string>(), seen = new Set<string>()): Set<string> {
    const comp = this.doc.compositions[compId];
    if (!comp || seen.has(compId)) return out;
    seen.add(compId);
    const scan = (v: unknown, depth = 0) => {
      if (typeof v === 'string') { if (this.doc.assets[v]?.type === 'image') out.add(v); }
      else if (depth < 4 && v && typeof v === 'object') for (const x of Object.values(v)) scan(x, depth + 1);
    };
    for (const layer of Object.values(comp.layers)) {
      if ((layer.in ?? 0) >= to || (layer.out ?? comp.duration) <= from) continue;
      scan(layer.props); for (const e of layer.effects ?? []) scan(e.props);
      if (layer.type === 'comp' && typeof layer.props?.comp === 'string') this.imagesBetween(layer.props.comp, 0, Infinity, out, seen);
    }
    return out;
  }

  /**
   * While playing, what the next moments need is brought in before it is
   * shown (Node.ahead): the next AHEAD_FRAMES frames of the layers showing
   * now (a video decodes them while the current one is on screen, instead of
   * when its turn comes and the frame before stands in), and the first frame
   * of the layers starting within LEAD seconds (a video's decoder starts
   * where the shot begins). In a project heavier than the room, the pictures
   * of the next `ahead` seconds come back too.
   */
  prefetch(t: number, ahead = 1.5): void {
    const comp = this.doc.compositions[this.compId];
    if (comp && !this.sandboxModules) for (const [id, layer] of Object.entries(comp.layers)) {
      if (layer.visible === false || !this.registry.hasNode(layer.type)) continue;
      const node = this.registry.node(layer.type);
      if (!node.ahead) continue;
      const at = layer.in ?? 0, out = layer.out ?? comp.duration;
      const times = at > t ? (at <= t + LEAD ? [at] : []) : Array.from({ length: AHEAD_FRAMES }, (_, k) => t + (k + 1) / comp.fps).filter((x) => x < out);
      for (const x of times) {
        try {
          const L = this.evaluator.layerAt(id, x, this.compId);
          // nothing it brings counts as missing from the frame drawn now
          node.ahead(L.props, { ...this.hostFactory({ t: x, frame: Math.round(x * comp.fps) })(id), asset: <T>(a: string) => this.assets.use<T>(a, () => {}), defer: () => {} });
        } catch { /* a layer that cannot be read yet: drawn as it comes */ }
      }
    }
    if (!this.assets.hasCold) return;
    for (const id of this.imagesBetween(this.compId, t, t + ahead)) if (this.assets.isCold(id)) void this.assets.request(id);
  }

  /**
   * The pictures frame t shows, all brought in: for a frame drawn away from
   * this renderer (the plugins' sandbox), which only has the pictures kept and
   * cannot ask for one as it draws. They count as this frame's, so bringing one
   * in never sets another of them aside. Nothing to do while every picture is kept.
   */
  async bringImages(t: number, compId = this.compId): Promise<void> {
    if (!this.assets.hasCold) return;
    const waits: Promise<unknown>[] = [];
    this.assets.beginFrame();
    for (const id of this.imagesBetween(compId, t, t + 1e-3)) {
      try { this.assets.use(id, (p) => waits.push(p)); } catch { /* a picture that failed to load: shown offline */ }
    }
    await Promise.all(waits);
  }

  /** the last frame drawn lacked something still loading (a video frame): draw it again once settled */
  get incomplete() { return this.pending.length > 0; }

  /**
   * Waits for what the last frame lacked; true when there was something (the
   * frame should be drawn again). With a limit, false once it is passed (a
   * decoder or a sandbox that never answers): `late` tells it. A stop ends
   * the wait at once.
   */
  async settle(limit = Infinity, signal?: AbortSignal): Promise<boolean> {
    const p = this.pending;
    this.pending = [];
    if (!p.length) return false;
    if (limit === Infinity && !signal) {
      const t0 = performance.now();
      await Promise.all(p);
      this.times.video += performance.now() - t0;
      return true;
    }
    let timer: ReturnType<typeof setTimeout> | undefined, onAbort: (() => void) | undefined;
    const t0 = performance.now();
    try {
      const outcome = await new Promise<'done' | 'late'>((resolve, reject) => {
        Promise.all(p).then(() => resolve('done'), reject);
        if (limit !== Infinity) timer = setTimeout(() => resolve('late'), limit);
        if (signal) {
          onAbort = () => reject(signal.reason ?? new DOMException('stopped', 'AbortError'));
          if (signal.aborted) onAbort();
          else signal.addEventListener('abort', onAbort, { once: true });
        }
      });
      if (outcome === 'late') { this.late = true; return false; }
      return true;
    } finally {
      clearTimeout(timer);
      if (onAbort) signal?.removeEventListener('abort', onAbort);
      this.times.video += performance.now() - t0;
    }
  }

  /** the last complete frame was drawn before all it waited for came (see SETTLE_LIMIT) */
  late = false;

  /**
   * A frame with nothing missing: drawn again until every video frame it shows
   * is the exact one (exports, stills). What never comes is waited for
   * SETTLE_LIMIT at most: the frame is then drawn with what it has.
   */
  async renderComplete(t: number, opts: CompleteOptions = {}): Promise<EvaluatedFrame> {
    return (await this.renderAndRead(t, opts, () => null)).frame;
  }

  /**
   * A complete frame and what `read` takes from it (an export's pixels), whole across a loss of the
   * graphics card (plan B24): a loss while it was drawn or read waits for the card to come back (at
   * most `restoreWait`, 10 s by default), then the frame is drawn and read again from the start; a
   * card that does not come back stops it with a GpuLostError.
   */
  async renderAndRead<T>(t: number, opts: CompleteOptions, read: (frame: EvaluatedFrame) => T): Promise<{ frame: EvaluatedFrame; value: T }> {
    for (let attempt = 0; ; attempt++) {
      const before = gpuLosses();
      let out: { frame: EvaluatedFrame; value: T } | null = null, failure: unknown = null;
      try { const frame = await this.settled(t, opts); out = { frame, value: read(frame) }; } catch (e) { failure = e; }
      if (gpuLosses() === before && !this.gpuLostNow()) { if (!out) throw failure; return out; }
      if (opts.signal?.aborted) throw failure ?? new Error('aborted');
      const wait = opts.restoreWait ?? RESTORE_WAIT_MS;
      if (attempt >= MAX_RESTORES || !(await this.gpuBack(wait, opts.signal))) throw new GpuLostError(wait);
    }
  }

  /** the frame drawn until every video frame it shows is the exact one */
  private async settled(t: number, opts: CompleteOptions): Promise<EvaluatedFrame> {
    this.late = false;
    let frame = this.render(t, opts);
    for (let i = 0; i < 30 && (await this.settle(opts.settleLimit ?? SETTLE_LIMIT, opts.signal)); i++) frame = this.render(t, opts);
    return frame;
  }

  /** a graphics context of this renderer's taken back now: the picture's, an effect's or a node's */
  private gpuLostNow(): boolean {
    const own = this.compositor ? this.compositor.contextLost : !!(this.out.getContext('webgl2') as WebGL2RenderingContext | null)?.isContextLost();
    return own || liveContexts().some((gl) => gl.isContextLost());
  }

  /** whether the graphics card came back within `ms` */
  private async gpuBack(ms: number, signal?: AbortSignal): Promise<boolean> {
    const until = performance.now() + ms;
    while (this.gpuLostNow()) {
      if (signal?.aborted || performance.now() >= until) return false;
      await new Promise((ok) => setTimeout(ok, 50));
    }
    return true;
  }

  /** a finished frame at time t */
  render(t: number, opts: RenderOptions = {}): EvaluatedFrame {
    const step = this.renderSteps(t, opts);
    let frame: EvaluatedFrame | null = null;
    while (!frame) frame = step();
    return frame;
  }

  /**
   * The same frame in steps, one sub-frame per call, so a preview can spread
   * a heavy frame over several animation frames: each call returns null until
   * the last one, which finishes the picture and returns the frame. Any other
   * render in between starts over.
   */
  renderSteps(t: number, opts: RenderOptions = {}): () => EvaluatedFrame | null {
    const e0 = performance.now();
    this.evalErrors.clear();
    const frame = this.evaluator.frame(t, this.compId);
    const n = opts.samples ?? frame.motionBlur.samples;
    const shutter = opts.shutter ?? frame.motionBlur.shutter;
    const motion = opts.motionBlur === 'velocity' && n > 1 && shutter > 0 ? velocityOf(this.evaluator, frame, shutter, n) : undefined;
    this.times.evaluate += performance.now() - e0;
    const times = motion ? [t] : subTimes(t, n, shutter, this.comp);
    // seconds the shutter stays open, for the compositions nested in this one
    const blur = motion ? { span: shutter / frame.comp.fps, samples: n } : null;
    const { plate } = frameLook(frame);
    let i = 0;
    return () => {
      if (i === 0) {
        if (!this.compositor || this.compositor.lost) this.resize();
        this.compositor.begin(); this.pending = []; this.errors.clear(); this.waiting.clear(); this.assets.beginFrame();
        // what failed to evaluate for this frame stays listed
        for (const [id, m] of this.evalErrors) this.errors.set(id, m);
      }
      if (i < times.length) {
        const ts = times[i++];
        const e1 = performance.now();
        const sub = ts === t ? frame : this.evaluator.frame(ts, this.compId);
        const d0 = performance.now();
        this.times.evaluate += d0 - e1;
        // footage holds the frame's own picture across the shutter (Host.shutter)
        this.shutterOffset = ts - t;
        this.blur = blur;
        try { this.drawScene(sub, motion, plate); } finally { this.shutterOffset = 0; this.blur = null; }
        this.compositor.add(this.scene, 1 / times.length);
        this.times.draw += performance.now() - d0;
        if (i < times.length) return null;
      }
      const d1 = performance.now();
      const done = this.finishFrame(frame, opts);
      this.times.draw += performance.now() - d1;
      return done;
    };
  }

  private finishFrame(frame: EvaluatedFrame, opts: RenderOptions): EvaluatedFrame {
    const { fx, seed, look } = frameLook(frame, opts.checker);
    // finishing effects of plugins written in GLSL
    const passes: FinishPass[] = finishPasses(this.registry, frame.effects);
    const onError = this.isolate ? (e: Error) => { this.errors.set('$comp.effects', e.message); } : (e: Error) => { throw e; };
    this.compositor.finish(fx, look, seed, { hud: opts.hud ?? this.stamp?.(frame.t) ?? null, toFbo: opts.toFbo, passes, t: frame.t, scale: (this.sx + this.sy) / 2, onError, frame: frame.frame, duration: frame.comp.duration, aspect: frame.comp.width / frame.comp.height });
    this.lastSeed = seed;
    return frame;
  }
}

/** a value and everything in it frozen (simulation states, RendererOptions.freezeStates) */
function deepFreeze<T>(x: T): T {
  if (x && typeof x === 'object' && !Object.isFrozen(x) && !ArrayBuffer.isView(x)) {
    Object.freeze(x);
    for (const v of Object.values(x)) deepFreeze(v);
  }
  return x;
}
