// How the two shots of a cut move at the cut, read from their own pictures (plan G11): each shot drawn alone, small,
// a few frames apart around the cut, and the pixels' flow between them (flow.ts). A push, a slide, a whip and a
// zoom then go the shots' way at their pace (the engine's `motion` and `motionZoom`).

import { isTransition, staticValue, type Layer, type Registry, type TrammeDoc } from '@tramme/core';
import { Renderer } from '@tramme/render';
import { pixelsOf, shotMotion } from './flow.ts';
import { cutTime, outgoingOf } from './transitions.ts';

/** the kinds of the built-in transition that move, and so can follow the shots */
export const MOVING_KINDS = ['push', 'slide', 'whip', 'zoom'];
/** the width the shots are read at */
const READ_W = 240;
/** the spans the flow is read over, in frames: each doubled while the shift it would show stays within the blocks' reach */
const SPANS = [1, 2, 4, 8];

/** a film of one shot alone (and what it holds), its transitions taken off, on the composition's background */
function shotFilm(doc: TrammeDoc, compId: string, id: string): TrammeDoc {
  const c = doc.compositions[compId], layers: Record<string, Layer> = {};
  const take = (x: string) => { const l = c.layers[x]; if (!l || layers[x]) return; layers[x] = structuredClone(l); for (const k of l.children ?? []) take(k); };
  take(id);
  layers[id].effects = (layers[id].effects ?? []).filter((e) => !isTransition(e));
  let root = 'shot-alone';
  while (doc.compositions[root]) root += '-';
  return { ...doc, root, compositions: { ...doc.compositions, [root]: { ...c, name: 'Shot', markers: [], order: [id], layers } } };
}

/** how one shot moves around time t: its pan (px/s) and its growth (times its size a second), or null */
async function oneShot(doc: TrammeDoc, compId: string, id: string, t: number, reg: Registry, base: string): Promise<{ vx: number; vy: number; zoom: number } | null> {
  const c = doc.compositions[compId], film = shotFilm(doc, compId, id), h = Math.max(2, Math.round((c.height * READ_W) / c.width));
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

/** whether a transition effect is the built-in one, of a kind that moves */
export function followsShots(e: { type: string; props?: Record<string, unknown> } | null | undefined): boolean {
  return !!e && e.type === 'fx.transition' && MOVING_KINDS.includes(String(staticValue(e.props?.kind as never)));
}
