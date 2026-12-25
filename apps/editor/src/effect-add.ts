// An effect as the menus add it (plan H1): with what it sets so that it shows at once (`added`), what depends on
// where its layer is (`addedAt`, from the layer's box at the playhead), the shot's movement for one that measures
// it (`measures`), and a copied effect laid again.

import { Evaluator, pointer, sampleAt, staticValue, subtree, type Effect, type EffectType, type Op, type Registry, type TrammeDoc } from '@tramme/core';
import { signal } from '@preact/signals';
import { commit, S, toast } from './state.ts';
import { t } from './i18n/index.ts';
import { layerMotion } from './shot-motion.ts';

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

/**
 * The shot's movement measured into an effect that asks for it (EffectType.measures, a datamosh: plan H7.3), at the
 * layer's time of the effect's start; one commit, false (and a word) when the shot holds still
 */
export async function measureMotion(compId: string, layerId: string, effectId: string): Promise<boolean> {
  const doc = S.doc.peek(), reg = S.registry.peek(), base = new URL(S.docUrl.peek(), location.href).href;
  const l = doc.compositions[compId]?.layers[layerId], e = l?.effects?.find((x) => x.id === effectId);
  if (!l || !e) return false;
  const start = Number(staticValue(e.props?.start) ?? 0);
  const m = await layerMotion(doc, compId, layerId, (l.in ?? 0) + (Number.isFinite(start) ? start : 0), reg, base);
  if (!m) { toast(t('inspector.motionHolds'), 'info'); return false; }
  // the film as it is now: an effect taken off meanwhile is left alone
  const effects = S.doc.peek().compositions[compId]?.layers[layerId]?.effects ?? [], i = effects.findIndex((x) => x.id === effectId);
  if (i < 0) return false;
  const at = pointer('compositions', compId, 'layers', layerId, 'effects', String(i), 'props');
  const ops: Op[] = effects[i].props ? [] : [{ op: 'add', path: at, value: {} }];
  ops.push({ op: 'add', path: `${at}/motion`, value: m.motion }, { op: 'add', path: `${at}/zoom`, value: m.zoom });
  return commit(t('inspector.measureMotion'), ops);
}
