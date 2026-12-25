import { describe, expect, it } from 'vitest';
import type { Composition, Layer } from '@tramme/core';
import { effectAdvice } from '../src/effect-advice.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();
const comp = { name: 'main', width: 1920, height: 1080, fps: 30, duration: 4, order: [], layers: {} } as unknown as Composition;
const rect = (size: [number, number], extra: Partial<Layer> = {}): Layer => ({ type: 'shape.rect', transform: { position: [960, 540] }, props: { size, fill: '#204080' }, ...extra } as Layer);

describe('an effect heavy for nothing (plan H16)', () => {
  it('says so of a wide blur on a plain colour that fills the frame, not on a smaller shape', () => {
    expect(effectAdvice(reg, comp, rect([1920, 1080]), { type: 'fx.blur', props: { radius: 200 } })).toEqual({ heavy: true, advice: 'inspector.adviceFlat' });
    expect(effectAdvice(reg, comp, rect([400, 300]), { type: 'fx.blur', props: { radius: 200 } })).toEqual({ heavy: true, advice: null });
    expect(effectAdvice(reg, comp, rect([1920, 1080]), { type: 'fx.blur', props: { radius: 2 } }).advice).toBeNull();
  });

  it('says so of moments read from a layer that does not move', () => {
    expect(effectAdvice(reg, comp, rect([400, 300]), { type: 'fx.echo', props: { count: 6 } }).advice).toBe('inspector.adviceStill');
    const moving = rect([400, 300], { transform: { position: { $k: [{ t: 0, v: [0, 0] }, { t: 1, v: [100, 0] }] } } } as Partial<Layer>);
    expect(effectAdvice(reg, comp, moving, { type: 'fx.echo', props: { count: 6 } }).advice).toBeNull();
    expect(effectAdvice(reg, comp, { type: 'video', props: {} } as Layer, { type: 'fx.trail' }).advice).toBeNull();
  });
});
