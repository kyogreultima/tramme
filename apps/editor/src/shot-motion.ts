// How the two shots of a cut move at the cut, read from their own pictures (plan G11): each shot drawn alone, small,
// a few frames apart around the cut, and the pixels' flow between them (flow.ts). A push, a slide, a whip and a
// zoom then go the shots' way at their pace (the engine's `motion` and `motionZoom`).

import { applyOps, isTransition, slipOps, staticValue, type Layer, type Op, type Registry, type TrammeDoc } from '@tramme/core';
import { Renderer } from '@tramme/render';
import { pixelsOf, shotMotion } from './flow.ts';
import { cutTime, outgoingOf } from './transitions.ts';

/** the kinds of the built-in transition that move, and so can follow the shots */
export const MOVING_KINDS = ['push', 'slide', 'whip', 'zoom'];
/** the width the shots are read at */
const READ_W = 240;
/** the spans the flow is read over, in frames: each doubled while the shift it would show stays within the blocks' reach */
const SPANS = [1, 2, 4, 8];

/** a film of one shot alone (and what it holds), its transitions (and the effects `drop` names) taken off, on the composition's background */
function shotFilm(doc: TrammeDoc, compId: string, id: string, drop?: (type: string) => boolean): TrammeDoc {
  const c = doc.compositions[compId], layers: Record<string, Layer> = {};
  const take = (x: string) => { const l = c.layers[x]; if (!l || layers[x]) return; layers[x] = structuredClone(l); for (const k of l.children ?? []) take(k); };
  take(id);
  layers[id].effects = (layers[id].effects ?? []).filter((e) => !isTransition(e) && !drop?.(e.type));
  let root = 'shot-alone';
  while (doc.compositions[root]) root += '-';
  return { ...doc, root, compositions: { ...doc.compositions, [root]: { ...c, name: 'Shot', markers: [], order: [id], layers } } };
}

/** how one shot moves around time t: its pan (px/s) and its growth (times its size a second), or null */
async function oneShot(doc: TrammeDoc, compId: string, id: string, t: number, reg: Registry, base: string, drop?: (type: string) => boolean): Promise<{ vx: number; vy: number; zoom: number } | null> {
  const c = doc.compositions[compId], film = shotFilm(doc, compId, id, drop), h = Math.max(2, Math.round((c.height * READ_W) / c.width));
  const canvas = document.createElement('canvas'), r = await Renderer.open(film, reg, base, canvas, { compId: film.root, scale: READ_W / c.width });
  try {
    const at = async (x: number) => { await r.renderComplete(x); r.render(x); return pixelsOf(canvas, READ_W, h); };
    const a = await at(t);
    if (!a) return null;
    // over one frame first, then longer spans for precision, as long as the shift they would show stays within
    // what the blocks reach (beyond it they match the wrong place)
    let best: ReturnType<typeof shotMotion> = null;
    for (const n of SPANS) {
      const b = await at(t + n / c.fps), m = b ? shotMotion(a, b, n / c.fps, c.width) : null;
      if (!m) break;
      best = m;
      const shift = (Math.max(Math.abs(m.vx), Math.abs(m.vy)) * (n / c.fps)) / (c.width / 80);
      if (shift * 2 > 3) break;
    }
    return best;
  } finally { r.dispose(true); }
}

/**
 * How the two shots of the cut into `id` move at it: their pan and growth, each read on its own side of the cut
 * (the outgoing just before, the incoming just after) and taken together; null when neither says anything
 */
export async function shotsMotion(doc: TrammeDoc, compId: string, id: string, reg: Registry, base: string): Promise<{ motion: [number, number]; zoom: number } | null> {
  const c = doc.compositions[compId], from = outgoingOf(doc, compId, id);
  if (!c || !from) return null;
  const cut = cutTime(doc, compId, id), frame = 1 / c.fps;
  const span = SPANS[SPANS.length - 1] * frame;
  const a = await oneShot(doc, compId, from, Math.max(c.layers[from].in ?? 0, cut - span - frame), reg, base);
  const b = await oneShot(doc, compId, id, Math.max(c.layers[id].in ?? 0, cut), reg, base);
  const read = [a, b].filter((x): x is NonNullable<typeof x> => !!x);
  if (!read.length) return null;
  const mean = (f: (x: (typeof read)[number]) => number) => read.reduce((s, x) => s + f(x), 0) / read.length;
  return { motion: [Math.round(mean((x) => x.vx)), Math.round(mean((x) => x.vy))], zoom: Math.round(mean((x) => x.zoom) * 100) / 100 };
}

/**
 * How a layer's picture moves at composition time t (plan H7.3): its pan (px/s, rounded) and growth, read without
 * the effects that measure it (a datamosh would hold it still); null when it holds or says nothing
 */
export async function layerMotion(doc: TrammeDoc, compId: string, id: string, t: number, reg: Registry, base: string): Promise<{ motion: [number, number]; zoom: number } | null> {
  const drop = (type: string) => reg.hasEffect(type) && !!reg.effect(type).measures;
  const m = await oneShot(doc, compId, id, t, reg, base, drop);
  return m ? { motion: [Math.round(m.vx), Math.round(m.vy)], zoom: Math.round(m.zoom * 100) / 100 } : null;
}

/** the most an invisible cut slips the second shot, either way (s) */
const SLIP_REACH = 2;
/** the shifts it tries */
const SLIP_TRIES = 15;

/**
 * The invisible cut (plan G11.3): two shots filmed on the same gesture, the second's start slipped within its room
 * so that its movement just after the cut best continues the first's just before it (their pans and growths the
 * nearest). The slip's operations, how far (s of the timeline) and the movement both now share; null when the
 * first shot says nothing of its movement or the second has no room
 */
export async function matchGesture(doc: TrammeDoc, compId: string, id: string, reg: Registry, base: string, fileLength?: (asset: string) => number | undefined): Promise<{ ops: Op[]; slip: number; motion: [number, number]; zoom: number } | null> {
  const c = doc.compositions[compId], from = outgoingOf(doc, compId, id), l = c?.layers[id];
  if (!c || !from || !l) return null;
  const cut = cutTime(doc, compId, id), frame = 1 / c.fps;
  const before = await oneShot(doc, compId, from, Math.max(c.layers[from].in ?? 0, cut - SPANS[SPANS.length - 1] * frame - frame), reg, base);
  if (!before) return null;
  // its room: back to the start of its file (or scene), on to its end where it is known
  const rate = Number(staticValue((l.type === 'comp' ? l.props?.speed : l.props?.rate) as never)) || 1, start = Number(staticValue(l.props?.start as never)) || 0;
  const scene = l.type === 'comp' ? doc.compositions[String(staticValue(l.props?.comp as never) ?? '')] : undefined;
  const asset = l.type === 'video' ? String(staticValue(l.props?.video as never) ?? '') : '';
  const total = scene?.duration ?? (asset ? fileLength?.(asset) : undefined), shown = ((l.out ?? c.duration) - (l.in ?? 0)) * rate;
  const lo = Math.max(-SLIP_REACH, -start / rate), hi = Math.min(SLIP_REACH, total === undefined ? SLIP_REACH : (total - start - shown) / rate);
  if (!(hi - lo > frame)) return null;
  let best: { ops: Op[]; slip: number; m: { vx: number; vy: number; zoom: number }; score: number } | null = null;
  for (let i = 0; i < SLIP_TRIES; i++) {
    const d = Math.round((lo + ((hi - lo) * i) / (SLIP_TRIES - 1)) * c.fps) / c.fps, ops = d ? slipOps(doc, compId, id, d, fileLength) : [];
    const m = await oneShot(ops.length ? applyOps(doc, ops).doc : doc, compId, id, cut, reg, base);
    if (!m) continue;
    const score = Math.hypot(m.vx - before.vx, m.vy - before.vy) + Math.abs(m.zoom - before.zoom) * c.width;
    if (!best || score < best.score - 1e-6 || (Math.abs(score - best.score) < 1e-6 && Math.abs(d) < Math.abs(best.slip))) best = { ops, slip: d, m, score };
  }
  if (!best) return null;
  return { ops: best.ops, slip: best.slip, motion: [Math.round((before.vx + best.m.vx) / 2), Math.round((before.vy + best.m.vy) / 2)], zoom: Math.round(((before.zoom + best.m.zoom) / 2) * 100) / 100 };
}

/** whether a transition effect is the built-in one, of a kind that moves */
export function followsShots(e: { type: string; props?: Record<string, unknown> } | null | undefined): boolean {
  return !!e && e.type === 'fx.transition' && MOVING_KINDS.includes(String(staticValue(e.props?.kind as never)));
}
