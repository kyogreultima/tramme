// What a page keeps alive, counted (plan E14): WebGL contexts, ImageBitmaps, AudioBuffers, object
// URLs, listeners on the window and the document, workers. Installed before the page's own code
// (page.evaluateOnNewDocument), read after a garbage collection: Chrome is started with
// --js-flags=--expose-gc. An object counts while it can still be reached and is not closed: a lost
// context, a closed bitmap, a revoked URL, a terminated worker no longer count.

import type { Page } from 'puppeteer-core';

export const GC_ARGS = ['--js-flags=--expose-gc'];
export type Live = { contexts: number; bitmaps: number; audioBuffers: number; urls: number; listeners: number; workers: number };

/** the counting, run in the page before anything else */
export function installLiveObjects() {
  const w = window as any;
  if (w.__live) return;
  const contexts: WeakRef<any>[] = [], bitmaps: WeakRef<ImageBitmap>[] = [], buffers: WeakRef<AudioBuffer>[] = [], workers: { ref: WeakRef<Worker>; ended: boolean }[] = [];
  const urls = new Set<string>(), listeners = new Map<string, number>();
  const keep = <T extends object>(list: WeakRef<T>[], x: T) => { if (x && typeof x === 'object') list.push(new WeakRef(x)); return x; };
  for (const C of [HTMLCanvasElement.prototype, typeof OffscreenCanvas !== 'undefined' ? OffscreenCanvas.prototype : null] as any[]) {
    if (!C) continue;
    const f = C.getContext;
    C.getContext = function (kind: string, ...a: any[]) { const ctx = f.call(this, kind, ...a); if (ctx && /webgl/.test(kind) && !contexts.some((r) => r.deref() === ctx)) keep(contexts, ctx); return ctx; };
  }
  const make = w.createImageBitmap;
  w.createImageBitmap = (...a: any[]) => make.apply(w, a).then((b: ImageBitmap) => keep(bitmaps, b));
  const A = BaseAudioContext.prototype as any;
  const createBuffer = A.createBuffer;
  A.createBuffer = function (...a: any[]) { return keep(buffers, createBuffer.apply(this, a)); };
  const decode = A.decodeAudioData;
  A.decodeAudioData = function (...a: any[]) { return decode.apply(this, a).then((b: AudioBuffer) => keep(buffers, b)); };
  // a proxy, not a subclass: what the page checks with instanceof still holds
  w.AudioBuffer = new Proxy(w.AudioBuffer, { construct: (T, a) => keep(buffers, Reflect.construct(T, a)) });
  const create = URL.createObjectURL, revoke = URL.revokeObjectURL;
  URL.createObjectURL = (o: Blob | MediaSource) => { const u = create(o); urls.add(u); return u; };
  URL.revokeObjectURL = (u: string) => { urls.delete(u); revoke(u); };
  // listeners on what lives as long as the page: the window, the document, the screen
  const lasting = () => [window, document, window.visualViewport, screen].filter(Boolean) as EventTarget[];
  const ids = new WeakMap<object, number>(); let next = 0;
  const id = (o: object) => { if (!ids.has(o)) ids.set(o, ++next); return ids.get(o); };
  const keyOf = (t: EventTarget, type: string, fn: unknown, o: unknown) => `${lasting().indexOf(t)} ${type} ${fn && typeof fn === 'object' || typeof fn === 'function' ? id(fn as object) : fn} ${typeof o === 'boolean' ? o : !!(o as any)?.capture}`;
  const add = EventTarget.prototype.addEventListener, remove = EventTarget.prototype.removeEventListener;
  EventTarget.prototype.addEventListener = function (type: string, fn: any, o?: any) {
    if (fn && lasting().includes(this)) {
      const k = keyOf(this, type, fn, o);
      if (!listeners.has(k)) {
        listeners.set(k, 1);
        // once, or a signal that aborts: it goes away on its own
        if (typeof o === 'object' && o?.once) { const off = () => listeners.delete(k); add.call(this, type, off, { once: true }); }
        if (typeof o === 'object' && o?.signal) o.signal.addEventListener('abort', () => listeners.delete(k), { once: true });
      }
    }
    return add.call(this, type, fn, o);
  };
  EventTarget.prototype.removeEventListener = function (type: string, fn: any, o?: any) {
    if (fn && lasting().includes(this)) listeners.delete(keyOf(this, type, fn, o));
    return remove.call(this, type, fn, o);
  };
  w.Worker = new Proxy(w.Worker, { construct: (T, a) => {
    const worker = Reflect.construct(T, a) as Worker, me = { ref: new WeakRef(worker), ended: false };
    workers.push(me);
    const end = worker.terminate.bind(worker);
    worker.terminate = () => { me.ended = true; end(); };
    return worker;
  } });
  w.__live = () => ({
    contexts: contexts.filter((r) => { const c = r.deref(); return c && !c.isContextLost(); }).length,
    bitmaps: bitmaps.filter((r) => { const b = r.deref(); return b && b.width > 0; }).length,
    audioBuffers: buffers.filter((r) => r.deref()).length,
    urls: urls.size,
    listeners: listeners.size,
    workers: workers.filter((x) => !x.ended && x.ref.deref()).length,
  });
}

/** what is alive now, after the garbage is collected (twice, with a pause: finalizers and promises settle) */
export async function liveObjects(page: Page): Promise<Live> {
  return page.evaluate(async () => {
    const w = window as any;
    for (let i = 0; i < 3; i++) { w.gc?.(); await new Promise((r) => setTimeout(r, 100)); }
    return w.__live() as Live;
  });
}

/** the counts that grew between two readings */
export const grew = (before: Live, after: Live) => (Object.keys(before) as (keyof Live)[]).filter((k) => after[k] > before[k]).map((k) => `${k}: ${before[k]} → ${after[k]}`);
