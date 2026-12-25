// An effect as the menus add it (plan H1): with what it sets so that it shows at once (`added`), what depends on
// where its layer is (`addedAt`, from the layer's box at the playhead), and a copied effect laid again.

import { Evaluator, sampleAt, subtree, type Effect, type EffectType, type Registry, type TrammeDoc } from '@tramme/core';
import { signal } from '@preact/signals';

/** the box a layer and what it holds cover at time t, in composition pixels; null when it draws nothing there */
export function layerBoxAt(doc: TrammeDoc, compId: string, id: string, t: number, reg: Registry): { x: number; y: number; w: number; h: number } | null {
  const c = doc.compositions[compId];
  if (!c?.layers[id]) return null;
  let s;
  try { s = sampleAt(new Evaluator(doc, reg), compId, t); } catch { return null; }
  const mine = new Set([id, ...subtree(c, id)]), boxes = s.layers.filter((p) => mine.has(p.id) && p.box).map((p) => p.box!);
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
}

/** the settings an effect is added with: its `added`, and its `addedAt` on the layer's box when there is a layer */
export function addedProps(def: EffectType, at?: { doc: TrammeDoc; compId: string; id: string; t: number; reg: Registry }): Record<string, unknown> {
  const out: Record<string, unknown> = structuredClone((def.added ?? {}) as Record<string, unknown>);
  const box = def.addedAt && at ? layerBoxAt(at.doc, at.compId, at.id, at.t, at.reg) : null;
  if (box) Object.assign(out, structuredClone(def.addedAt!(box)));
  return out;
}

/** the effect copied in the inspector, to paste on another layer (or the composition) */
export const copiedEffect = signal<Effect | null>(null);
