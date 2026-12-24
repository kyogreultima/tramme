// The page of the audit scripts: a Renderer opened with chosen options, its frames read back.
import { builtinRegistry } from '@tramme/nodes';
import { Renderer } from '@tramme/render';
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
(window as any).AUDIT = {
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
