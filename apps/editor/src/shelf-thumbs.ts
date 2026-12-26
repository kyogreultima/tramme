// The library's thumbnails (plan F1.2), drawn by the engine: each entry applied to a small sample film
// (a picture of circles and a word for an effect or a look, two shots for a transition, nothing for a
// layer or a title), drawn at six instants; the ones that move keep their frames to play on hover, the
// still ones keep one. A sound shows its waveform. 320 × 180, WebP, made on demand, one at a time when
// nothing plays, and kept in the browser's cache under the app's version (a new version draws them again).

import { applyOps, isTransition, motionSettings, staticValue, type Layer, type MotionKind, type MotionRole, type Registry, type TrammeDoc } from '@tramme/core';
import { STAGGER } from './motion-tool.ts';
import { Renderer } from '@tramme/render';
import { canvas as soundCanvas, caption, drawWave, INK } from './sound-pictures.ts';
import { sampleInput, shelfOps, type ShelfEntry } from './shelf.ts';
import { cutFraction, outgoingOf } from './transitions.ts';

export const THUMB_W = 320, THUMB_H = 180;
/** a layer alone is drawn in a film of this size, then framed on what it draws */
const LAYER_W = 1280, LAYER_H = 720;
/** the instants drawn, in the sample film's 3 seconds */
const TIMES = [0.4, 0.8, 1.2, 1.6, 2.0, 2.4];
/** a transition is drawn around its cut */
const CUT = 1.5, AROUND = [1.25, 1.35, 1.45, 1.55, 1.65, 1.75];

/** blank: a layer that draws nothing until given something (a target, data, code): its tile shows its icon over the frame */
export interface Thumb { frames: Blob[]; moving: boolean; blank?: boolean }

/** the sample film: dark, 3 s; `subject`: circles and a word, all selected (what an effect or a look acts on); `cut`: two shots cut at 1.5 s, the second selected; `scenes`: the same cut between two scenes, a disc of one name in both (what a morph carries) */
export function sampleFilm(kind: 'empty' | 'subject' | 'cut' | 'scenes' | 'picture' | 'captions', width = THUMB_W, height = THUMB_H): { doc: TrammeDoc; selection: string[] } {
  const doc: TrammeDoc = {
    schema: 'tramme/1', meta: { title: 'Thumbnail' }, tokens: {}, assets: {}, root: 'main',
    compositions: { main: { name: 'Thumbnail', width, height, fps: 30, duration: 3, background: BACKGROUND, layers: {}, order: [] } },
  } as TrammeDoc;
  const c = doc.compositions.main;
  if (kind === 'subject') {
    const dot = (id: string, x: number, y: number, r: number, fill: string) => { c.layers[id] = { type: 'shape.ellipse', name: id, transform: { position: [x, y] }, props: { size: [r, r], fill } }; c.order.push(id); };
    dot('teal', 120, 92, 120, '#2EC4B6'); dot('pink', 196, 82, 104, '#FF4F79'); dot('sun', 160, 128, 70, '#FFC857');
    c.layers.word = { type: 'text', name: 'word', transform: { position: [160, 92] }, props: { text: 'Aa', size: 64, color: '#F4F5F7', align: 'center' } };
    c.order.push('word');
    return { doc, selection: [...c.order] };
  }
  if (kind === 'cut') {
    for (const [id, fill, t0, t1] of [['a', '#5B8CFF', 0, CUT], ['b', '#FFC857', CUT, 3]] as const) {
      c.layers[id] = { type: 'shape.rect', name: id, in: t0, out: t1, transform: { position: [160, 90] }, props: { size: [THUMB_W, THUMB_H], fill } };
      c.layers[`${id}-word`] = { type: 'text', name: `${id}-word`, in: t0, out: t1, transform: { position: [160, 92] }, props: { text: id.toUpperCase(), size: 72, color: '#161b22', align: 'center' } };
      c.order.push(id, `${id}-word`);
    }
    return { doc, selection: ['b'] };
  }
  if (kind === 'scenes') {
    for (const [id, bg, fill, x, r, t0, t1] of [['a', '#5B8CFF', '#FFC857', 90, 70, 0, CUT], ['b', '#14213D', '#FF4F79', 220, 120, CUT, 3]] as const) {
      doc.compositions[`scene-${id}`] = { name: id.toUpperCase(), width, height, fps: 30, duration: 3, background: bg, order: ['disc'], layers: { disc: { type: 'shape.ellipse', name: 'Disc', transform: { position: [x, height / 2] }, props: { size: [r, r], fill } } } };
      // the second starts a little into its scene: the room a transition takes before the cut
      c.layers[id] = { type: 'comp', name: id.toUpperCase(), in: t0, out: t1, transform: { position: [width / 2, height / 2] }, props: { comp: `scene-${id}`, start: t0 ? 0.5 : 0 } };
      c.order.push(id);
    }
    return { doc, selection: ['b'] };
  }
  // a shot filling the frame, chosen: what a camera move moves (plan F14.1)
  if (kind === 'picture') {
    const view = `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 320 180"><rect width="320" height="180" fill="#5B8CFF"/><circle cx="236" cy="54" r="22" fill="#FFC857"/><path d="M0 130 L70 80 L130 120 L200 70 L320 130 L320 180 L0 180 Z" fill="#2EC4B6"/><path d="M0 150 L90 118 L180 150 L260 126 L320 150 L320 180 L0 180 Z" fill="#14213D"/></svg>`)}`;
    doc.assets = { shot: { type: 'image', name: 'Shot', src: view } } as TrammeDoc['assets'];
    c.layers.shot = { type: 'image', name: 'Shot', transform: { position: [width / 2, height / 2] }, props: { image: 'shot', size: [width, height], fit: 'cover' } };
    c.order.push('shot');
    return { doc, selection: ['shot'] };
  }
  // what a recipe reads in a project, so its thumbnail shows it: two pictures (a logo, two shots) and a few words said
  const svg = (fill: string) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="${fill}"/><circle cx="80" cy="45" r="26" fill="#F4F5F7"/></svg>`)}`;
  doc.assets = {
    'pic-a': { type: 'image', name: 'Tramme', src: svg('#5B8CFF') },
    'pic-b': { type: 'image', name: 'Tramme', src: svg('#2EC4B6') },
    words: { type: 'json', name: 'Words', src: `data:application/json,${encodeURIComponent(JSON.stringify({ words: [['Une', 0.3, 0.6], ['image', 0.6, 1.0], ['vaut', 1.0, 1.3], ['mille', 1.3, 1.7], ['mots', 1.7, 2.4]].map(([w, s, e]) => ({ w, s, e })) }))}` },
  } as TrammeDoc['assets'];
  // a real sentence said, in captions, chosen: what a caption style is shown on (plan F8)
  if (kind === 'captions') {
    c.layers.captions = { type: 'captions', name: 'Captions', transform: { position: [width / 2, Math.round(height * 0.62)] }, props: { transcript: 'words', size: 30, width: Math.round(width * 0.86), maxWords: 3 } };
    c.order.push('captions');
    return { doc, selection: ['captions'] };
  }
  return { doc, selection: [] };
}

/**
 * The person's own pictures an entry is shown on: a colour look on the chosen video or image layer, at the
 * playhead (plan F9.2, `kind` look); a transition on the two shots of the chosen clip's cut, around it (plan G3,
 * `kind` cut, `time` the cut)
 */
export interface LookSubject { key: string; doc: TrammeDoc; layer: string; time: number; kind?: 'look' | 'cut' }

/**
 * The chosen video or image layer as a film of its own: the layer alone, as it is (its timing, its own
 * corrections), in a frame of the composition's size, with the files it reads; null when none is chosen.
 * Its key changes with the layer, its file, its effects and the playhead (to a tenth of a second).
 */
export function lookSubject(doc: TrammeDoc, compId: string, selection: readonly string[], time: number): LookSubject | null {
  const c = doc.compositions[compId], id = selection.find((x) => c?.layers[x] && (c.layers[x].type === 'video' || c.layers[x].type === 'image'));
  if (!c || !id) return null;
  const layer = c.layers[id], p = (layer.props ?? {}) as { image?: string; video?: string }, asset = p.image ?? p.video ?? '';
  const t = Math.round(time * 10) / 10;
  const used = Object.fromEntries(Object.entries(doc.assets).filter(([k]) => JSON.stringify(layer).includes(JSON.stringify(k))));
  const film: TrammeDoc = {
    schema: 'tramme/1', meta: { title: 'Thumbnail' }, tokens: doc.tokens ?? {}, assets: used, root: 'main',
    compositions: { main: { name: 'Thumbnail', width: c.width, height: c.height, fps: c.fps, duration: Math.max(c.duration, t + 0.5), background: BACKGROUND, layers: { [id]: structuredClone(layer) }, order: [id] } },
  } as TrammeDoc;
  const print = hashText(JSON.stringify([layer, used]));
  return { key: `${id}:${asset}:${print}:${t}`, doc: film, layer: id, time: t };
}

/**
 * The chosen clip's cut as a film of its own (plan G3): the outgoing shot and the chosen one, at the root of the
 * composition, as they are (their timing, their own corrections) but without the transition the cut may carry,
 * in a frame of the composition's size, with the files they read; null when the chosen clip has no cut before it
 * (or sits in a group). Its key changes with either shot and their files; `time` is the cut.
 */
export function cutSubject(doc: TrammeDoc, compId: string, selection: readonly string[], fps?: number): LookSubject | null {
  const c = doc.compositions[compId], id = selection.length === 1 ? selection[0] : undefined;
  const from = id && c?.order.includes(id) ? outgoingOf(doc, compId, id) : null;
  if (!c || !id || !from || !c.order.includes(from)) return null;
  // a shot and everything it holds (a group's children)
  const layers: Record<string, Layer> = {};
  const take = (x: string) => { const l = c.layers[x]; if (!l || layers[x]) return; layers[x] = structuredClone(l); for (const k of l.children ?? []) take(k); };
  take(from); take(id);
  const had = (layers[id].effects ?? []).find((e) => isTransition(e)), d = Number(staticValue(had?.props?.duration)) || 0;
  layers[id].effects = (layers[id].effects ?? []).filter((e) => e !== had);
  const tin = c.layers[id].in ?? 0, oout = c.layers[from].out ?? c.duration;
  const time = Math.round((had ? tin + d * cutFraction(had) : (tin + Math.max(tin, oout)) / 2) * (fps ?? c.fps)) / (fps ?? c.fps);
  const text = JSON.stringify(layers), used = Object.fromEntries(Object.entries(doc.assets).filter(([k]) => text.includes(JSON.stringify(k))));
  const film: TrammeDoc = {
    schema: 'tramme/1', meta: { title: 'Thumbnail' }, tokens: doc.tokens ?? {}, assets: used, root: 'main',
    compositions: { main: { name: 'Thumbnail', width: c.width, height: c.height, fps: c.fps, duration: Math.max(c.duration, time + 1), background: c.background ?? BACKGROUND, layers, order: [from, id] } },
  } as TrammeDoc;
  return { key: `cut:${id}:${hashText(JSON.stringify([layers, used, time]))}`, doc: film, layer: id, time, kind: 'cut' };
}

/** the id a thumbnail is kept under: a colour look's is its own on the person's picture, a transition's its own on the cut */
export const thumbId = (e: ShelfEntry, on: LookSubject | null) => (on && ((on.kind !== 'cut' && e.category === 'colours' && e.action.kind === 'stack') || (on.kind === 'cut' && e.category === 'transitions' && e.action.kind === 'transition')) ? `${e.id}@${on.key}` : e.id);

/** the film a thumbnail is drawn from and the instants it is drawn at; null: the entry shows no picture (a sound) or does nothing here */
export async function thumbFilm(e: ShelfEntry, reg: Registry, on: LookSubject | null = null): Promise<{ doc: TrammeDoc; times: number[] } | null> {
  if (e.category === 'sounds') return null;
  const a = e.action;
  // a colour look on the person's own picture, at the playhead
  if (on && thumbId(e, on) !== e.id) {
    const r = await shelfOps(e, { doc: on.doc, compId: on.doc.root, selection: [on.layer], time: on.time, reg });
    // a cut whose shots have no handle left for it is shown on the sample shots
    if (!('needs' in r)) return { doc: applyOps(on.doc, r.ops).doc, times: on.kind === 'cut' ? AROUND.map((x) => on.time + x - CUT) : [on.time] };
    if (on.kind !== 'cut') return null;
  }
  const cut = e.category === 'transitions';
  const morph = a.kind === 'transition' && typeof a.transition !== 'string' && a.transition.effect === 'fx.morph';
  const kind = a.kind === 'stack' || a.kind === 'motion' || a.kind === 'style' || a.kind === 'textAnimation' ? 'subject' : morph ? 'scenes' : cut ? 'cut' : a.kind === 'tool' && a.tool === 'camera-move' ? 'picture' : a.kind === 'tool' && a.tool === 'text-style' ? 'subject' : a.kind === 'tool' && a.tool === 'caption-style' ? 'captions' : 'empty';
  // a layer alone is drawn large, then framed on what it draws (drawThumb)
  const { doc, selection } = a.kind === 'layer' || a.kind === 'tree' ? sampleFilm(kind, LAYER_W, LAYER_H) : sampleFilm(kind);
  const r = await shelfOps(e, { doc, compId: doc.root, selection, time: cut ? CUT : kind === 'empty' ? 0.3 : 0, reg }, { ...sampleInput(e), ...(a.kind === 'tool' && a.tool === 'captions' ? { transcript: 'words' } : {}) });
  if ('needs' in r) return null;
  let film = applyOps(doc, r.ops).doc;
  // a kit changes the colours, the curves and the type: shown on a kinetic title, which follows them
  if (a.kind === 'tool' && a.tool === 'kit' && reg.hasTool('kinetic-title')) {
    const t = await reg.tool('kinetic-title').tool.run({ text: 'Tramme en mouvement', at: 0.2 }, { doc: film, compId: film.root, time: 0.2, selection: [], registry: reg } as never) as { ops?: [] };
    film = applyOps(film, t?.ops ?? []).doc;
  }
  return { doc: film, times: cut ? AROUND : a.kind === 'motion' ? motionTimes(a.role, a.motion, selection.length) : TIMES };
}

/** six instants over an animation's time on the sample film (3 s): an entrance from the start, an exit up to the end, a loop over its cycles */
function motionTimes(role: MotionRole, kind: MotionKind, layers: number): number[] {
  if (role === 'loop') return TIMES;
  const s = motionSettings(kind), d = (kind === 'slam' ? 4 / 30 : s.duration) + STAGGER * Math.max(0, layers - 1);
  const from = role === 'in' ? 0.02 : Math.max(0, 3 - d - 0.02), to = role === 'in' ? Math.min(2.9, d + 0.02) : 2.98;
  return Array.from({ length: 6 }, (_, i) => from + ((to - from) * i) / 5);
}

/** a thumbnail drawn by the engine: the film's instants, kept whole when they differ, one when they do not */
export async function drawThumb(e: ShelfEntry, reg: Registry, base: string, on: LookSubject | null = null): Promise<Thumb | null> {
  if (e.category === 'sounds') return null;
  const film = await thumbFilm(e, reg, on);
  if (!film) return null;
  const c = document.createElement('canvas');
  const r = await Renderer.open(film.doc, reg, base, c, { compId: film.doc.root });
  try {
    // every instant drawn first: a layer alone is framed on what all of them show
    const shots: ImageBitmap[] = [];
    for (const t of film.times) { await r.renderComplete(t); r.render(t); shots.push(await createImageBitmap(c)); }
    const crop = e.action.kind === 'layer' || e.action.kind === 'tree' ? frameOn(shots) : { x: 0, y: 0, w: c.width, h: c.height };
    const blank = !crop;
    const frames: Blob[] = [], prints: string[] = [];
    for (const shot of shots) {
      const copy = new OffscreenCanvas(THUMB_W, THUMB_H), g = copy.getContext('2d')!;
      g.fillStyle = BACKGROUND; g.fillRect(0, 0, THUMB_W, THUMB_H);
      const at = crop ?? { x: 0, y: 0, w: c.width, h: c.height };
      // a frame of other proportions (the person's own picture, a vertical film) is fitted whole
      const k = Math.min(THUMB_W / at.w, THUMB_H / at.h), dw = at.w * k, dh = at.h * k;
      g.drawImage(shot, at.x, at.y, at.w, at.h, (THUMB_W - dw) / 2, (THUMB_H - dh) / 2, dw, dh);
      shot.close();
      prints.push(printOf(g.getImageData(0, 0, THUMB_W, THUMB_H).data));
      frames.push(await copy.convertToBlob({ type: 'image/webp', quality: 0.82 }));
    }
    const moving = new Set(prints).size > 1;
    // a still one keeps its middle frame
    return { frames: moving ? frames : [frames[Math.floor(frames.length / 2)]], moving, ...(blank ? { blank } : {}) };
  } finally { r.dispose(true); }
}

/** a sound's thumbnail: its waveform and its name */
export async function soundThumb(title: string, samples: Float32Array): Promise<Thumb> {
  const { el, g } = soundCanvas(THUMB_W, THUMB_H);
  g.fillStyle = INK.ground; g.fillRect(0, 0, THUMB_W, THUMB_H);
  drawWave(g, samples, 12, 40, THUMB_W - 24, THUMB_H - 64);
  caption(g, title.slice(0, 34), 12, 24);
  const blob = await new Promise<Blob>((ok, no) => el.toBlob((b) => (b ? ok(b) : no(new Error('no picture'))), 'image/webp', 0.82));
  return { frames: [blob], moving: false };
}

const BACKGROUND = '#161b22';

/**
 * Where a layer alone shows in its film (null when it draws nothing): the box of the pixels that are not the background, over every
 * instant, with a margin, at the thumbnail's proportions, never closer than a quarter of the film (a dot
 * is not blown up) nor past its edges.
 */
export function frameOn(shots: ImageBitmap[]): { x: number; y: number; w: number; h: number } | null {
  const W = shots[0].width, H = shots[0].height, k = 4, sw = Math.ceil(W / k), sh = Math.ceil(H / k);
  const small = new OffscreenCanvas(sw, sh), g = small.getContext('2d', { willReadFrequently: true })!;
  let x0 = sw, y0 = sh, x1 = -1, y1 = -1;
  for (const s of shots) {
    g.clearRect(0, 0, sw, sh); g.drawImage(s, 0, 0, sw, sh);
    const d = g.getImageData(0, 0, sw, sh).data;
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
      const i = (y * sw + x) * 4;
      if (Math.abs(d[i] - 0x16) + Math.abs(d[i + 1] - 0x1b) + Math.abs(d[i + 2] - 0x22) > 30) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
  }
  // nothing drawn: no box
  if (x1 < 0) return null;
  const cx = ((x0 + x1 + 1) / 2) * k, cy = ((y0 + y1 + 1) / 2) * k;
  const aspect = THUMB_W / THUMB_H;
  let w = Math.max((x1 - x0 + 1) * k * 1.3, (y1 - y0 + 1) * k * 1.3 * aspect, W / 4);
  w = Math.min(w, W, H * aspect);
  const h = w / aspect;
  return { x: Math.min(Math.max(cx - w / 2, 0), W - w), y: Math.min(Math.max(cy - h / 2, 0), H - h), w, h };
}

/** a short print of a text: two texts alike have the same */
function hashText(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16);
}

/** a short print of a frame's pixels: two frames alike have the same */
function printOf(px: Uint8ClampedArray): string {
  let h = 2166136261;
  for (let i = 0; i < px.length; i += 4) h = Math.imul(h ^ (px[i] | (px[i + 1] << 8) | (px[i + 2] << 16)), 16777619);
  return (h >>> 0).toString(16);
}

// ── kept and made on demand ──────────────────────────────────
/** the cache of a version of the app: the older ones are let go */
async function cacheOf(version: string): Promise<Cache | null> {
  if (typeof caches === 'undefined') return null;
  const name = `tramme-shelf-${version}`;
  for (const k of await caches.keys()) if (k.startsWith('tramme-shelf-') && k !== name) void caches.delete(k);
  return caches.open(name);
}
const keyOf = (id: string, i: number) => `https://thumbs.tramme/${encodeURIComponent(id)}/${i}.webp`;

/** a thumbnail kept for this version, or null */
export async function keptThumb(version: string, id: string): Promise<Thumb | null> {
  const cache = await cacheOf(version);
  const first = await cache?.match(keyOf(id, 0));
  if (!cache || !first) return null;
  const count = Number(first.headers.get('x-frames') ?? 1), frames = [await first.blob()];
  for (let i = 1; i < count; i++) { const r = await cache.match(keyOf(id, i)); if (!r) return null; frames.push(await r.blob()); }
  return { frames, moving: count > 1 };
}

export async function keepThumb(version: string, id: string, t: Thumb) {
  const cache = await cacheOf(version);
  if (!cache) return;
  await Promise.all(t.frames.map((f, i) => cache.put(keyOf(id, i), new Response(f, { headers: { 'content-type': 'image/webp', 'x-frames': String(t.frames.length) } }))));
}

/**
 * Thumbnails asked for, made one after another when the page is free (`busy` says when it is not: a
 * film playing, an export): each is looked for in the cache first, then drawn and kept.
 */
export class ThumbQueue {
  private waiting: { id: string; make: () => Promise<Thumb | null> }[] = [];
  private running = false;
  private known = new Map<string, Thumb | null>();
  private version: string;
  private busy: () => boolean;
  private done: (id: string, t: Thumb | null) => void;
  constructor(version: string, busy: () => boolean, done: (id: string, t: Thumb | null) => void) { this.version = version; this.busy = busy; this.done = done; }

  /** a thumbnail asked for (the first asked are made first; one already known is given at once) */
  want(id: string, make: () => Promise<Thumb | null>) {
    if (this.known.has(id)) { this.done(id, this.known.get(id)!); return; }
    if (!this.waiting.some((w) => w.id === id)) this.waiting.push({ id, make });
    void this.run();
  }
  /** no longer on screen: not made for now */
  drop(id: string) { this.waiting = this.waiting.filter((w) => w.id !== id); }

  private async run() {
    if (this.running) return;
    this.running = true;
    try {
      while (this.waiting.length) {
        if (this.busy()) { await new Promise((r) => setTimeout(r, 400)); continue; }
        const { id, make } = this.waiting.shift()!;
        let t = await keptThumb(this.version, id).catch(() => null);
        if (!t) { t = await make().catch(() => null); if (t) await keepThumb(this.version, id, t).catch(() => {}); }
        this.known.set(id, t);
        this.done(id, t);
        // one at a time, the page given back between two
        await new Promise((r) => setTimeout(r, 0));
      }
    } finally { this.running = false; }
  }
}
