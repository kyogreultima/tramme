import { describe, expect, it } from 'vitest';
import { effectCost, HEAVY_EFFECT } from '../src/index.ts';
import { builtinRegistry } from '@tramme/nodes';

const reg = builtinRegistry();
const cost = (type: string, props: Record<string, unknown> = {}) => { const t = reg.effect(type); return effectCost(t, { ...Object.fromEntries(Object.entries(t.props).map(([k, d]) => [k, d.default])), ...props }); };

describe('what an effect costs (plan H16)', () => {
  it('counts a wide blur and many moments of the layer as heavy, a colour correction as light', () => {
    expect(cost('fx.blur', { radius: 200 })).toBeGreaterThanOrEqual(HEAVY_EFFECT);
    expect(cost('fx.blur', { radius: 4 })).toBeLessThan(HEAVY_EFFECT);
    expect(cost('fx.echo', { count: 8 })).toBeGreaterThanOrEqual(HEAVY_EFFECT);
    expect(cost('fx.slitScan')).toBeGreaterThanOrEqual(HEAVY_EFFECT);
    expect(cost('fx.levels')).toBeLessThan(HEAVY_EFFECT);
    expect(cost('fx.color')).toBeLessThan(2);
  });

  it('can be read for every built-in effect at its defaults', () => {
    for (const t of reg.listEffects()) expect(Number.isFinite(cost(t.type)), t.type).toBe(true);
  });
});
