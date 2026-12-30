// Pictures of the film drawn away from the preview, on a renderer of their
// own: the assistant's stills (render_still, the contact sheets) and the
// studio's storyboard, whose frames are drawn one at a time in the
// background while nothing plays, the last ones shown while new ones draw.

import { effect, signal } from '@preact/signals';
import type { TrammeDoc } from '@tramme/core';
import { Renderer } from '@tramme/render';
import { editorRegistry } from './vocabulary.ts';
import { attachIsolated, pluginHost, pluginToolHost } from './plugins/index.ts';
import { ensureDeclared, ensureSandboxDoc, moduleItemsOf, renderSandboxFrame } from './plugins/sandbox-draw.ts';
import { prefs } from './settings.ts';
import { sandboxedDoc } from './installed.ts';
import { S } from './state.ts';
import { withSceneCapture } from './webscene-snapshot.ts';
import { editorRenderer } from './render-options.ts';

/** a renderer of its own (never the preview's) and the stills it draws */
export class Stills {
  private renderer: Renderer | null = null;
  private canvas = document.createElement('canvas');
  private doc: TrammeDoc | null = null;
  private compId = '';

  /** the renderer, on this document and composition */
  async rendererFor(doc: TrammeDoc, compId?: string): Promise<Renderer> {
    const id = compId ?? doc.root;
    const base = new URL(S.docUrl.peek(), location.href).href;
    const proxies = prefs.peek().proxies;
    if (!this.renderer) {
      // the flag: the sandbox owns the plugins' modules, the registry takes its declarations
      const sandboxed = sandboxedDoc(doc);
      if (sandboxed) await ensureDeclared(pluginHost(base), moduleItemsOf(doc, base));
      this.renderer = await Renderer.open(doc, editorRegistry(), base, this.canvas, { ...editorRenderer(sandboxed, id), proxies });
    }
    // the same version again: its simulations stay computed
    else if (doc !== this.doc || id !== this.compId || this.renderer.assets.useProxies !== proxies) {
      this.renderer.assets.useProxies = proxies;
      if (sandboxedDoc(doc)) await ensureDeclared(pluginHost(base), moduleItemsOf(doc, base));
      await this.renderer.setDoc(doc, { compId: id, trusted: true });
    }
    this.doc = doc; this.compId = id;
    // a proposal may add a plugin: its tools join as sandbox-backed entries
    if ((doc.plugins ?? []).length) await attachIsolated(this.renderer.registry, pluginHost(base), doc, (pid) => this.renderer!.assets.url(pid), undefined, (id, url) => pluginToolHost(base, id, url));
    return this.renderer;
  }

  /** the frame at t, at most `width` pixels wide, as a data URL (fitLongest gives the width for a longest side) */
  async still(doc: TrammeDoc, t: number, compId: string, width: number, quality = 0.86, format: 'image/jpeg' | 'image/png' = 'image/jpeg'): Promise<string> {
    // web scenes drawn from their own frames, not the live view's stand-in
    return withSceneCapture(S.project.peek().id, doc, () => this.drawStill(doc, t, compId, width, quality, format));
  }

  private async drawStill(doc: TrammeDoc, t: number, compId: string, width: number, quality: number, format: 'image/jpeg' | 'image/png'): Promise<string> {
    const r = await this.rendererFor(doc, compId);
    const c = doc.compositions[compId];
    const k = Math.min(1, width / c.width);
    // the flag: the picture comes from the sandbox, videos decoded here
    if (sandboxedDoc(doc)) {
      const docUrl = new URL(S.docUrl.peek(), location.href).href;
      await r.bringImages(t, compId);
      ensureSandboxDoc(pluginHost(docUrl), { doc, docUrl, loaded: (id) => { try { return r.assets.get(id); } catch { return null; } } });
      const pic = await renderSandboxFrame(pluginHost(docUrl), r, { compId, t, scale: k, width: c.width, height: c.height });
      if (pic.err || !pic.bitmap) throw new Error(pic.err ?? 'no picture from the sandbox');
      const small = document.createElement('canvas');
      small.width = Math.round(c.width * k); small.height = Math.round(c.height * k);
      try { small.getContext('2d')!.drawImage(pic.bitmap as OffscreenCanvas, 0, 0, small.width, small.height); }
      finally { (pic.bitmap as ImageBitmap).close(); }
      return small.toDataURL(format, quality);
    }
    r.setScale(k);
    await r.renderComplete(t);
    r.render(t);
    // copied right after drawing, before the WebGL canvas is presented
    const copy = document.createElement('canvas');
    copy.width = this.canvas.width; copy.height = this.canvas.height;
    copy.getContext('2d')!.drawImage(this.canvas, 0, 0);
    return copy.toDataURL(format, quality);
  }

  /**
   * The frame at t as the preview draws it while playing (its size, one
   * sub-frame, the checker behind transparency), as a picture: the prepared
   * passages (prepared.ts). Null when a video frame never came.
   */
  async picture(doc: TrammeDoc, t: number, compId: string, scale: number): Promise<ImageBitmap | null> {
    // played back as is: its web scenes drawn at the very instant
    return withSceneCapture(S.project.peek().id, doc, () => this.drawPicture(doc, t, compId, scale));
  }

  private async drawPicture(doc: TrammeDoc, t: number, compId: string, scale: number): Promise<ImageBitmap | null> {
    const r = await this.rendererFor(doc, compId);
    r.setScale(scale);
    await r.renderComplete(t, { samples: 1, checker: true });
    if (r.late) return null;
    r.render(t, { samples: 1, checker: true });
    return createImageBitmap(this.canvas);
  }

  dispose() { this.renderer?.dispose(); this.renderer = null; this.doc = null; }
}

interface Wanted { key: string; where: string; doc: TrammeDoc; compId: string; t: number }

/** the frames the storyboard asked for */
class Frames {
  private stills = new Stills();
  /** frames drawn, by version of the document (an id per document object), composition and time */
  private cache = new Map<string, string>();
  /** the last frame drawn for a composition and a time, whatever the version: shown while the new one draws */
  private last = new Map<string, string>();
  private queue: Wanted[] = [];
  private busy = false;
  private ids = new WeakMap<TrammeDoc, number>();
  private seq = 0;
  /** the version the frames follow: frames asked for an older one are dropped */
  private current: TrammeDoc | null = null;
  /** changes when frames arrive: the storyboard draws again */
  readonly tick = signal(0);
  /** width of the frames, in pixels */
  readonly width = 256;

  constructor() {
    // nothing is drawn while the film plays: the frames go on once it stops
    // drawn while nothing plays, and only once the preview has its own first picture: an opening shows the film first
    effect(() => { if (!S.playing.value && S.pictured.value) this.pump(); });
  }

  private idOf(doc: TrammeDoc) {
    let n = this.ids.get(doc);
    if (n === undefined) { n = ++this.seq; this.ids.set(doc, n); }
    return n;
  }

  /** the picture of the film at t: this version's, or the last one drawn there while it draws, or null */
  at(doc: TrammeDoc, compId: string, t: number): string | null {
    const where = `${compId}|${t.toFixed(3)}`, key = `${this.idOf(doc)}|${where}`;
    const have = this.cache.get(key);
    if (have) return have;
    if (this.current !== doc) { this.current = doc; this.queue = this.queue.filter((q) => q.doc === doc); }
    if (!this.queue.some((q) => q.key === key)) this.queue.push({ key, where, doc, compId, t });
    queueMicrotask(() => this.pump());
    return this.last.get(where) ?? null;
  }

  private async pump() {
    if (this.busy || S.playing.peek() || !S.ready.peek() || !S.pictured.peek()) return;
    this.busy = true;
    try {
      for (let w = this.queue.shift(); w; w = this.queue.shift()) {
        if (w.doc !== this.current || this.cache.has(w.key) || !w.doc.compositions[w.compId]) continue;
        let url: string;
        try { url = await this.stills.still(w.doc, w.t, w.compId, this.width, 0.78); }
        // a frame of the storyboard that cannot be drawn keeps its last picture: the engine's sentence is for the log, never over the film
        catch (e) { console.warn('storyboard frame', w.where, e); continue; }
        this.cache.set(w.key, url);
        this.last.set(w.where, url);
        // the oldest frames go first when there are many
        if (this.cache.size > 800) this.cache.delete(this.cache.keys().next().value!);
        this.tick.value++;
        if (S.playing.peek()) break;
        // one frame at a time, the page free between two: a click or a key never waits behind the storyboard
        await new Promise((done) => setTimeout(done, 0));
      }
    } finally { this.busy = false; }
  }
}

export const frames = new Frames();
