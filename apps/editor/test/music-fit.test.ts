import { describe, expect, it } from 'vitest';
import { applyOps, type FitPlan, type TrammeDoc } from '@tramme/core';
import { fitOps, fitTarget } from '../src/music-fit.ts';

const doc = (sequence: boolean): TrammeDoc => ({
  version: 1, meta: { title: 't' }, root: 'main', assets: { s: { type: 'audio', src: 'assets/s.wav' } },
  compositions: { main: { name: 'main', width: 100, height: 100, fps: 30, duration: 10, ...(sequence ? { kind: 'sequence', tracks: [{ id: 'A1', kind: 'audio' }] } : {}), order: ['x', 'm'], layers: {
    x: { type: 'shape.rect', props: {} },
    m: { type: 'audio', in: 1, out: 21, ...(sequence ? { track: 'A1' } : {}), props: { audio: 's', fadeIn: 0.5 } },
  } } },
} as unknown as TrammeDoc);
const plan: FitPlan = { kind: 'cut', pieces: [{ from: 0, to: 4.04 }, { from: 11.96, to: 17 }], cross: 0.08, fadeIn: 0, fadeOut: 1, removed: 8, repeats: 0 };

describe('a music laid as the pieces of its fitted version (plan M6)', () => {
  it('lays the pieces end to end from the layer\'s in point, crossed at equal power', () => {
    const d = doc(false), out = applyOps(d, fitOps(d, 'main', 'm', plan)).doc.compositions.main;
    expect(out.order).toEqual(['x', 'm', 'm-2']);
    expect(out.layers.m).toMatchObject({ in: 1, out: 5.04, props: { start: 0, fadeIn: 0.5, fadeOut: 0.08, fadeCurve: 'equalPower' } });
    expect(out.layers['m-2']).toMatchObject({ in: 4.96, out: 10, props: { start: 11.96, fadeIn: 0.08, fadeOut: 1 } });
  });

  it('leaves the joins to the track when the pieces share a sequence track', () => {
    const d = doc(true), out = applyOps(d, fitOps(d, 'main', 'm', plan)).doc.compositions.main;
    expect(out.layers.m.props!.fadeOut).toBe(0);
    expect(out.layers['m-2'].props!.fadeIn).toBe(0);
    expect(out.layers['m-2'].props!.fadeCurve).toBeUndefined();
  });

  it('fits a sound layer from where it starts to the film\'s end', () => {
    expect(fitTarget(doc(false), 'main', 'm').target).toBe(9);
    expect(() => fitTarget(doc(false), 'main', 'x')).toThrow();
  });
});
