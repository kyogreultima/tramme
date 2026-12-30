// The sandbox's real raster: what draws a sandboxed layer in the worker. A
// plugin node's own canvas2d runs on an OffscreenCanvas sized to its bounds
// (in local units, translated so the bounds' corner is the origin); its gl
// runs on the node type's WebGL2 service of its own (the same nodeContext the
// engine uses, which prefers an OffscreenCanvas already). The picture comes
// back as an ImageBitmap, transferred. What a draw may reach is what a draw
// needs: evaluated props, the frame's numbers, the simulation state computed
// on the page, the other layers' evaluated data, and the document's pictures,
// json and fonts — not video frames, not other layers' pixels.
//
// renderFrame is the evaluator's move (docs/evaluator-sandbox.md): the whole
// composition — built-in nodes, plugin nodes, their modifiers, effects and
// simulations — is evaluated and drawn here, and one finished picture comes
// back. The page ships the document (setDoc) and each video asset's current
// frame (their decoding still happens there, for now).

import { projectPalette, Evaluator, faceWeight, failureOf, keepFontSource, fitText, graphemes, textUnits, animatorStates, LayerError, layerClock, motionReport as coreMotionReport, pictureMotion as corePictureMotion, runChecks, sampleAt, soundCues, type Composition, type Host, type Instance, type NodeType, type PluginModule, type TrammeDoc, mirrorCanvas, layoutDirection } from '@tramme/core';
import { quadAt } from '../quad.ts';
import { builtinRegistry, setWebSceneState } from '@tramme/nodes';
import { CanvasPool, codeDrawing, Compositor, drawComposed, drawFrame, drawLayers, finishPasses, frameLook, subTimes, velocityOf } from '@tramme/render/src/index.ts';
import { nodeContext, resizeNode } from '@tramme/render/src/gpu.ts';
import { toAnimatedSvg, toLottie, toSvg } from '@tramme/interop';
import { RecordingPath2D } from './recording-path.ts';
import { videoKey, type DrawPayload, type DrawResult, type FramePayload, type LayerSample, type SandboxDoc, type VideoNeed } from './protocol.ts';
import type { SandboxDrawSide } from './worker-side.ts';

// A web scene not captured yet (its pictures are made by `tramme render`) draws nothing here instead of
// failing the whole frame: the page shows the live scene over it, or its own placeholder (preview.ts).
setWebSceneState(() => 'live');

const MAX_PIXELS = 2048;
const FALLING_AREA = { x: -60, y: -60, w: 120, h: 120 };

/** a canvas pool for a worker: OffscreenCanvases instead of document canvases */
class WorkerPool extends CanvasPool {
  constructor() { super(false, 2); }
  protected override make(): HTMLCanvasElement {
    return new OffscreenCanvas(300, 150) as unknown as HTMLCanvasElement;
  }
}

interface DocSide {
  doc: Record<string, unknown> | null;
  docUrl: string;
  images: Map<string, unknown>;
  json: Map<string, unknown>;
  models: Map<string, ArrayBuffer>;
  fonts: Set<string>;
}

export function makeSandboxDraw(modules: Map<string, PluginModule>): SandboxDrawSide {
  const side: DocSide = { doc: null, docUrl: '', images: new Map(), json: new Map(), models: new Map(), fonts: new Set() };
  const self_ = self as unknown as { fonts: { add(f: unknown): void } };
  const pool = new WorkerPool();
  let output: OffscreenCanvas | null = null;
  let compositor: Compositor | null = null;
  const fontLoads = new Map<string, Promise<void>>();
  let fontsReady: Promise<void> = Promise.resolve();
  const preparedCode = new Set<string>();

  const nodeOf = (type: string): NodeType | null => {
    for (const mod of modules.values()) {
      const n = mod.nodes?.find((x) => x.type === type);
      if (n) return n;
    }
    return null;
  };

  const assetInfo = (id: string): Record<string, unknown> => {
    const assets = side.doc?.assets as Record<string, Record<string, unknown>> | undefined;
    const a = assets?.[id];
    if (!a) throw new Error(`unknown asset: ${id}`);
    return a;
  };

  const hostOf = (item: DrawPayload['items'][number], payload: DrawPayload): Host => ({
    layerId: item.id,
    t: item.t,
    frame: item.frame,
    fps: payload.comp.fps,
    width: payload.comp.width,
    height: payload.comp.height,
    duration: payload.comp.duration,
    asset: ((id: string) => {
      if (side.images.has(id)) return side.images.get(id);
      if (side.json.has(id)) return side.json.get(id);
      if (side.models.has(id)) return side.models.get(id);
      const a = assetInfo(id);
      if (a.type === 'font') return a.family ?? id;
      if (a.type === 'video') throw new Error('host.asset: video frames do not cross the sandbox (a video is read by its own layer)');
      if (a.type === 'module') {
        const mod = modules.get(id);
        if (!mod) throw new Error(`host.asset: module "${id}" was not loaded in the sandbox`);
        return mod;
      }
      throw new Error(`host.asset: the asset "${id}" (${String(a.type)}) is not in the sandbox`);
    }) as Host['asset'],
    assetInfo: (id) => assetInfo(id) as never,
    fitText, graphemes, textUnits, animatorStates, mirror: mirrorCanvas, layoutDirection,
    assetUrl: (id) => new URL(String(assetInfo(id).src), side.docUrl).href,
    state: (() => item.state) as Host['state'],
    layer: ((id: string) => payload.layers.find((l) => l.id === id) ?? null) as Host['layer'],
    defer: () => {},
    drawComposition: () => { throw new Error('host.drawComposition does not cross the sandbox'); },
    drawLayer: () => { throw new Error('host.drawLayer does not cross the sandbox'); },
  });


  // ── the evaluator's move: a whole frame, evaluated and drawn here ──

  const theDoc = () => side.doc as unknown as TrammeDoc | null;

  const sandboxAsset = (id: string, videos: Map<string, unknown>, need: Map<string, VideoNeed>, drew: Map<string, VideoNeed>, sizes: Record<string, [number, number]>) => {
    if (side.images.has(id)) return side.images.get(id);
    if (side.json.has(id)) return side.json.get(id);
    if (side.models.has(id)) return side.models.get(id);
    const a = assetInfo(id);
    if (a.type === 'font') return a.family ?? id;
    if (a.type === 'video') {
      // the page decodes the frames a render draws (the layer's own time in the file, at each motion-blur
      // sample) and ships them with the request; one it lacks is asked for, and the frame drawn again
      const at = (t: number) => videos.get(videoKey(id, t)) as ImageBitmap | undefined;
      // the file's own size: a frame sent smaller (the preview moving) is drawn over the same rectangle
      const own = sizes[id], size = own ? null : [...videos.entries()].find(([k]) => k.startsWith(`${id}@`))?.[1] as ImageBitmap | undefined;
      return {
        width: own?.[0] ?? size?.width ?? Number(a.width ?? 0), height: own?.[1] ?? size?.height ?? Number(a.height ?? 0), duration: Number(a.duration ?? 0),
        frameAt: (t: number) => {
          const frame = at(t), key = videoKey(id, t);
          if (!need.has(key) && !drew.has(key)) (frame ? drew : need).set(key, { id, t });
          return { image: frame ?? null, exact: !!frame };
        },
        // the size it lands on, the largest when several draws show it: the page sends it no bigger
        drawnAt: (t: number, w: number, h: number) => {
          const n = need.get(videoKey(id, t)) ?? drew.get(videoKey(id, t));
          if (!n || !(w > 0) || !(h > 0)) return;
          n.w = Math.max(n.w ?? 0, Math.ceil(w));
          n.h = Math.max(n.h ?? 0, Math.ceil(h));
        },
        request: () => Promise.resolve(),
      };
    }
    if (a.type === 'module') {
      const mod = modules.get(id);
      if (!mod) throw new Error(`host.asset: module "${id}" was not loaded in the sandbox`);
      return mod;
    }
    throw new Error(`host.asset: the asset "${id}" (${String(a.type)}) is not in the sandbox`);
  };

  // One evaluator and one set of simulations for a document snapshot and its
  // plugins, kept from frame to frame: rebuilt for each frame, an export paid
  // the registry and the evaluator's caches again at every frame, and stepped
  // every simulation from its layer's start again (a cost growing with the film).
  let kept: { doc: TrammeDoc; plugins: number; reg: ReturnType<typeof builtinRegistry>; evaluator: Evaluator; sims: Map<string, { frame: number; state: unknown }> } | null = null;
  const frameTools = (doc: TrammeDoc) => {
    if (kept?.doc === doc && kept.plugins === modules.size) return kept;
    const reg = builtinRegistry().clone();
    for (const [id, mod] of modules) reg.use(mod, id);
    kept = { doc, plugins: modules.size, reg, evaluator: new Evaluator(doc, reg, { data: (id) => side.json.get(id) }), sims: new Map() };
    return kept;
  };

  /**
   * A document's hosts and drawing environment for one composition, as a frame
   * draws with them (renderFrame) and as a vector export records its layers
   * drawn by code (vector): videos are the frames the page sent.
   */
  const scopeOf = (doc: TrammeDoc, comp: Composition, videos: Map<string, unknown>, sizes: Record<string, [number, number]>) => {
    const need = new Map<string, VideoNeed>(), drew = new Map<string, VideoNeed>();
    const st = { blur: null as { span: number; samples: number } | null, scaleX: 1, scaleY: 1 };
    const { reg, evaluator, sims } = frameTools(doc);
    const layerOf = (id: string, t: number, cid: string) => {
      try { return doc.compositions[cid]?.layers[id] ? evaluator.layerAt(id, t, cid) : null; } catch { return null; }
    };
    // st.blur, during a fast motion blur: how long the shutter stays open in the composition being drawn (s), the sub-frames of a changing layer
    const hostAt = (f: { t: number; frame: number }, cid: string) => (layerId: string): Host => ({
      layerId,
      ...(st.blur ? { shutterSpan: st.blur.span } : {}),
      layerIn: doc.compositions[cid]?.layers[layerId]?.in ?? 0, layerOut: doc.compositions[cid]?.layers[layerId]?.out ?? doc.compositions[cid]?.duration, lang: typeof doc.meta?.lang === 'string' ? doc.meta.lang : undefined, palette: projectPalette(doc.tokens),
      t: f.t,
      frame: f.frame,
      fps: comp.fps,
      width: comp.width,
      height: comp.height,
      duration: comp.duration,
      asset: ((id: string) => sandboxAsset(id, videos, need, drew, sizes)) as Host['asset'],
      assetInfo: (id) => assetInfo(id) as never,
      fitText, graphemes, textUnits, animatorStates, mirror: mirrorCanvas, layoutDirection,
      assetUrl: (id) => new URL(String(assetInfo(id).src), side.docUrl).href,
      compositionSize: (cid2: string) => { const c = doc.compositions[cid2]; return c ? { width: c.width, height: c.height, duration: c.duration } : null; },
      drawComposition: (ctx: CanvasRenderingContext2D, cid2: string, t2: number, inst?: Instance, edges?: [number, number]) => {
        const fr = evaluator.frame(t2, cid2, inst);
        if (fr.background) { ctx.fillStyle = fr.background; ctx.fillRect(0, 0, fr.comp.width, fr.comp.height); }
        // the fast motion blur goes on inside, from the composition's own times at the shutter's edges
        const outer = st.blur, motion = outer && edges ? velocityOf(evaluator, fr, 0, outer.samples, edges) : undefined;
        if (outer) st.blur = edges && edges[1] > edges[0] ? { span: edges[1] - edges[0], samples: outer.samples } : null;
        try { drawComposed(ctx, fr, { ...envOf(fr, cid2), motion }); } finally { st.blur = outer; }
      },
      drawLayer: (ctx: CanvasRenderingContext2D, lid: string) => { const L = layerOf(lid, f.t, cid); if (L) drawLayers(ctx, [{ ...L, layer: { ...L.layer, visible: true } }], envOf({ t: f.t }, cid)); },
      layer: (lid: string) => { const L = layerOf(lid, f.t, cid); return L ? { props: L.props, transform: L.transform, in: L.layer.in ?? 0, out: L.layer.out ?? comp.duration } : null; },
      state: (() => simsOf(cid, layerId, f.t, f)) as Host['state'],
      valueAt: (prop: string, t: number) => { try { return evaluator.value(`${layerId}.${prop}`, t, cid); } catch { return undefined; } },
      defer: () => {},
    });
    const envOf = (frame: { t: number }, cid: string) => ({
      registry: reg,
      pool,
      scale: [st.scaleX, st.scaleY] as [number, number],
      t: frame.t,
      host: hostAt({ t: frame.t, frame: Math.round(frame.t * comp.fps) }, cid),
      layerAt: (id: string) => layerOf(id, frame.t, cid),
    });
    const simsOf = (cid: string, id: string, t: number, f: { t: number; frame: number }) => {
      const layer = doc.compositions[cid]?.layers[id];
      const sim = layer && reg.hasNode(layer.type) ? reg.node(layer.type).simulate : undefined;
      if (!sim) return undefined;
      const fps = comp.fps, start = layer.in ?? 0;
      const target = Math.max(0, Math.round((t - start) * fps));
      const key = `${cid}/${id}`;
      let s = sims.get(key);
      // sequential by design: a jump backwards re-steps from the layer's start
      if (!s || s.frame > target) s = { frame: -1, state: undefined };
      if (s.frame === target) return s.state;
      const at = (f: number) => ({ props: evaluator.layerAt(id, start + f / fps, cid)!.props, host: hostAt({ t: start + f / fps, frame: f }, cid)(id) });
      if (s.frame < 0) s = { frame: 0, state: sim.init(at(0).props, at(0).host) };
      while (s.frame < target) { const a = at(s.frame + 1); s.state = sim.step(s.state, a.props, 1 / fps, a.host); s.frame++; }
      sims.set(key, s);
      return s.state;
    };
    return { reg, evaluator, need, drew, st, hostAt, envOf };
  };

  const renderFrame = async (p: FramePayload) => {
    const doc = theDoc();
    if (!doc) return { err: 'no document in the sandbox' };
    const comp = doc.compositions[p.compId];
    if (!comp) return { err: `unknown composition: ${p.compId}` };
    const videos = new Map(Object.entries(p.videos ?? {}));
    const sizes: Record<string, [number, number]> = {};
    for (const [id, s] of Object.entries(p.videoSizes ?? {})) if (Array.isArray(s) && s.every((v) => Number.isSafeInteger(v) && v > 0 && v <= 16384)) sizes[id] = [s[0], s[1]];
    const { reg, evaluator, need, drew, st, hostAt, envOf } = scopeOf(doc, comp, videos, sizes);
    try {
      // The trusted renderer skips Free code's load hook in isolated mode.
      // Run each module's init here, once for each document snapshot.
      for (const [cid, scene] of Object.entries(doc.compositions)) for (const [id, layer] of Object.entries(scene.layers)) {
        if (layer.type !== 'code') continue;
        const key = `${cid}/${id}`;
        if (preparedCode.has(key)) continue;
        const t = layer.in ?? 0;
        const evaluated = evaluator.layerAt(id, t, cid);
        await reg.node('code').load?.(evaluated.props, hostAt({ t, frame: Math.round(t * scene.fps) }, cid)(id));
        preparedCode.add(key);
      }
      const w = Math.max(8, Math.round(comp.width * p.scale / 8) * 8), h = Math.max(2, Math.round(comp.height * p.scale / 2) * 2);
      st.scaleX = w / comp.width; st.scaleY = h / comp.height;
      // One GPU context per sandbox: a context per frame exhausts Chrome's
      // context limit during playback and leaves subsequent pictures black.
      if (!output || !compositor) {
        output = new OffscreenCanvas(w, h);
        compositor = new Compositor(output, w, h, { preserve: false });
      } else if (output.width !== w || output.height !== h) {
        output.width = w; output.height = h;
        compositor.resize(w, h);
      }
      const frame0 = evaluator.frame(p.t, p.compId);
      // a request lowers the composition's samples (a fast preview), never raises them: a film without motion blur stays sharp
      const samples = Math.max(1, Math.min(frame0.motionBlur.samples, p.samples ?? frame0.motionBlur.samples));
      const shutter = p.shutter ?? frame0.motionBlur.shutter;
      const { fx, seed, look, plate } = frameLook(frame0);
      const motion = p.motionBlur === 'velocity' && samples > 1 && shutter > 0 ? velocityOf(evaluator, frame0, shutter, samples) : undefined;
      const times = motion ? [p.t] : subTimes(p.t, samples, shutter, comp);
      compositor.begin();
      for (const ts of times) {
        const frame = ts === p.t ? frame0 : evaluator.frame(ts, p.compId);
        const scratch = pool.get(w, h);
        st.blur = motion ? { span: shutter / comp.fps, samples } : null;
        try { drawFrame(scratch, frame, { ...envOf({ t: ts }, p.compId), motion, ...(plate ? { plate } : {}) }); } finally { st.blur = null; }
        compositor.add(scratch.canvas as unknown as OffscreenCanvas, 1 / times.length);
        pool.release(scratch);
      }
      const frame = frame0;
      const passes = finishPasses(reg, frame.effects);
      // video frames missing: the page decodes them and asks for this frame again
      if (need.size) return { need: [...need.values()].slice(0, 512) };
      compositor.finish(fx, look, seed, { passes, t: frame.t, scale: (st.scaleX + st.scaleY) / 2, onError: (e: Error) => { throw e; }, frame: frame.frame, duration: frame.comp.duration, aspect: frame.comp.width / frame.comp.height });
      const bitmap = await createImageBitmap(output);
      return { bitmap, drew: [...drew.values()].slice(0, 512), transfer: [bitmap as unknown as Transferable] };
    } catch (e) {
      return { err: (e as Error).message, ...(e instanceof LayerError ? { layer: { id: e.layerId, name: e.layerName, compId: e.compId, t: e.t, reason: e.reason.message } } : {}) };
    }
  };

  return {
    async evaluateValue(address, t, compId) {
      const doc = theDoc();
      if (!doc || !doc.compositions[compId]) throw new Error('unknown sandbox composition');
      const reg = builtinRegistry().clone();
      for (const [id, mod] of modules) reg.use(mod, id);
      const evaluator = new Evaluator(doc, reg, { data: (id) => side.json.get(id) });
      const value = evaluator.value(address, t, compId);
      // postMessage cannot transfer functions or cyclic expression results.
      return structuredClone(value);
    },
    async evaluateSeries(addresses, times, compId) {
      const doc = theDoc();
      if (!doc || !doc.compositions[compId]) throw new Error('unknown sandbox composition');
      const reg = builtinRegistry().clone();
      for (const [id, mod] of modules) reg.use(mod, id);
      const evaluator = new Evaluator(doc, reg, { data: (id) => side.json.get(id) });
      return structuredClone(addresses.map((address) => times.map((t) => evaluator.value(address, t, compId))));
    },
    async evaluateLayers(ids, t, compId): Promise<LayerSample[]> {
      const doc = theDoc();
      if (!doc || !doc.compositions[compId]) throw new Error('unknown sandbox composition');
      const reg = builtinRegistry().clone();
      for (const [id, mod] of modules) reg.use(mod, id);
      const evaluator = new Evaluator(doc, reg, { data: (id) => side.json.get(id) });
      return ids.map((id): LayerSample => {
        try {
          const layer = evaluator.layerAt(id, t, compId);
          return structuredClone({ id, props: layer.props, transform: layer.transform, masks: layer.masks });
        } catch (e) { return { id, err: (e as Error).message.slice(0, 512) }; }
      });
    },
    async soundCues(compId) {
      const doc = theDoc();
      if (!doc || !doc.compositions[compId]) throw new Error('unknown sandbox composition');
      const reg = builtinRegistry().clone();
      for (const [id, mod] of modules) reg.use(mod, id);
      const evaluator = new Evaluator(doc, reg, { data: (id) => side.json.get(id) });
      const values = soundCues(evaluator, compId);
      if (values.length > 4096) throw new Error('too many sandbox sound cues');
      return values;
    },
    async sampleClock(layerId, compId, compTimes, fileTimes) {
      const doc = theDoc();
      if (!doc || !doc.compositions[compId]?.layers[layerId]) throw new Error('unknown sandbox layer clock');
      const reg = builtinRegistry().clone();
      for (const [id, mod] of modules) reg.use(mod, id);
      const evaluator = new Evaluator(doc, reg, { data: (id) => side.json.get(id) });
      const sampled = layerClock(evaluator, compId, layerId);
      const moments = fileTimes.map((t) => sampled.moments(t));
      if (moments.reduce((sum, row) => sum + row.length, 0) > 4096) throw new Error('too many sandbox clock moments');
      return { clock: sampled.clock, fileTimes: compTimes.map((t) => sampled.fileTime(t)), moments };
    },
    async pictureMotion(compId) {
      const doc = theDoc();
      if (!doc || !doc.compositions[compId]) throw new Error('unknown sandbox composition');
      const reg = builtinRegistry().clone();
      for (const [id, mod] of modules) reg.use(mod, id);
      const evaluator = new Evaluator(doc, reg, { data: (id) => side.json.get(id) });
      const value = corePictureMotion(evaluator, compId);
      if (value.times.length > 16384) throw new Error('too many sandbox picture motion samples');
      return value;
    },
    async motionReport(compId, from, to) {
      const doc = theDoc();
      if (!doc || !doc.compositions[compId]) throw new Error('unknown sandbox composition');
      const reg = builtinRegistry().clone();
      for (const [id, mod] of modules) reg.use(mod, id);
      const evaluator = new Evaluator(doc, reg, { data: (id) => side.json.get(id) });
      return coreMotionReport(evaluator, compId, from, to, { limit: 6 });
    },
    async sampleQuads(layerId, compId, times) {
      const doc = theDoc();
      if (!doc || !doc.compositions[compId]?.layers[layerId]) throw new Error('unknown sandbox quad layer');
      const reg = builtinRegistry().clone();
      for (const [id, mod] of modules) reg.use(mod, id);
      const evaluator = new Evaluator(doc, reg, { data: (id) => side.json.get(id) });
      return times.map((at) => quadAt(evaluator, compId, layerId, at));
    },
    async qualityChecks(compId) {
      const doc = theDoc();
      const comp = doc?.compositions[compId];
      if (!doc || !comp) throw new Error('unknown sandbox quality composition');
      if (Math.ceil(comp.duration / 0.25) > 4096) throw new Error('too many sandbox quality samples');
      const reg = builtinRegistry().clone();
      for (const [id, mod] of modules) reg.use(mod, id);
      const values = await runChecks(doc, reg, compId, { data: (id) => side.json.get(id) });
      if (values.length > 4096) throw new Error('too many sandbox quality issues');
      return values;
    },
    async vector(format, doc, t, compId, files, opts) {
      if (!doc.compositions?.[compId]) throw new Error('unknown sandbox composition');
      await fontsReady;
      // the layers drawn by code: recorded with this sandbox's hosts, or drawn here as pictures (plan D16)
      const scope = scopeOf(doc, doc.compositions[compId], new Map(), {});
      const fpsOf = (cid: string) => doc.compositions[cid]?.fps ?? 30;
      const code = codeDrawing({ host: (cid, at) => scope.hostAt({ t: at, frame: Math.round(at * fpsOf(cid)) }, cid), env: (cid, at) => scope.envOf({ t: at }, cid), data: (id) => side.json.get(id) });
      const readAsset = (id: string) => (Object.hasOwn(files, id) ? files[id] : null);
      if (format === 'lottie') {
        const { lottie, warnings } = toLottie(doc, scope.reg, { compId, readAsset, code });
        return { text: JSON.stringify(lottie), warnings };
      }
      const svgOpts = { compId, readAsset, code, text: opts?.text === 'outline' ? 'outline' as const : 'embed' as const };
      const { svg, warnings } = opts?.animated ? toAnimatedSvg(doc, scope.reg, svgOpts) : toSvg(doc, scope.reg, t, svgOpts);
      return { text: svg, warnings };
    },
    async samplePlaced(t, compId) {
      const doc = theDoc();
      if (!doc || !doc.compositions[compId]) throw new Error('unknown sandbox composition');
      const reg = builtinRegistry().clone();
      for (const [id, mod] of modules) reg.use(mod, id);
      const evaluator = new Evaluator(doc, reg, { data: (id) => side.json.get(id) });
      const layers = sampleAt(evaluator, compId, t).layers;
      if (layers.length > 4096) throw new Error('sandbox placed sample exceeds 4096 layers');
      return structuredClone(layers.map((p) => ({ id: p.id, name: p.layer.name ?? p.id, type: p.layer.type, box: p.box, opacity: p.opacity, locked: p.layer.locked, textSize: p.textSize, hasText: !!p.text?.trim() })));
    },
    async renderFrame(p) {
      try { await fontsReady; return await renderFrame(p); }
      finally {
        // These are the worker's copies; the page closes its own copies.
        for (const frame of Object.values(p.videos ?? {})) (frame as { close?(): void }).close?.();
      }
    },
    fontsReady: () => fontsReady,

    setDoc(d: SandboxDoc) {
      side.doc = d.doc as Record<string, unknown>;
      preparedCode.clear();
      side.docUrl = d.docUrl;
      for (const [id, image] of side.images) if (image !== d.images[id]) (image as { close?(): void }).close?.();
      side.images = new Map(Object.entries(d.images ?? {}));
      side.json = new Map(Object.entries(d.json ?? {}));
      side.models = new Map(Object.entries(d.models ?? {}));
      fontsReady = Promise.all((d.fonts ?? []).map((f) => {
        let pending = fontLoads.get(f.url);
        if (pending) return pending;
        if (!f.data) return Promise.reject(new Error(`font bytes missing: ${f.url}`));
        // a variable font covers its range of weights, and its file is kept for a layer's axes and features (plan I4)
        const weight = faceWeight(f.data, f.weight);
        keepFontSource(f.family, f.data, weight);
        const face = new FontFace(f.family, f.data, { weight });
        pending = face.load().then((loaded) => { self_.fonts.add(loaded); side.fonts.add(f.url); }).catch((error) => { fontLoads.delete(f.url); throw error; });
        fontLoads.set(f.url, pending);
        return pending;
      })).then(() => {});
      void fontsReady.catch(() => {});
    },

    async draw(payload: DrawPayload) {
      await fontsReady;
      const results = await Promise.all(payload.items.map(async (item): Promise<DrawResult> => {
        const node = nodeOf(item.type);
        if (!node) return { id: item.id, ok: false, err: `unknown node type: ${item.type}` };
        const host = hostOf(item, payload);
        let area = FALLING_AREA;
        try { area = node.bounds?.(item.props, host) ?? FALLING_AREA; } catch { area = FALLING_AREA; }
        const w = Math.min(MAX_PIXELS, Math.max(1, Math.round(area.w))), h = Math.min(MAX_PIXELS, Math.max(1, Math.round(area.h)));
        // the outline crosses as SVG path data: the node's `path` runs with a recording Path2D in place of the real one
        let pathData: string | undefined;
        if (node.path) {
          const realm = globalThis as { Path2D?: unknown };
          const real = realm.Path2D;
          realm.Path2D = RecordingPath2D;
          try {
            const p = node.path(item.props, host);
            pathData = p ? String(p) : undefined;
          } catch { pathData = undefined; }
          finally { realm.Path2D = real; }
        }
        let handles: unknown[] | undefined;
        if (node.handles) {
          try { const hs = node.handles(item.props); if (Array.isArray(hs)) handles = hs; } catch { handles = undefined; }
        }
        try {
          if (node.render.canvas2d) {
            const canvas = new OffscreenCanvas(w, h);
            // the same 2D surface API the engine draws with, on an OffscreenCanvas
            const ctx = canvas.getContext('2d', { alpha: true })! as unknown as CanvasRenderingContext2D;
            // the plugin draws in local units: the bounds' corner becomes the origin
            ctx.translate(-area.x, -area.y);
            node.render.canvas2d(ctx, item.props, host);
            const bitmap = await createImageBitmap(canvas);
            return { id: item.id, ok: true, bitmap, area, ...(pathData ? { path: pathData } : {}), ...(handles ? { handles } : {}) };
          }
          if (node.render.gl) {
            const g = nodeContext(`sandbox/${item.type}`);
            resizeNode(g, w, h);
            node.render.gl(g, item.props, host, area);
            const bitmap = await createImageBitmap(g.canvas as OffscreenCanvas, 0, (g.canvas as OffscreenCanvas).height - h, w, h);
            return { id: item.id, ok: true, bitmap, area, ...(pathData ? { path: pathData } : {}), ...(handles ? { handles } : {}) };
          }
          return { id: item.id, ok: false, err: `${item.type} draws nothing` };
        } catch (e) {
          // a state (nothing chosen, a file on its way) crosses as one, so the preview shows it as such
          const failure = failureOf(e);
          return { id: item.id, ok: false, err: (e as Error).message, ...(failure ? { failure } : {}) };
        }
      }));
      const transfer: Transferable[] = results.flatMap((r) => (r.ok && r.bitmap ? [r.bitmap as Transferable] : []));
      return { results, transfer };
    },

    async exportOf(type: string, props: unknown) {
      await fontsReady;
      const node = nodeOf(type);
      if (!node?.export) return { err: node ? `${type} has no vector export` : `unknown node type: ${type}` };
      try {
        return { svg: node.export.svg?.(props), lottie: node.export.lottie?.(props) };
      } catch (e) {
        return { err: (e as Error).message };
      }
    },
  };
}
