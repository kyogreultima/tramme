import { describe, expect, it } from 'vitest';
import type { Composition, Layer } from '@tramme/core';
import { fadeCurveOf, fadeCurveOps, fadePath, overlapIn, toggleFadeOps } from '../src/fades.ts';

const layer = (props: Record<string, unknown>): Layer => ({ type: 'audio', in: 0, out: 4, props: { audio: 's', ...props } }) as Layer;

describe('a clip\'s fades in the timeline (plan M2)', () => {
  it('puts the fade of the settings, at most half the clip, or takes it away', () => {
    expect(toggleFadeOps('main', 'a', layer({}), 'in', 0.5, 4)).toEqual([{ op: 'add', path: '/compositions/main/layers/a/props/fadeIn', value: 0.5 }]);
    expect(toggleFadeOps('main', 'a', layer({}), 'out', 3, 2)[0]).toMatchObject({ path: '/compositions/main/layers/a/props/fadeOut', value: 1 });
    expect(toggleFadeOps('main', 'a', layer({ fadeIn: 0.3 }), 'in', 0.5, 4)[0]).toMatchObject({ value: 0 });
  });

  it('keeps a shape only when it is not the straight one', () => {
    expect(fadeCurveOf(layer({}))).toBe('linear');
    expect(fadeCurveOf(layer({ fadeCurve: 'odd' }))).toBe('linear');
    expect(fadeCurveOps('main', 'a', layer({}), 'log')).toEqual([{ op: 'add', path: '/compositions/main/layers/a/props/fadeCurve', value: 'log' }]);
    expect(fadeCurveOps('main', 'a', layer({ fadeCurve: 'log' }), 'log')).toEqual([]);
    expect(fadeCurveOps('main', 'a', layer({ fadeCurve: 'log' }), 'linear')).toEqual([{ op: 'remove', path: '/compositions/main/layers/a/props/fadeCurve' }]);
    expect(fadeCurveOps('main', 'a', layer({}), 'linear')).toEqual([]);
  });

  it('draws the gain from silence to full, the part taken away closed along the top', () => {
    const { area, line } = fadePath('linear', 'in', 4);
    expect(line).toBe('M0.00 100.00 L25.00 75.00 L50.00 50.00 L75.00 25.00 L100.00 0.00');
    expect(area.startsWith('M0 0 L0.00 100.00')).toBe(true);
    expect(fadePath('linear', 'out', 4).line).toBe('M0.00 0.00 L25.00 25.00 L50.00 50.00 L75.00 75.00 L100.00 100.00');
  });

  it('finds where a clip overlaps the one before it on its track', () => {
    const c = { kind: 'sequence', duration: 20, layers: {
      a: { type: 'audio', track: 'A1', in: 0, out: 6 }, b: { type: 'audio', track: 'A1', in: 5, out: 10 },
      c: { type: 'audio', track: 'A2', in: 4, out: 8 }, d: { type: 'shape.rect', track: 'A1', in: 8, out: 12 },
    } } as unknown as Composition;
    expect(overlapIn(c, 'b')).toBeCloseTo(1, 6);
    expect(overlapIn(c, 'a')).toBe(0);
    expect(overlapIn(c, 'c')).toBe(0);
    expect(overlapIn({ ...c, kind: undefined } as Composition, 'b')).toBe(0);
  });
});
