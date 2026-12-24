// The page of the audit scripts: a Renderer opened with chosen options, its frames read back.
import { builtinRegistry } from '@tramme/nodes';
import { Renderer } from '@tramme/render';

let r: Renderer | null = null;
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
  async still(t: number, opts: any = {}) {
    await r!.renderComplete(t, opts);
    const said = [...(r!.errors ?? [])].map((e: any) => String(e[1] ?? e)), ignored = [...bad]; bad.clear();
    return { url: document.querySelector('canvas')!.toDataURL('image/png'), errors: [...said, ...ignored] };
  },
};
