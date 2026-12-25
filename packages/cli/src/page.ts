// Runtime page driven by the CLI through Puppeteer: loads one document,
// validates it, loads its assets and exposes window.TRAMME.
//   /__tramme/?doc=/project/film.tramme.json[&comp=main]
// The project's code (plugins, expressions) runs on this page, as a host
// application runs the plugins it was given: the command line renders the
// user's own files, and the renderer of the exports in the cloud cuts this
// Chrome off the network (browser.ts, offline). With &isolate=1 (tramme render
// --isolate), a project with code is evaluated and drawn in the plugin
// sandbox's worker instead (docs/evaluator-sandbox.md): the page ships the
// document and the video frames it asks for, and one picture comes back.

import { isolateExpressions, type TrammeDoc } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { addParts, DEFAULT_RENDER_PROFILE, encodeWav, FIRST_SETTLE_LIMIT, formatParts, mixExportAudio, noParts, perFrame, Renderer, RENDER_PROFILES, type FrameParts, type RenderOptions } from '@tramme/render';
import { blitSandboxFrame, declarationsModule, ensureDeclared, ensureSandboxDoc, moduleItemsOf, renderSandboxFrame, sandboxDeclaration, sandboxVector } from '../../../apps/editor/src/plugins/sandbox-draw.ts';
import { browserHost, type PluginHost } from '../../../apps/editor/src/plugins/host.ts';
import { needsIsolation } from '@tramme/project';
import { watermarkStamp } from '../../../apps/editor/src/watermark-draw.ts';
import { vectorWithRenderer } from '../../../apps/editor/src/vector-export.ts';
import { vectorOptions, type VectorOptions } from '../../../apps/editor/src/plugins/protocol.ts';

const q = new URLSearchParams(location.search);
const docUrl = new URL(q.get('doc') || '', location.href).href;
let renderer: Renderer;
let currentDoc: TrammeDoc | null = null;
let sandbox: PluginHost | null = null;
const isolate = q.get('isolate') === '1';
/** an export at more than 8 bits: the layers drawn on canvases of half floats */
const deep = q.get('deep') === '1';
/** the frames read as an HDR signal (PQ or HLG in BT.2020) */
const hdr = q.get('hdr') === 'pq' || q.get('hdr') === 'hlg' ? q.get('hdr') as 'pq' | 'hlg' : undefined;
/** the film's size and rate when they are not the composition's (--size, --fps): the document stays as it is (plan D3) */
const scale = Number(q.get('scale')) > 0 ? Number(q.get('scale')) : 1;
const fpsAsked = Number(q.get('fps')) > 0 ? Number(q.get('fps')) : 0;
const rate = () => fpsAsked || renderer.comp.fps;
/** whether this document is drawn by the sandbox: asked for, and code in it */
const isolatedDoc = (doc: TrammeDoc) => isolate && needsIsolation(doc);
// isolated, this page never runs a project's expression: they run in the sandbox
if (isolate) isolateExpressions();

async function init() {
  const r = await fetch(docUrl);
  if (!r.ok) throw new Error(`document not found: ${docUrl}`);
  currentDoc = (await r.json()) as TrammeDoc;
  const isolated = isolatedDoc(currentDoc);
  if (isolated) {
    sandbox = browserHost(docUrl);
    await ensureDeclared(sandbox, moduleItemsOf(currentDoc, docUrl), { strict: true });
  }
  renderer = await Renderer.open(currentDoc, builtinRegistry(), docUrl, document.getElementById('out') as HTMLCanvasElement, {
    compId: q.get('comp') || currentDoc.root,
    // drawn as the editor draws (packages/render/src/profiles.ts)
    raster: RENDER_PROFILES[DEFAULT_RENDER_PROFILE].raster,
    sandboxModules: isolated,
    deep,
    scale,
    sandboxDeclarations: isolated ? (id) => {
      const decl = sandboxDeclaration(id);
      if (!decl) throw new Error(`plugin declaration missing: ${id}`);
      return declarationsModule(decl, id);
    } : undefined,
  });
  // the command line follows the Basic plan's rule until it can sign in to an account: its films carry the watermark
  renderer.stamp = await watermarkStamp(canvas().width, canvas().height);
}

/** the sandbox host whenever project code (plugins or expressions) can run */
async function sandboxReady(): Promise<PluginHost | null> {
  const doc = currentDoc;
  if (!doc || !isolatedDoc(doc)) return null;
  sandbox ??= browserHost(docUrl);
  // the document's plugins loaded in the worker first (a url it knows is not loaded again), as the editor does
  await ensureDeclared(sandbox, moduleItemsOf(doc, docUrl), { strict: true });
  ensureSandboxDoc(sandbox, {
    doc, docUrl,
    loaded: (id) => { try { return renderer.assets.get(id); } catch { return null; } },
  });
  return sandbox;
}

/** the sandbox's finished picture for frame f, its videos decoded on the page */
async function sandboxFrame(f: number, { samples, shutter, motionBlur }: RenderOptions = {}): Promise<OffscreenCanvas> {
  const time = f / rate();
  // the pictures this frame shows, brought in first (a project heavier than the room keeps some aside): the sandbox only has those kept
  await renderer.bringImages(time);
  const sb = await sandboxReady();
  if (!sb) throw new Error('the sandbox is off');
  const c = currentDoc!.compositions[renderer.compId];
  const pic = await renderSandboxFrame(sb, renderer, { compId: renderer.compId, t: time, scale, width: canvas().width, height: canvas().height, samples, shutter, motionBlur }, { export: true });
  if (pic.err) throw new Error(pic.err);
  if (!pic.bitmap) throw new Error(`frame ${f} drew nothing in the sandbox`);
  return pic.bitmap as OffscreenCanvas;
}

const canvas = () => document.getElementById('out') as HTMLCanvasElement;

const dataUrl = (c: HTMLCanvasElement, type = 'image/png', quality?: number) => new Promise<string>((resolve, reject) => c.toBlob((b) => {
  if (!b) return reject(new Error('toBlob failed'));
  const fr = new FileReader();
  fr.onload = () => resolve(fr.result as string);
  fr.readAsDataURL(b);
}, type, quality));

const api = {
  ready: init(),
  /** the watermark over the frames: off for a comparison with another player (check-export), never for a film */
  async watermark(on: boolean) { renderer.stamp = on ? await watermarkStamp(canvas().width, canvas().height) : null; },
  info() {
    const c = renderer.comp, fps = rate();
    return {
      title: renderer.doc.meta.title, comp: renderer.compId,
      width: canvas().width, height: canvas().height, fps, duration: c.duration,
      frames: Math.round(c.duration * fps), markers: c.markers || [],
    };
  },
  /** switch to another version of the document (validated, new assets loaded) */
  async load(doc: TrammeDoc, compId?: string) {
    const isolated = isolatedDoc(doc);
    if (isolated !== renderer.sandboxModules) throw new Error('document isolation mode changed; open a new render page');
    if (isolated) {
      sandbox ??= browserHost(docUrl);
      await ensureDeclared(sandbox, moduleItemsOf(doc, docUrl), { strict: true });
    }
    await renderer.setDoc(doc, { compId: compId || doc.root });
    currentDoc = doc;
    return api.info();
  },
  /** the picture checks' report (tramme check), for a project whose expressions run on this page */
  async check(compId?: string | null): Promise<string> {
    const { checkReport } = await import('./check.ts');
    return checkReport(renderer.doc, renderer.registry, compId || renderer.doc.root, (id) => (renderer.assets.has(id) ? renderer.assets.get(id) : undefined));
  },
  /** PNG of one frame as a data URL; maxWidth scales it down (previews for the assistant) */
  async still(t: number, opts: RenderOptions = {}, maxWidth?: number): Promise<string> {
    if (await sandboxReady()) {
      blitSandboxFrame(renderer, await sandboxFrame(Math.round(t * rate()), opts), t, false);
      const out = canvas();
      if (!maxWidth || out.width <= maxWidth) return dataUrl(out);
      const k = maxWidth / out.width, small = document.createElement('canvas');
      small.width = Math.round(out.width * k); small.height = Math.round(out.height * k);
      const ctx = small.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(out, 0, 0, small.width, small.height);
      return dataUrl(small);
    }
    await renderer.renderComplete(t, opts);
    const out = canvas();
    if (!maxWidth || out.width <= maxWidth) return dataUrl(out);
    const k = maxWidth / out.width, small = document.createElement('canvas');
    small.width = Math.round(out.width * k); small.height = Math.round(out.height * k);
    const ctx = small.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(out, 0, 0, small.width, small.height);
    return dataUrl(small);
  },
  /**
   * The document as an SVG still, an animated SVG or a Lottie file, converted where its frames are drawn: beside this page's
   * renderer, or in the sandbox with &isolate=1 for a project with code (the command line's Node process runs no project
   * code either way); its layers drawn by code are recorded or drawn as pictures (plan D16)
   */
  async vector(format: 'svg' | 'lottie', t: number, compId?: string, opts?: VectorOptions): Promise<{ text: string; warnings: string[] }> {
    if (!currentDoc) throw new Error('no document');
    const cid = compId || currentDoc.root, vector = vectorOptions(opts);
    if (!isolatedDoc(currentDoc)) return vectorWithRenderer(renderer, docUrl, format, t, cid, vector);
    sandbox ??= browserHost(docUrl);
    await ensureDeclared(sandbox, moduleItemsOf(currentDoc, docUrl), { strict: true });
    return sandboxVector(sandbox, currentDoc, docUrl, format, t, cid, vector);
  },
  /** the sound over [from, to] through the mixer of the editor, as a WAV in base64; null when there is none */
  async mix(from: number, to: number): Promise<string | null> {
    const buf = await mixExportAudio(renderer, { from, to });
    if (!buf) return null;
    const bytes = encodeWav(buf);
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  },
  /** stream frames [f0, f1) over the WebSocket: 'yuv' (4:2:0 BT.709) or 'rgba' (straight alpha); returns ms per frame, and its parts */
  async capture(f0: number, f1: number, opts: RenderOptions = {}, kind: 'yuv' | 'rgba' | 'rgba64' = 'yuv', sink?: string): Promise<{ ms: number; parts: FrameParts }> {
    const { width: W, height: H } = canvas(), fps = rate();
    const ws = new WebSocket(`ws://${location.host}/__tramme/ws${sink ? `?sink=${encodeURIComponent(sink)}` : ''}`);
    ws.binaryType = 'arraybuffer';
    let waiting: ((error?: string) => void) | null = null;
    let streamError: string | undefined;
    const received = (error?: string) => {
      streamError ??= error;
      const ack = waiting;
      waiting = null;
      ack?.(streamError);
    };
    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error('could not open the encoder stream'));
      ws.onclose = () => reject(new Error('encoder stream closed before opening'));
    });
    ws.onerror = ws.onclose = () => received('encoder stream closed');
    ws.onmessage = (e) => received(e.data === 'ok' ? undefined : String(e.data));
    const size = kind === 'rgba64' ? W * H * 8 : kind === 'rgba' ? W * H * 4 : (W * H * 3) / 2;
    const bufs = [new Uint8Array(size), new Uint8Array(size)];
    // 16 bits a channel, little-endian as the page's typed arrays are (ffmpeg rgba64le)
    const wide = kind === 'rgba64' ? bufs.map((b) => new Uint16Array(b.buffer)) : null;
    const t0 = performance.now();
    // where the time goes: the renderer counts evaluation, drawing and video; readback and send are counted here
    const parts = noParts();
    renderer.times = noParts();
    const progress = (window as any).__trammeProgress as ((done: number, total: number) => void) | undefined;
    let inflight: Promise<string | undefined> | null = null;
    const waitForEncoder = async () => {
      const error = await inflight ?? streamError;
      if (error) throw new Error(error);
    };
    try {
      for (let f = f0; f < f1; f++) {
        const buf = bufs[f & 1];
        const read = () => {
          const r0 = performance.now();
          if (wide) renderer.compositor.readRGBA16(wide[f & 1], hdr);
          else if (kind === 'rgba') renderer.compositor.readRGBA(buf, renderer.lastSeed);
          else renderer.compositor.readYUV(buf, renderer.lastSeed);
          parts.readback += performance.now() - r0;
        };
        if (await sandboxReady()) {
          blitSandboxFrame(renderer, await sandboxFrame(f, opts), f / fps, false, true);
          read();
        } else {
          // a loss of the graphics card while the frame is drawn or read: it waits for the card, then draws and reads the frame again
          await renderer.renderAndRead(f / fps, { ...opts, toFbo: true, ...(f === f0 ? { settleLimit: FIRST_SETTLE_LIMIT } : {}) }, read);
          // a frame whose pictures never came (see SETTLE_LIMIT): the export stops rather than carry a wrong picture
          if (renderer.late) throw new Error(`frame ${f} (${(f / fps).toFixed(2)} s) never finished: a video frame or a plugin picture did not come`);
        }
        const s0 = performance.now();
        await waitForEncoder(); // one frame in flight while the next renders
        parts.send += performance.now() - s0;
        inflight = new Promise((r) => { waiting = r; });
        ws.send(buf);
        progress?.(f - f0 + 1, f1 - f0);
        if ((f - f0) % 30 === 29 || f === f1 - 1) {
          const n = f - f0 + 1;
          const sofar = addParts({ ...parts }, renderer.times);
          console.log(`image ${f + 1}/${f1}  ${((performance.now() - t0) / n).toFixed(0)} ms/image  (${formatParts(sofar, n)})`);
        }
      }
      const s1 = performance.now();
      await waitForEncoder();
      parts.send += performance.now() - s1;
      const n = Math.max(1, f1 - f0);
      return { ms: (performance.now() - t0) / n, parts: perFrame(addParts(parts, renderer.times), n) };
    } finally { ws.close(); }
  },
};

(window as any).TRAMME = api;
api.ready.catch((e) => console.error('[tramme]', e?.stack || e));
