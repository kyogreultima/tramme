// The page's half of the sandboxed drawing (stage 2 of plugin-isolation.md).
// A sandboxable node (one that needs no synchronous geometry on the page) is
// registered with a wrapper instead of its own draw: the wrapper asks the
// sandbox for the layer's picture at this frame and draws what comes back.
// The first pass of a frame has nothing yet, so it defers — renderComplete
// waits and draws again with the fresh picture, which keeps stills and
// exports exact — and a fast preview pass draws the layer's last picture
// rather than nothing. One sample per frame: a plugin layer's motion blur
// takes its picture at the first sub-time.

import { addModuleMessages } from '../i18n/index.ts';
import type { EffectType, Handle, Host, ModifierType, NodeType, PluginModule, Rect, Registry, TrammeDoc } from '@tramme/core';
import { Evaluator } from '@tramme/core';
import { sandboxedDoc } from '../installed.ts';
import type { Renderer } from '@tramme/render';
import { fetchAssetFiles } from '@tramme/interop';
import { approvedProjectResource, type PluginHost } from './host.ts';
import { videoKey, type DrawResult, type VectorAnswer, type VectorFormat, type VectorOptions, type FrameAnswer, type FramePayload, type PluginDecl, type SandboxDoc, type SchemaModifier, type SchemaNode, type VideoNeed } from './protocol.ts';

/** what the wrapper needs from the editor: the document and its loaded assets */
export interface SandboxContext {
  doc: TrammeDoc;
  docUrl: string;
  /** the loaded value of an asset (a picture, a json), or null */
  loaded(id: string): unknown | null;
}

let env: { host: () => PluginHost; context: () => SandboxContext | null } | null = null;

/** bound once by the preview: every sandboxed draw goes through the project's sandbox */
export function bindSandbox(e: { host: () => PluginHost; context: () => SandboxContext | null }) { env = e; }

/** identity of a set of evaluated props, for the caches the page reads synchronously */
const hash = (props: unknown) => {
  try { return JSON.stringify(props); } catch { return `${Date.now()}`; }
};

/**
 * The node as the page's registry holds it: schemas, notes, simulations
 * (still stepped on the page, their state shipped per frame), and every
 * geometry the page reads — outline, handles, vector export — served from
 * what the sandbox shipped with the frame's picture. The draw itself asks
 * the sandbox instead of the plugin's code.
 */
export function sandboxNode(node: NodeType): NodeType {
  const out: NodeType = {
    ...node,
    load: undefined,
    bounds: undefined,
    render: { canvas2d: (ctx, props, host) => drawSandboxed(ctx, host, node, props) },
  };
  if (node.path) out.path = (_props, host) => pathOf(host);
  if (node.handles) out.handles = (props) => handlesFor(node.type, props);
  if (node.export) {
    out.export = {
      svg: (props) => exportFor(node.type, props).svg!,
      lottie: (props) => exportFor(node.type, props).lottie as unknown[],
    };
  }
  return out;
}

interface Picture { frame: number; bitmap?: CanvasImageSource; area?: Rect; pathData?: string; handlesData?: unknown[]; err?: string; failure?: DrawResult['failure'] }
/** the last picture of a layer (drawn again while the fresh one is in flight) */
const ready = new Map<string, Picture>();
/** the draws in flight, by layer and frame */
const pending = new Map<string, Promise<Picture>>();
/** the viewport handles, keyed by node type and props */
const handlesCache = new Map<string, unknown[]>();
/** the vector exports, keyed by node type and props */
const exportCache = new Map<string, { svg?: string; lottie?: unknown }>();
/** the declarations the sandbox sent, by plugin id (the page's registry may be built from them) */
const declareCache = new Map<string, PluginDecl>();

/** the declarations of a project's plugin, once the sandbox has them */
export function sandboxDeclaration(id: string): PluginDecl | null { return declareCache.get(id) ?? null; }
/** remembered as the sandbox reports a plugin's declarations (the page's registry may be built from them) */
export function noteSandboxDeclaration(d: PluginDecl) {
  declareCache.set(d.id, d);
  addPluginMessages(d);
}

/** a plugin's words in the person's language (its checks' and tools' messages), never in place of words already translated */
export function addPluginMessages(d: Pick<PluginDecl, 'messages'>) {
  if (d.messages) addModuleMessages({ messages: d.messages }, { keep: true });
}
/**
 * The plugins loaded in the sandbox, each on its own, their declarations
 * remembered (before a registry is built from them). One that cannot load (a
 * module over its size, a load past its deadline) leaves the others theirs:
 * its refusal is returned, and its layers fail where they draw. Strict (the
 * command line's exports), any refusal stops it, named.
 */
export async function ensureDeclared(host: { ensure(p: { id: string; url: string }[]): Promise<Map<string, PluginDecl>> }, plugins: { id: string; url: string }[], { strict = false }: { strict?: boolean } = {}): Promise<string[]> {
  const settled = await Promise.allSettled(plugins.map((p) => host.ensure([p])));
  const refused: string[] = [];
  settled.forEach((s, i) => {
    if (s.status === 'fulfilled') for (const d of s.value.values()) noteSandboxDeclaration(d);
    else refused.push(`${plugins[i].id}: ${(s.reason as Error)?.message ?? String(s.reason)}`);
  });
  if (strict && refused.length) throw new Error(refused.join('; '));
  return refused;
}

/** the page's module of a project plugin, from its declarations; one the sandbox could not load brings nothing */
export function declaredModule(id: string): PluginModule {
  const decl = sandboxDeclaration(id);
  return decl ? declarationsModule(decl, id) : ({ meta: { name: id, version: '0.0.0', api: 1 } } as PluginModule);
}

const handlesFor = (type: string, props: unknown): Handle[] => (handlesCache.get(`${type}/${hash(props)}`) ?? []) as Handle[];
const exportFor = (type: string, props: unknown) => {
  const v = exportCache.get(`${type}/${hash(props)}`);
  if (!v?.svg && v?.lottie === undefined) throw new Error(`${type}: its vector export is computed in the sandbox and was not primed here`);
  return v;
};
/** the node's outline as it crossed, or null before the first frame */
const pathOf = (host: Host): Path2D | null => {
  const e = ready.get(host.layerId);
  return e?.pathData ? new Path2D(e.pathData) : null;
};

/**
 * The page's registry module built from a plugin's declarations: every schema
 * the interface reads, the same sandbox-backed draw and geometry the wrapped
 * module carries, and the data exports (tours, translations). No function of
 * the plugin's is on the page: this is what the renderer registers when the
 * sandbox owns the plugin's modules.
 */
export function declarationsModule(decl: PluginDecl, id: string): PluginModule {
  const nodeOf = (n: SchemaNode): NodeType => {
    const stub = { type: n.type } as NodeType;
    return {
      type: n.type, title: n.title, category: n.category, description: n.description, ai: n.ai, props: n.props,
      ...(n.container ? { container: true } : {}),
      ...(n.added ? { added: n.added } : {}),
      ...(n.sized ? { sized: n.sized } : {}),
      render: { canvas2d: (ctx, props, host) => drawSandboxed(ctx, host, stub, props) },
      ...(n.hasPath ? { path: (_props: unknown, host: Host) => pathOf(host) } : {}),
      ...(n.hasHandles ? { handles: (props: unknown) => handlesFor(n.type, props) } : {}),
      ...(n.hasExport ? { export: { svg: (props: unknown) => exportFor(n.type, props).svg!, lottie: (props: unknown) => exportFor(n.type, props).lottie as unknown[] } } : {}),
    };
  };
  const modifierOf = (m: SchemaModifier): ModifierType => ({ ...m, apply: () => { throw new Error("a modifier's code does not cross the sandbox"); } }) as unknown as ModifierType;
  return {
    ...(decl.meta ? { meta: decl.meta } : {}),
    nodes: decl.nodes.map(nodeOf),
    effects: decl.effects.map((e) => ({ ...e })) as unknown as EffectType[],
    modifiers: decl.modifiers.map(modifierOf),
    ...(decl.tours.length ? { tours: decl.tours } : {}),
    ...(decl.messages ? { messages: decl.messages } : {}),
  } as PluginModule;
}

const FALLING: Rect = { x: -60, y: -60, w: 120, h: 120 };

function drawSandboxed(ctx: CanvasRenderingContext2D, host: Host, node: NodeType, props: unknown) {
  const entry = ready.get(host.layerId);
  if (entry && entry.frame === host.frame) {
    // a state of the layer (nothing chosen, a file on its way) is thrown as one: the preview draws it, not an error (plan C6)
    if (entry.err || !entry.bitmap || !entry.area) throw Object.assign(new Error(entry.err ?? `${node.type} drew nothing`), entry.failure ? { failure: entry.failure.kind, what: entry.failure.what, prop: entry.failure.prop, file: entry.failure.file } : {});
    ctx.drawImage(entry.bitmap, entry.area.x, entry.area.y, entry.area.w, entry.area.h);
    return;
  }
  const key = `${host.layerId}/${host.frame}`;
  let p = pending.get(key);
  if (!p) {
    p = request(host, node.type, props, entry?.frame);
    pending.set(key, p);
    void p.then((r) => {
      const old = ready.get(host.layerId);
      if (old?.bitmap && old.bitmap !== r.bitmap) (old.bitmap as { close?(): void }).close?.();
      ready.set(host.layerId, { ...r, frame: host.frame });
      if (r.handlesData) handlesCache.set(`${node.type}/${hash(props)}`, r.handlesData);
    }).catch(() => {}).finally(() => pending.delete(key));
    host.defer?.(p);
  }
  // the last picture stands in until the fresh one has crossed
  if (entry?.bitmap && entry.area) ctx.drawImage(entry.bitmap, entry.area.x, entry.area.y, entry.area.w, entry.area.h);
}

async function request(host: Host, type: string, props: unknown, previousFrame?: number): Promise<Picture> {
  const e = env;
  if (!e) return { err: 'the plugin sandbox is not bound', frame: previousFrame ?? host.frame };
  const doc = e.context();
  if (!doc) return { err: 'no document to draw from', frame: previousFrame ?? host.frame };
  const h = e.host();
  ensureSandboxDoc(h, doc);
  // the other layers at this instant, for host.layer
  const comp = Object.values(doc.doc.compositions).find((c) => c.layers[host.layerId]);
  const layers = (comp?.order ?? []).map((id) => { const l = host.layer?.(id); return l ? { id, ...l } : null; }).filter((l) => !!l);
  const results = await h.draw({
    frame: host.frame,
    comp: { width: host.width, height: host.height, duration: host.duration, fps: host.fps },
    layers,
    items: [{ id: host.layerId, type, props, state: host.state?.(), t: host.t, frame: host.frame }],
  });
  const r = results.find((x) => x.id === host.layerId);
  if (!r) return { err: 'the sandbox sent no picture', frame: host.frame };
  return {
    bitmap: r.bitmap as CanvasImageSource | undefined,
    area: r.area,
    pathData: r.path,
    handlesData: r.handles,
    err: r.ok ? undefined : r.err,
    ...(r.failure ? { failure: r.failure } : {}),
    frame: host.frame,
  };
}

/** the document's side, sent when the document (or an asset) changed */
let documents = new WeakMap<PluginHost, SandboxDoc>();
/** make sure the sandbox holds the document and its assets (idempotent) */
export function ensureSandboxDoc(host: PluginHost, doc: SandboxContext) {
  const images: Record<string, unknown> = {}, json: Record<string, unknown> = {}, models: Record<string, ArrayBuffer> = {};
  const fonts: SandboxDoc['fonts'] = [];
  for (const [id, a] of Object.entries(doc.doc.assets)) {
    if (a.type === 'image' || a.type === 'json' || a.type === 'model') {
      const v = doc.loaded(id);
      if (v != null) (a.type === 'image' ? images : a.type === 'model' ? models : json)[id] = v;
    } else if (a.type === 'font') {
      fonts.push({ url: new URL(a.src, doc.docUrl).href, family: a.family ?? id, weight: a.weight });
    }
  }
  // setDoc replaces the worker's asset maps: every update is a complete
  // snapshot. Loaded values can change without the document changing (a
  // reload or a decode finishing), and each worker needs its own snapshot.
  const previous = documents.get(host);
  const same = (a: Record<string, unknown>, b: Record<string, unknown>) => Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((id) => a[id] === b[id]);
  if (previous?.doc === doc.doc && previous.docUrl === doc.docUrl && same(previous.images, images) && same(previous.json, json) && same(previous.models ?? {}, models)) return;
  const snapshot = { doc: doc.doc, docUrl: doc.docUrl, images, json, models, fonts };
  host.setDoc(snapshot);
  documents.set(host, snapshot);
}

/** a project change invalidates what crossed (the previews rebind) */
export function resetSandbox() {
  documents = new WeakMap();
  for (const [, p] of pending) p.catch(() => {});
  pending.clear();
  for (const [, pic] of ready) (pic.bitmap as { close?(): void } | undefined)?.close?.();
  ready.clear();
  handlesCache.clear();
  exportCache.clear();
  declareCache.clear();
}

/** Every project module needed by isolated rendering, including Free code assets. */
export function moduleItemsOf(doc: TrammeDoc, docUrl: string): { id: string; url: string }[] {
  return Object.entries(doc.assets).filter(([, asset]) => asset.type === 'module')
    .map(([id, asset]) => ({ id, url: new URL(asset.src, docUrl).href }));
}

/** a video as the page's renderer holds it (render/video.ts VideoFrames) */
interface SandboxVideo {
  width?: number;
  height?: number;
  request?(x: number, kind?: 'shown' | 'ahead'): Promise<void>;
  frameAt(x: number): { image: CanvasImageSource | null; exact?: boolean } | null;
  quickPicture?(image: CanvasImageSource, width: number, height: number): CanvasImageSource | null;
}
const videoOf = (r: Renderer, id: string): SandboxVideo | null => { try { return r.assets.get<SandboxVideo | null>(id); } catch { return null; } };

/**
 * The bytes of video pictures one sandbox frame carries at most, under the
 * sandbox's own limit (host.ts GRAPHICS_LIMIT, 256 MB) with room to spare:
 * past it, every picture of the frame crosses smaller rather than the frame
 * failing (many 4K layers at once, a fast clip whose blur samples each fall
 * in another picture, 8K footage).
 */
export const VIDEO_FRAME_BUDGET = 192 * 1024 * 1024;
/** room over the size a frame landed on last time, for a layer pushed in from one frame to the next */
const LANDING_MARGIN = 1.1;

/** one picture of a file a frame sends: the times that show it, and the size it crosses at */
interface Planned { va: SandboxVideo; image: CanvasImageSource; pinned?: VideoFrame; keys: string[]; w: number; h: number }

/**
 * The video frames one sandbox frame sends, decoded here (the sandbox does not
 * decode) and turned into ImageBitmaps (a canvas does not cross postMessage;
 * the host closes them once answered). Times that fall in one picture of the
 * file (the motion-blur samples of a frame) share its one bitmap. Each picture
 * crosses no bigger than the largest size its layers land on (VideoAsset.drawnAt,
 * told by the sandbox), the file's own size when none says, and all of them
 * smaller together when they would pass VIDEO_FRAME_BUDGET. A frame that cannot
 * be decoded crosses blank: its layer draws nothing rather than ask for it again.
 */
async function videoFrames(r: Renderer, wanted: Map<string, VideoNeed>, margin: number): Promise<{ videos: Record<string, ImageBitmap>; videoSizes: Record<string, [number, number]> }> {
  const videos: Record<string, ImageBitmap> = {}, videoSizes: Record<string, [number, number]> = {};
  const planned = new Map<CanvasImageSource, Planned>(), blank: string[] = [];
  // every open video's own size, even one this frame has not asked for yet: its layer tells the size it lands on from the first time
  for (const [id, a] of Object.entries(r.doc?.assets ?? {})) {
    if (a.type !== 'video' || !r.assets.has?.(id)) continue;
    const va = videoOf(r, id);
    if (va?.width && va.height) videoSizes[id] = [va.width, va.height];
  }
  // the videos decode side by side, as the page's own frames do
  await Promise.all([...wanted].map(async ([key, n]) => {
    const va = videoOf(r, n.id);
    try {
      if (!va) throw new Error('no video');
      await va.request?.(n.t);
      const image = va.frameAt(n.t)?.image;
      if (!image) throw new Error('no frame');
      // a video that does not say its size crosses as it is
      const W = va.width || 0, H = va.height || 0;
      if (W && H) videoSizes[n.id] = [W, H];
      // Each axis can shrink independently when a layer stretches the picture.
      const w = Math.max(1, Math.min(W, n.w ? Math.ceil(n.w * margin) : W));
      const h = Math.max(1, Math.min(H, n.h ? Math.ceil(n.h * margin) : H));
      const p = planned.get(image);
      if (p) { p.keys.push(key); p.w = Math.max(p.w, w); p.h = Math.max(p.h, h); }
      else {
        // The decoder can evict this picture while the other samples are decoding.
        const pinned = typeof VideoFrame !== 'undefined' && image instanceof VideoFrame ? image.clone() : undefined;
        planned.set(image, { va, image: pinned ?? image, pinned, keys: [key], w, h });
      }
    } catch { blank.push(key); }
  }));
  const bytes = [...planned.values()].reduce((sum, p) => sum + (p.va.width && p.va.height ? p.w * p.h * 4 : 0), 0);
  const fit = bytes > VIDEO_FRAME_BUDGET ? Math.sqrt(VIDEO_FRAME_BUDGET / bytes) * 0.99 : 1;
  for (const p of planned.values()) {
    const W = p.va.width || 0, H = p.va.height || 0;
    const w = Math.max(1, Math.floor(p.w * fit)), h = Math.max(1, Math.floor(p.h * fit));
    let bitmap: ImageBitmap;
    try {
      if (!W || !H || (w >= W && h >= H)) bitmap = await createImageBitmap(p.image);
      else {
        // made small on the graphics card (a canvas drawn over by the next one: createImageBitmap copies it at once)
        const small = p.va.quickPicture?.(p.image, w, h);
        const resize = () => createImageBitmap(p.image, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
        bitmap = await (small ? createImageBitmap(small).catch(resize) : resize());
      }
    } catch { blank.push(...p.keys); continue; }
    finally { p.pinned?.close(); }
    for (const key of p.keys) videos[key] = bitmap;
  }
  if (blank.length) {
    const transparent = new OffscreenCanvas(1, 1);
    transparent.getContext('2d');
    const none = await createImageBitmap(transparent);
    for (const key of blank) videos[key] = none;
  }
  return { videos, videoSizes };
}

/** the frames decoded ahead of a played sandbox frame, so the next ones find theirs ready */
const AHEAD_FRAMES = 2;

/** the rounds of video frames one sandbox frame may ask for before it is taken as stuck */
const VIDEO_ROUNDS = 4;
/** the video frames each host's last two frames asked for (comp time, needs): the next frame's are decoded ahead */
type VideoHistory = { t: number; need: VideoNeed[] }[];
const lastNeeds = new WeakMap<Renderer, { host: PluginHost; compId: string; scale: number; exporting: boolean; frames: VideoHistory }>();

/** the frames the next frame will likely ask for: each one of the last frame moved on at the pace it moved since the frame before */
function predictNeeds(history: VideoHistory, t: number): VideoNeed[] {
  const [prev, last] = history;
  if (!last) return [];
  const paired = prev && prev.need.length === last.need.length && prev.need.every((n, i) => n.id === last.need[i].id) && last.t !== prev.t;
  return last.need.map((n, i) => {
    const rate = paired ? (n.t - prev.need[i].t) / (last.t - prev.t) : 1;
    return { id: n.id, t: n.t + rate * (t - last.t), w: n.w, h: n.h };
  });
}

/**
 * One frame drawn by the sandbox, its videos decoded here: only the frames the
 * sandbox draws (each video layer at its own time in the file, at each
 * motion-blur sample), not every video of the project at the composition's
 * time. The frames the last two frames asked for, moved on, go with the first
 * request; the sandbox names any it still lacks, decoded and sent again.
 * Played (`playing`), the next frames' videos start decoding as soon as this
 * one is answered.
 */
export async function renderSandboxFrame(host: PluginHost, r: Renderer, payload: Omit<FramePayload, 'videos'>, opts?: { export?: boolean; playing?: boolean }): Promise<FrameAnswer> {
  const exporting = opts?.export === true;
  const { compId, scale } = payload;
  const previous = lastNeeds.get(r);
  const history = previous?.host === host && previous.compId === compId && previous.scale === scale && previous.exporting === exporting ? previous.frames : [];
  // the frames sent, by key: each round decodes them again (the decoder keeps its frames) since the host closes what it sent
  let wanted = new Map<string, VideoNeed>(predictNeeds(history, payload.t).map((n) => [videoKey(n.id, n.t), n]));
  for (let round = 0; round < VIDEO_ROUNDS; round++) {
    const { videos, videoSizes } = await videoFrames(r, wanted, exporting ? 1 : LANDING_MARGIN);
    const answer = await host.renderFrame({ ...payload, videos, videoSizes }, opts);
    if (!answer.need?.length) {
      if (answer.err) return answer;
      const drawn = answer.drew ?? [];
      // Predicted source times can be right while animated transforms changed the landing size.
      if (exporting && answer.bitmap && round + 1 < VIDEO_ROUNDS && drawn.some((n) => {
        const sent = wanted.get(videoKey(n.id, n.t));
        return sent?.w !== n.w || sent?.h !== n.h;
      })) {
        (answer.bitmap as ImageBitmap).close();
        wanted = new Map(drawn.map((n) => [videoKey(n.id, n.t), n]));
        continue;
      }
      const frames = [...history.slice(-1), { t: payload.t, need: drawn }];
      lastNeeds.set(r, { host, compId, scale, exporting, frames });
      const fps = r.comp?.fps;
      if (opts?.playing && fps) {
        for (let k = 1; k <= AHEAD_FRAMES; k++) for (const n of predictNeeds(frames, payload.t + k / fps)) {
          const va = videoOf(r, n.id);
          if (va && !va.frameAt(n.t)?.exact) void va.request?.(n.t, 'ahead');
        }
      }
      return answer;
    }
    const fresh = answer.need.filter((n) => !wanted.has(videoKey(n.id, n.t)));
    if (!fresh.length) break;
    for (const n of fresh) wanted.set(videoKey(n.id, n.t), n);
  }
  return { err: 'the video frames of this frame did not come' };
}

/** the sandbox's finished picture, shown through the renderer's own compositor (its canvas is WebGL) */
export function blitSandboxFrame(r: Renderer, bitmap: unknown, t: number, checker: boolean, toFbo = false) {
  try { blitPicture(r, bitmap as OffscreenCanvas, t, checker, toFbo); }
  finally { (bitmap as { close?(): void }).close?.(); }
}

/** a finished picture at the render's size shown as the frame through the renderer's compositor (no effect added; the picture is kept) */
export function blitPicture(r: Renderer, picture: TexImageSource, t: number, checker: boolean, toFbo = false) {
  r.compositor.begin();
  r.compositor.add(picture, 1);
  r.compositor.finish({ bloom: 0, bloomThreshold: 0.85, vignette: 0, grain: 0, exposure: 1 }, { bg: null, checker }, 1, { hud: r.stamp?.(t) ?? null, t, toFbo, scale: r.scale, onError: (e: Error) => { throw e; } });
}

/**
 * The vector exports of a document's sandboxed nodes, computed in the
 * sandbox and cached by props: called before a vector export (svg, Lottie)
 * so the page's synchronous read finds them.
 */
export async function primeSandboxExports(doc: TrammeDoc, registry: Registry, t: number) {
  const e = env;
  if (!e) return;
  const h = e.host();
  const evaluator = new Evaluator(doc, registry, { allowExpressions: !sandboxedDoc(doc) });
  const jobs: Promise<void>[] = [];
  for (const [cid, comp] of Object.entries(doc.compositions)) {
    for (const [id, layer] of Object.entries(comp.layers)) {
      if (!registry.hasNode(layer.type)) continue;
      const node = registry.node(layer.type);
      if (!node.export) continue;
      const placed = evaluator.layerAt(id, t, cid);
      if (!placed) continue;
      const key = `${layer.type}/${hash(placed.props)}`;
      if (exportCache.has(key)) continue;
      jobs.push(
        h.exportOf(layer.type, placed.props)
          .then((r) => { if (!r.err) exportCache.set(key, { svg: r.svg, lottie: r.lottie }); })
          .catch(() => {}),
      );
    }
  }
  await Promise.all(jobs);
}

/** the bytes an isolated conversion may embed per file, as the isolated renderer reads images */
const VECTOR_FILE_LIMIT = 32 * 1024 * 1024;

/**
 * An isolated document's SVG still or Lottie file, converted in its sandbox
 * (its expressions, modifiers and plugin nodes run there): the page reads only
 * the images, fonts and data of the project's own folder, and receives the text.
 */
export async function sandboxVector(host: PluginHost, doc: TrammeDoc, docUrl: string, format: VectorFormat, t: number, compId: string, opts?: VectorOptions): Promise<VectorAnswer> {
  await ensureDeclared(host, moduleItemsOf(doc, docUrl));
  const root = new URL('./', new URL(docUrl, location.href));
  const files = await fetchAssetFiles(doc, docUrl, { approve: (url) => approvedProjectResource(url, root.pathname, location.origin, location.protocol), limit: VECTOR_FILE_LIMIT });
  return host.vector(format, doc, t, compId, Object.fromEntries(files), opts);
}
