// What an effect costs to draw (plan H16): a rough count in simple passes over the layer, from what its type says
// of itself — its GLSL passes, how far it spreads the picture, how many other moments of the layer it draws, whether
// it reads what is under the layer. The inspector marks the heavy ones, and the preview may draw them lighter while
// it plays; exports always draw them in full.

import type { EffectType } from './registry.ts';

/** from this cost on, an effect is heavy */
export const HEAVY_EFFECT = 6;

/** the effect's cost at these settings, in simple passes (1 a single pass that reads a pixel or two); `scale` canvas pixels per composition pixel */
export function effectCost(type: EffectType, props: Record<string, unknown>, scale = 1): number {
  let cost = type.gl ? Math.max(1, type.gl.passes?.length ?? 1) : type.canvas2d?.apply ? 1 : 0.5;
  // a spread of a few pixels is cheap; a blur of hundreds reads that many around each pixel
  try { const reach = type.canvas2d?.reach?.(props as never, scale) ?? 0; if (Number.isFinite(reach)) cost += Math.max(0, reach) / 40; } catch { /* settings it cannot read yet */ }
  // each other moment of the layer is the layer drawn once more
  try { if (type.frames) cost += 1.5 * type.frames(props as never, 1, 30).length; } catch { /* idem */ }
  if (Object.values(type.props).some((d) => d.reads === 'under')) cost += 0.5;
  return cost;
}
