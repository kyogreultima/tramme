import { describe, expect, it } from 'vitest';
import { interpolate, paintAssetOf, validate, withPaintAssets, type Paint } from '../src/index.ts';
import { builtinRegistry } from '../../nodes/src/index.ts';

describe('a pattern (plan J9.3)', () => {
  const a: Paint = { type: 'pattern', asset: 'pic', scale: 1, offset: [0, 0] };
  const b: Paint = { type: 'pattern', asset: 'pic', scale: 2, offset: [40, 20], repeat: 'across' };
  it('moves and grows between two keys of one image', () => {
    expect(interpolate('paint', a, b, 0.5)).toMatchObject({ type: 'pattern', asset: 'pic', scale: 1.5, offset: [20, 10] });
  });
  it('is a valid fill naming one of the project\'s images', () => {
    const doc = (fill: unknown) => ({ schema: 'tramme/1', meta: { title: 'd' }, tokens: {}, assets: { pic: { type: 'image', src: 'p.png' }, snd: { type: 'audio', src: 'a.wav' } }, root: 'm', compositions: { m: { name: 'm', width: 10, height: 10, fps: 10, duration: 1, order: ['s'], layers: { s: { type: 'shape.rect', props: { fill } } } } } });
    expect(validate(doc(b), builtinRegistry()).filter((x) => x.message.includes('pattern'))).toEqual([]);
    expect(validate(doc({ ...a, asset: 'snd' }), builtinRegistry()).some((x) => x.message.includes('pattern: asset of type image'))).toBe(true);
    expect(validate(doc({ ...a, repeat: 'sideways' }), builtinRegistry()).some((x) => x.message.includes('pattern: repeat'))).toBe(true);
  });
  it('finds its image only while a layer is drawn', () => {
    expect(paintAssetOf('pic')).toBeNull();
    expect(withPaintAssets((id) => (id === 'pic' ? 'IMAGE' : null), () => paintAssetOf('pic'))).toBe('IMAGE');
    expect(paintAssetOf('pic')).toBeNull();
  });
});
