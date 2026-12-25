// The finishing effects of a frame as the compositor's passes: plain data, no graphics card here,
// so the sandbox's renderer and its tests read them without the compositor.

import type { EffectType, PropSchema } from '@tramme/core';

/** a finishing effect's pass: `starts` its first (its input is uSource for its passes) */
export interface FinishPass { code: string; schema: PropSchema; props: Record<string, unknown>; starts?: boolean }

/** the GLSL finishing effects of a frame, as the compositor's passes (an effect in several passes gives each) */
export function finishPasses(registry: { hasEffect(type: string): boolean; effect(type: string): EffectType }, effects: { type: string; props: Record<string, unknown> }[]): FinishPass[] {
  return effects.flatMap((e) => {
    const type = registry.hasEffect(e.type) ? registry.effect(e.type) : null;
    if (type?.stage !== 'finish' || !type.gl) return [];
    const code = typeof type.gl.code === 'function' ? type.gl.code(e.props) : type.gl.code;
    const passes = type.gl.passes?.length ? type.gl.passes : code ? [{ code }] : [];
    return passes.map((p, i) => ({ code: p.code, schema: type.props, props: e.props, starts: i === 0 }));
  });
}

