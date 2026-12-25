// The page of the audit scripts: a Renderer opened with chosen options, its frames read back.
import { builtinRegistry } from '@tramme/nodes';
import { layerPaints, Renderer } from '@tramme/render';
import { liveContexts } from '../../packages/render/src/gpu.ts';
import { shaderContext } from '../../packages/nodes/src/shader.ts';

let r: Renderer | null = null, lostNow: WEBGL_lose_context[] = [];
const bad = new Set<string>(), P = CanvasRenderingContext2D.prototype as any;
// what a canvas ignores without a word: numbers that are not finite, colours that are not colours
for (const n of ['fillRect', 'strokeRect', 'moveTo', 'lineTo', 'arc', 'arcTo', 'ellipse', 'rect', 'roundRect', 'bezierCurveTo', 'quadraticCurveTo', 'fillText', 'strokeText', 'translate', 'rotate', 'scale', 'transform', 'drawImage']) {
  const f = P[n];
  P[n] = function (...a: any[]) { if (a.some((x) => typeof x === 'number' && !Number.isFinite(x))) bad.add(`${n}(NaN or Infinity)`); return f.apply(this, a); };
}
for (const n of ['fillStyle', 'strokeStyle', 'font']) {
  const d = Object.getOwnPropertyDescriptor(P, n)!;
  Object.defineProperty(P, n, { configurable: true, get() { return d.get!.call(this); }, set(v) { if (v == null || (typeof v === 'string' && /^@|NaN|undefined|null/.test(v))) bad.add(`${n} = ${String(v).slice(0, 40)}`); d.set!.call(this, v); } });
}
// what a frame costs, counted (plan E13): never a time, the CI machine has no graphics card
const work = { passes: 0, canvases: 0, filtered: 0, layers: 0, decoded: 0, bytes: 0 };
const G = WebGL2RenderingContext.prototype as any;
for (const n of ['drawArrays', 'drawElements']) { const f = G[n]; G[n] = function (...a: any[]) { work.passes++; return f.apply(this, a); }; }
// bytes set aside: a texture's storage, a canvas's pixels when its size changes
const texBytes = (w: unknown, h: unknown, levels = 1) => { if (typeof w === 'number' && typeof h === 'number') work.bytes += w * h * 4 * levels; };
{ const f = G.texImage2D; G.texImage2D = function (...a: any[]) { if (typeof a[3] === 'number' && typeof a[4] === 'number') texBytes(a[3], a[4]); else if (a[5]) texBytes((a[5] as any).width ?? (a[5] as any).displayWidth, (a[5] as any).height ?? (a[5] as any).displayHeight); return f.apply(this, a); }; }
{ const f = G.texStorage2D; G.texStorage2D = function (...a: any[]) { texBytes(a[3], a[4], a[1]); return f.apply(this, a); }; }
for (const C of [HTMLCanvasElement.prototype, OffscreenCanvas.prototype] as any[]) for (const k of ['width', 'height']) {
  const d = Object.getOwnPropertyDescriptor(C, k)!;
  Object.defineProperty(C, k, { configurable: true, get() { return d.get!.call(this); }, set(v) { const before = d.get!.call(this); d.set!.call(this, v); if (before !== d.get!.call(this)) work.bytes += (k === 'width' ? v * this.height : this.width * v) * 4; } });
}
{ const make = document.createElement.bind(document); (document as any).createElement = (tag: string, o?: any) => { if (String(tag).toLowerCase() === 'canvas') work.canvases++; return make(tag, o); }; }
{ const O = OffscreenCanvas; (window as any).OffscreenCanvas = class extends O { constructor(w: number, h: number) { super(w, h); work.canvases++; work.bytes += w * h * 4; } }; }
// pixels drawn through a canvas filter (blur, shadow): the canvas's area, each time
for (const C of [P, OffscreenCanvasRenderingContext2D.prototype as any]) for (const n of ['drawImage', 'fill', 'fillRect', 'stroke', 'fillText', 'putImageData']) {
  const f = C[n];
  C[n] = function (...a: any[]) { if (this.filter && this.filter !== 'none') work.filtered += this.canvas.width * this.canvas.height; return f.apply(this, a); };
}
if (typeof VideoDecoder !== 'undefined') {
  const V = VideoDecoder;
  (window as any).VideoDecoder = class extends V { constructor(init: VideoDecoderInit) { super({ ...init, output: (f: VideoFrame) => { work.decoded++; init.output(f); } }); } };
}

(window as any).AUDIT = {
  /** the work counted since the last call, then set to nothing */
  work() { const out = { ...work, layers: layerPaints.n }; for (const k of Object.keys(work)) (work as any)[k] = 0; layerPaints.n = 0; return out; },
  // base: where the document lives, for its files (an example's folder under /examples/)
  async open(doc: any, { base = '/project/film.tramme.json', ...opts }: any = {}) {
    r?.dispose(); r = null; bad.clear();
    const c = document.createElement('canvas'); document.body.replaceChildren(c);
    r = await Renderer.open(doc, builtinRegistry(), new URL(base, location.href).href, c, { compId: doc.root, isolate: true, ...opts });
  },
  /** the graphics card taken back from every context (the picture's, the effects', the nodes'), then given back after `ms` (never when negative) */
  async lose(ms = 50) {
    const out = (document.querySelector('canvas') as HTMLCanvasElement | null)?.getContext('webgl2');
    const all = [...new Set([out, ...liveContexts(), shaderContext()].filter((x): x is WebGL2RenderingContext => !!x && !x.isContextLost()))];
    lostNow = all.map((gl) => gl.getExtension('WEBGL_lose_context')!);
    lostNow.forEach((e) => e.loseContext());
    if (ms >= 0) { await new Promise((ok) => setTimeout(ok, ms)); await this.restore(); }
    return all.length;
  },
  /** the contexts lost by lose(-1), given back */
  async restore() {
    lostNow.forEach((e) => e.restoreContext());
    lostNow = [];
    await new Promise((ok) => setTimeout(ok, 50));
  },
  /**
   * An export's frames as the export reads them (renderAndRead), each one's pixels as a hash; at the
   * frames in `loseAt` the graphics card is taken back while the frame is read, and given back 100 ms
   * later (plan B24)
   */
  async film(frames: number, loseAt: number[] = [], opts: any = {}) {
    const c = r!.comp, buf = new Uint8Array(c.width * c.height * 4), out: string[] = [];
    for (let f = 0; f < frames; f++) {
      let lose = loseAt.includes(f);
      await r!.renderAndRead(f / c.fps, { toFbo: true, ...opts }, () => {
        r!.compositor.readRGBA(buf, r!.lastSeed);
        if (lose) { lose = false; void this.lose(100); }
      });
      let h = 2166136261;
      for (let i = 0; i < buf.length; i++) h = Math.imul(h ^ buf[i], 16777619);
      out.push((h >>> 0).toString(16));
    }
    return out;
  },
  /** the document changed, on the same renderer (an edit) */
  async update(doc: any) { await r!.setDoc(doc); },
  async still(t: number, opts: any = {}) {
    await r!.renderComplete(t, opts);
    const said = [...(r!.errors ?? [])].map((e: any) => String(e[1] ?? e)), ignored = [...bad]; bad.clear();
    return { url: document.querySelector('canvas')!.toDataURL('image/png'), errors: [...said, ...ignored] };
  },
};
