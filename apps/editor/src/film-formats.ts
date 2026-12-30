// A film in another format (plan S5.1): a composition of the proportions wanted, made of the film's own layers, each placed
// by what it holds on to. A layer is read over the whole film (its entrance and exit included): what fills the frame (a
// background, a picture, a glow) is scaled to cover the new frame, centred, or kept on the person it shows when the project
// knows where they are (the subjects tool, plan N4); everything else keeps its corner, its edge or the centre of the safe
// area, scaled the same for all, so nothing that fitted in the film leaves the new frame and what stood side by side still
// does; each group of layers seen together grows back as large as the new safe area allows, no larger than in the film.
// The film itself is left as it is. What still goes past the frame or its safe area, or reads too small, is listed (formatIssues).

import { Evaluator, readableSize, safeArea, sampleComposition, subjectsOn, type Composition, type Keyframe, type Prop, type Rect, type Registry, type TrammeDoc, type Vec2 } from '@tramme/core';
import { freshId } from './model.ts';
import { ratioLabel } from './publish.ts';

/** the formats a film is offered in */
export const FILM_SHAPES = [
  { id: '16:9', width: 1920, height: 1080 },
  { id: '9:16', width: 1080, height: 1920 },
  { id: '1:1', width: 1080, height: 1080 },
  { id: '4:5', width: 1080, height: 1350 },
  { id: '21:9', width: 2560, height: 1080 },
] as const;
export type FilmShape = (typeof FILM_SHAPES)[number]['id'];

/** how one layer goes from one frame to the other: p' = to + scale · (p − from), then moved by `shift` */
interface Placement { from: Vec2; to: Vec2; scale: number; shift: Vec2 }

/** a share of the frame a layer must reach both ways to be one that fills it */
const FILLS = 0.9;
/** a glow, a plate: a layer covering this share of the frame's area (and half of it each way) covers the new one too */
const COVERS = 0.6;
/** a layer seen at least this much counts where it is; shown this much, it stands where it is read */
const SEEN = 0.05, SHOWN = 0.9;

const union = (a: Rect | null, b: Rect): Rect => {
  if (!a) return { ...b };
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};

const step = (c: Composition) => Math.min(0.25, c.duration / 8);

/** what each root layer of the film does on screen: where it is at each instant it is shown, and the heads of the people its picture shows */
interface Occupied {
  /** its box over the whole film while seen at all, travel included */
  seen: Rect;
  /** its box at each instant it is fully shown (by sample), or seen when it never is */
  at: Map<number, Rect>;
  /** its box over those instants */
  box: Rect;
  head?: Rect;
}

function occupied(doc: TrammeDoc, reg: Registry, compId: string, data: (id: string) => unknown): Map<string, Occupied> {
  const c = doc.compositions[compId], ev = new Evaluator(doc, reg, { data });
  const rootOf = new Map<string, string>();
  const walk = (id: string, root: string) => { rootOf.set(id, root); for (const k of c.layers[id]?.children ?? []) walk(k, root); };
  for (const id of c.order) walk(id, id);
  const seen = new Map<string, Rect>(), shown = new Map<string, Map<number, Rect>>(), faint = new Map<string, Map<number, Rect>>(), heads = new Map<string, Rect>();
  const add = (m: Map<string, Map<number, Rect>>, id: string, i: number, b: Rect) => {
    const at = m.get(id) ?? new Map<number, Rect>();
    at.set(i, union(at.get(i) ?? null, b));
    m.set(id, at);
  };
  for (const [i, s] of sampleComposition(ev, compId, step(c)).entries()) {
    for (const p of s.layers) {
      // a layer of a nested composition is that layer's (scene-01/title belongs to the root layer scene-01)
      const root = rootOf.get(p.id.split('/')[0].split('#')[0]);
      if (!root || !p.box || p.opacity < SEEN || p.box.w <= 0 || p.box.h <= 0) continue;
      seen.set(root, union(seen.get(root) ?? null, p.box));
      add(p.opacity >= SHOWN ? shown : faint, root, i, p.box);
      for (const one of subjectsOn(p, s.t, data)) heads.set(root, union(heads.get(root) ?? null, one.head));
    }
  }
  const out = new Map<string, Occupied>();
  for (const [id, all] of seen) {
    // where it stands while fully shown (a fade's travel aside), else wherever it is seen
    const at = shown.get(id) ?? faint.get(id)!;
    let box: Rect | null = null;
    for (const b of at.values()) box = union(box, b);
    out.set(id, { seen: all, at, box: box!, ...(heads.has(id) ? { head: heads.get(id)! } : {}) });
  }
  return out;
}

/** where a box holds on to a frame: its third across and down, as a point of the rectangle given */
function anchorOf(box: Rect, safe: Rect): [number, number] {
  const third = (v: number, from: number, size: number) => (v < from + size / 3 ? 0 : v > from + (2 * size) / 3 ? 1 : 0.5);
  return [third(box.x + box.w / 2, safe.x, safe.w), third(box.y + box.h / 2, safe.y, safe.h)];
}
const at = (r: Rect, [u, v]: [number, number]): Vec2 => [r.x + u * r.w, r.y + v * r.h];
const meet = (a: Rect, b: Rect, gap = 0) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/** layers that are on screen together and touch move as one (a card and its words, a title and its line) */
interface Block { ids: string[]; box: Rect; times: Set<number>; centre: Vec2; to: Vec2; scale: number; shift: Vec2 }

/**
 * The film's blocks, each placed as one: its centre kept on its corner, edge or centre of the safe area at the scale of
 * the whole (what fitted still fits, what stood apart still does), its content as large as the new safe area allows and
 * no larger than in the film, moved back into the safe area where it fits; two blocks on screen together that the
 * growth makes meet shrink back towards the scale of the whole, where nothing met.
 */
function blocks(on: Map<string, Occupied>, ids: string[], newSafe: Rect, oldSafe: Rect, scale: number): Block[] {
  const parent = new Map(ids.map((id) => [id, id]));
  const find = (x: string): string => { while (parent.get(x) !== x) x = parent.get(x)!; return x; };
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const a = on.get(ids[i])!, b = on.get(ids[j])!;
    for (const [k, ra] of a.at) { const rb = b.at.get(k); if (rb && meet(ra, rb, 2)) { parent.set(find(ids[i]), find(ids[j])); break; } }
  }
  const byRoot = new Map<string, Block>();
  for (const id of ids) {
    const r = find(id), o = on.get(id)!, b = byRoot.get(r);
    if (b) { b.ids.push(id); b.box = union(b.box, o.box); for (const k of o.at.keys()) b.times.add(k); }
    else byRoot.set(r, { ids: [id], box: { ...o.box }, times: new Set(o.at.keys()), centre: [0, 0], to: [0, 0], scale, shift: [0, 0] });
  }
  const out = [...byRoot.values()];
  // the type no larger than in the film: the scale of the frame's short side
  const most = Math.max(scale, Math.min(newSafe.w, newSafe.h) / Math.min(oldSafe.w, oldSafe.h));
  for (const b of out) {
    b.centre = [b.box.x + b.box.w / 2, b.box.y + b.box.h / 2];
    const a = anchorOf(b.box, oldSafe), from = at(oldSafe, a), to = at(newSafe, a);
    b.to = [to[0] + scale * (b.centre[0] - from[0]), to[1] + scale * (b.centre[1] - from[1])];
    b.scale = Math.max(scale, Math.min(most, newSafe.w / Math.max(1, b.box.w), newSafe.h / Math.max(1, b.box.h)));
  }
  const boxOf = (b: Block): Rect => ({ x: b.to[0] + b.shift[0] - (b.box.w * b.scale) / 2, y: b.to[1] + b.shift[1] - (b.box.h * b.scale) / 2, w: b.box.w * b.scale, h: b.box.h * b.scale });
  /** a block moved back into the safe area where it fits; one that already went past the film's safe area keeps its place */
  const clamp = (b: Block) => {
    b.shift = [0, 0];
    const r = boxOf(b), into = (lo: number, size: number, from: number, room: number) => (size > room ? 0 : lo < from ? from - lo : lo + size > from + room ? from + room - (lo + size) : 0);
    const within = (o: number, os: number, so: number, ss: number) => Math.max(0, Math.min(o + os, so + ss) - Math.max(o, so)) / Math.max(1, os);
    if (within(b.box.x, b.box.w, oldSafe.x, oldSafe.w) > 0.98) b.shift[0] = into(r.x, r.w, newSafe.x, newSafe.w);
    if (within(b.box.y, b.box.h, oldSafe.y, oldSafe.h) > 0.98) b.shift[1] = into(r.y, r.h, newSafe.y, newSafe.h);
  };
  const together = (a: Block, b: Block) => { for (const k of a.times) if (b.times.has(k)) return true; return false; };
  for (let pass = 0; pass < 80; pass++) {
    for (const b of out) clamp(b);
    let met = false;
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      if (!together(out[i], out[j]) || !meet(boxOf(out[i]), boxOf(out[j]), 4)) continue;
      for (const b of [out[i], out[j]]) if (b.scale > scale) { b.scale = Math.max(scale, b.scale * 0.96); met = true; }
    }
    if (!met) break;
  }
  return out;
}

/** how each root layer of the film goes into a frame of W × H */
export function placements(doc: TrammeDoc, reg: Registry, compId: string, W: number, H: number, data: (id: string) => unknown = () => undefined): Map<string, Placement> {
  const c = doc.compositions[compId], on = occupied(doc, reg, compId, data);
  const oldSafe = safeArea(c.width, c.height), newSafe = safeArea(W, H);
  // one scale for all: what fitted the safe area still does, what stood apart still does
  const scale = Math.min(newSafe.w / oldSafe.w, newSafe.h / oldSafe.h);
  const cover = Math.max(W / c.width, H / c.height);
  const centre: Vec2 = [c.width / 2, c.height / 2], newCentre: Vec2 = [W / 2, H / 2];
  const out = new Map<string, Placement>(), rest: string[] = [];
  for (const id of c.order) {
    const o = on.get(id);
    // nothing seen (a sound, a layer never on screen): moved with the centre
    if (!o) { out.set(id, { from: centre, to: newCentre, scale, shift: [0, 0] }); continue; }
    const all = o.seen;
    const fills = (all.w >= FILLS * c.width && all.h >= FILLS * c.height) || (all.w * all.h >= COVERS * c.width * c.height && all.w >= 0.5 * c.width && all.h >= 0.5 * c.height);
    if (!fills) { rest.push(id); continue; }
    // the new frame covered; a person it shows kept in it, the frame still covered
    const p: Placement = { from: centre, to: newCentre, scale: cover, shift: [0, 0] };
    if (o.head) {
      const b = { x: W / 2 + cover * (all.x - centre[0]), y: H / 2 + cover * (all.y - centre[1]), w: all.w * cover, h: all.h * cover };
      const hc: Vec2 = [W / 2 + cover * (o.head.x + o.head.w / 2 - centre[0]), H / 2 + cover * (o.head.y + o.head.h / 2 - centre[1])];
      const clamp = (want: number, lo: number, hi: number) => (lo > hi ? 0 : Math.min(hi, Math.max(lo, want)));
      p.shift = [clamp(W / 2 - hc[0], W - (b.x + b.w), -b.x), clamp(H / 2 - hc[1], H - (b.y + b.h), -b.y)];
    }
    out.set(id, p);
  }
  for (const b of blocks(on, rest, newSafe, oldSafe, scale)) for (const id of b.ids) out.set(id, { from: b.centre, to: [b.to[0] + b.shift[0], b.to[1] + b.shift[1]], scale: b.scale, shift: [0, 0] });
  // a layer clipped by another goes with it, so the clip still lands on it
  for (const id of c.order) {
    const clip = c.layers[id]?.clip;
    if (clip && out.has(clip)) out.set(clip, out.get(id)!);
  }
  return out;
}

const isVec = (v: unknown): v is Vec2 => Array.isArray(v) && v.length >= 2 && typeof v[0] === 'number' && typeof v[1] === 'number';

/** a point property moved by `f` (a still value, its keys and their curves' handles, or its two axes apart); an expression or a link left as it is */
function movePoint(prop: Prop<Vec2> | undefined, f: (v: Vec2) => Vec2, scale: number): Prop<Vec2> | undefined {
  const p = prop ?? [0, 0];
  if (isVec(p)) return f(p);
  if (p && typeof p === 'object') {
    if ('$k' in p) {
      return {
        ...p,
        $k: (p.$k as Keyframe<Vec2>[]).map((k) => ({
          ...k, v: isVec(k.v) ? f(k.v) : k.v,
          ...(k.bend ? { bend: { ...(k.bend.in ? { in: [k.bend.in[0] * scale, k.bend.in[1] * scale] as Vec2 } : {}), ...(k.bend.out ? { out: [k.bend.out[0] * scale, k.bend.out[1] * scale] as Vec2 } : {}) } } : {}),
        })),
      };
    }
    if ('$v' in p && isVec(p.$v)) return { ...p, $v: f(p.$v) };
    if ('$xy' in p) {
      const axis = (q: Prop<number>, i: 0 | 1): Prop<number> => {
        const g = (n: number) => { const v: Vec2 = [0, 0]; v[i] = n; return f(v)[i]; };
        if (typeof q === 'number') return g(q);
        if (q && typeof q === 'object' && '$k' in q) return { ...q, $k: (q.$k as Keyframe<number>[]).map((k) => ({ ...k, v: typeof k.v === 'number' ? g(k.v) : k.v })) };
        if (q && typeof q === 'object' && '$v' in q && typeof q.$v === 'number') return { ...q, $v: g(q.$v) };
        return q;
      };
      return { ...p, $xy: [axis(p.$xy[0], 0), axis(p.$xy[1], 1)] };
    }
  }
  return prop;
}

/** a scale property times `k` */
const timesScale = (prop: Prop<Vec2> | undefined, k: number): Prop<Vec2> | undefined => movePoint(prop ?? [1, 1], (v) => [v[0] * k, v[1] * k], 1);

/** the film as a composition of W × H, its layers placed (see the top of this file); none of the film's own values changed */
export function formatComposition(doc: TrammeDoc, reg: Registry, compId: string, W: number, H: number, data?: (id: string) => unknown): Composition {
  const c = doc.compositions[compId], placed = placements(doc, reg, compId, W, H, data);
  const layers = structuredClone(c.layers);
  for (const id of c.order) {
    const p = placed.get(id), L = layers[id];
    if (!p || !L) continue;
    const move = (v: Vec2): Vec2 => [p.to[0] + p.scale * (v[0] - p.from[0]) + p.shift[0], p.to[1] + p.scale * (v[1] - p.from[1]) + p.shift[1]];
    L.transform = { ...(L.transform ?? {}), position: movePoint(L.transform?.position, move, p.scale), scale: timesScale(L.transform?.scale, p.scale) };
  }
  const { guides: _guides, layoutGrid: _grid, ...rest } = structuredClone(c);
  return { ...rest, width: W, height: H, layers };
}

/** a new composition "<film> · 9:16" beside the film, linked to it (plan S5.2): the operation that adds it, and its id */
export function formatOps(doc: TrammeDoc, reg: Registry, compId: string, W: number, H: number, data?: (id: string) => unknown) {
  const c = doc.compositions[compId], label = FILM_SHAPES.find((x) => x.width === W && x.height === H)?.id ?? ratioLabel(W, H);
  const id = freshId(doc.compositions, `${compId}-${label.replace(/[^0-9a-z]+/gi, 'x')}`);
  // linked to the film, or to the film a format is of (plan S5.2)
  const head = c.linked && doc.compositions[c.linked] ? c.linked : compId;
  const value = { ...formatComposition(doc, reg, compId, W, H, data), name: `${doc.compositions[head].name} · ${label}`, linked: head };
  return { ops: [{ op: 'add' as const, path: `/compositions/${id}`, value }], compId: id };
}

/** what goes past a format: a text out of the frame (cut) or of its safe area, a text too small to read on a phone, a person's head out of the frame */
export interface FormatIssue { kind: 'text-cut' | 'text-unsafe' | 'text-small' | 'face-out'; layer: string; t: number }

export function formatIssues(doc: TrammeDoc, reg: Registry, compId: string, data: (id: string) => unknown = () => undefined): FormatIssue[] {
  const c = doc.compositions[compId], ev = new Evaluator(doc, reg, { data }), safe = safeArea(c.width, c.height), small = readableSize(c.width, c.height);
  const seen = new Map<string, FormatIssue>();
  const inside = (b: Rect, r: Rect, slack = 1) => b.x >= r.x - slack && b.y >= r.y - slack && b.x + b.w <= r.x + r.w + slack && b.y + b.h <= r.y + r.h + slack;
  const frame = { x: 0, y: 0, w: c.width, h: c.height };
  for (const s of sampleComposition(ev, compId, step(c))) {
    for (const p of s.layers) {
      if (!p.box || p.opacity < 0.5) continue;
      const add = (kind: FormatIssue['kind']) => { const k = `${kind}|${p.id}`; if (!seen.has(k)) seen.set(k, { kind, layer: p.id, t: s.t }); };
      if (p.text?.trim()) {
        if (!inside(p.box, frame)) add('text-cut');
        else if (!inside(p.box, safe, Math.max(2, c.height * 0.005))) add('text-unsafe');
        if (p.textSize !== undefined && p.textSize < small) add('text-small');
      }
      for (const one of subjectsOn(p, s.t, data)) if (!inside(one.head, frame)) add('face-out');
    }
  }
  return [...seen.values()];
}

/** the format of this size the film already has (itself, or one linked to it), if any */
export function formatOfSize(doc: TrammeDoc, compId: string, W: number, H: number): string | null {
  const head = doc.compositions[compId]?.linked ?? compId;
  const all = [head, ...Object.entries(doc.compositions).filter(([, x]) => x.linked === head).map(([id]) => id)];
  return all.find((id) => doc.compositions[id]?.width === W && doc.compositions[id]?.height === H) ?? null;
}
