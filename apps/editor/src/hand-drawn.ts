// A stroke drawn by hand (plan J3.3): where the hand-made pack is there, a shape takes its boil, the layer redrawn
// a little off every two frames, as a style offered in the shape's menu.

import { pointer, type Op, type Registry, type TrammeDoc } from '@tramme/core';
import { freshId } from './model.ts';

export const BOIL = 'fx.boil';

/** whether a layer can be drawn by hand: a shape, the pack there, not drawn so already */
export function canDrawByHand(doc: TrammeDoc, compId: string, id: string, reg: Registry): boolean {
  const l = doc.compositions[compId]?.layers[id];
  return !!l && l.type.startsWith('shape.') && reg.hasEffect(BOIL) && !(l.effects ?? []).some((e) => e.type === BOIL);
}

/** the ops that draw a shape by hand: the boil, held to the composition's own frames */
export function drawByHandOps(doc: TrammeDoc, compId: string, id: string): Op[] {
  const c = doc.compositions[compId], l = c.layers[id], effects = l.effects ?? [];
  const value = { id: freshId(Object.fromEntries(effects.map((e) => [e.id, 1])), 'boil'), type: BOIL, props: { fps: c.fps } };
  const base = pointer('compositions', compId, 'layers', id);
  return effects.length ? [{ op: 'add', path: `${base}/effects/-`, value }] : [{ op: 'add', path: `${base}/effects`, value: [value] }];
}
