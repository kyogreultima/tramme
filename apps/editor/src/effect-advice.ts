// When an effect is heavy for nothing (plan H16): a large spread on a plain colour that fills the frame (the blur
// shows nowhere), or a layer read at other moments when it does not move (the copies are the layer itself).

import { effectCost, HEAVY_EFFECT, type Composition, type EffectType, type Layer, type Registry } from '@tramme/core';
import { m } from './i18n/index.ts';

/** what an effect costs on this layer: heavy or not, and the advice when it costs for nothing (an i18n key) */
export function effectAdvice(reg: Registry, comp: Composition, layer: Layer, fx: { type: string; props?: Record<string, unknown> }): { heavy: boolean; advice: string | null } {
  if (!reg.hasEffect(fx.type)) return { heavy: false, advice: null };
  const type: EffectType = reg.effect(fx.type), props = { ...defaults(type), ...(fx.props ?? {}) };
  const heavy = effectCost(type, props) >= HEAVY_EFFECT;
  let reach = 0;
  try { reach = type.canvas2d?.reach?.(props as never, 1) ?? 0; } catch { reach = 0; }
  if (Number.isFinite(reach) && reach >= 20 && flatAndFull(layer, comp)) return { heavy, advice: m('inspector.adviceFlat') };
  if (type.frames && still(layer)) return { heavy, advice: m('inspector.adviceStill') };
  return { heavy, advice: null };
}

const defaults = (type: EffectType) => Object.fromEntries(Object.entries(type.props).map(([k, d]) => [k, d.default]));

/** a rectangle of one plain colour, with no outline, that covers the whole frame and does not move */
function flatAndFull(layer: Layer, comp: Composition): boolean {
  if (layer.type !== 'shape.rect' && layer.type !== 'solid') return false;
  const p = layer.props ?? {};
  if (typeof p.fill !== 'string' && layer.type === 'shape.rect') return false;
  if (p.stroke && typeof p.stroke === 'string' && Number(p.strokeWidth ?? 0) > 0) return false;
  if (!still(layer)) return false;
  if (layer.type === 'solid') return true;
  const size = p.size as [number, number] | undefined, pos = (layer.transform?.position as [number, number] | undefined) ?? [0, 0];
  const scale = (layer.transform?.scale as [number, number] | undefined) ?? [1, 1], turned = Number(layer.transform?.rotation ?? 0) !== 0;
  if (!Array.isArray(size) || turned) return false;
  const hw = (size[0] * scale[0]) / 2, hh = (size[1] * scale[1]) / 2;
  return pos[0] - hw <= 0 && pos[0] + hw >= comp.width && pos[1] - hh <= 0 && pos[1] + hh >= comp.height;
}

/** nothing of the layer changes with time: no keys, no modifiers or expressions, and nothing that plays by itself */
function still(layer: Layer): boolean {
  if (['video', 'sequence', 'comp', 'particles', 'shader', 'webscene', 'code', 'cloth', 'rope', 'flock'].includes(layer.type) || layer.type.startsWith('gen.')) return false;
  const moving = /"\$(k|mod|expr)"/;
  return !moving.test(JSON.stringify(layer.transform ?? {})) && !moving.test(JSON.stringify(layer.props ?? {}));
}
