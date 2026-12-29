import { describe, expect, it } from 'vitest';
import { flatBands, type Layer } from '@tramme/core';
import { bandChanged, flatOps, layerBands, listenOps, setBandsOps } from '../src/eq-edit.ts';

const layer = (props: Record<string, unknown>) => ({ type: 'audio', props: { audio: 's', ...props } }) as Layer;

describe('the equaliser panel\'s changes (plan M3)', () => {
  it('writes the bands and takes the former sliders away', () => {
    const l = layer({ eqLow: 3, eqMidFreq: 900 });
    const bands = layerBands(l);
    expect(bands[1].gain).toBe(3);
    const ops = setBandsOps('main', 'a', l, bands);
    expect(ops[0]).toMatchObject({ op: 'add', path: '/compositions/main/layers/a/props/eq' });
    expect(ops.slice(1)).toEqual([{ op: 'remove', path: '/compositions/main/layers/a/props/eqLow' }, { op: 'remove', path: '/compositions/main/layers/a/props/eqMidFreq' }]);
    expect(flatOps('main', 'a', layer({}))).toEqual([{ op: 'add', path: '/compositions/main/layers/a/props/eq', value: flatBands() }]);
  });

  it('keeps a changed band within what the mixer takes', () => {
    const b = bandChanged(flatBands(), 2, { frequency: 50000, gain: 40, q: 0 })[2];
    expect(b).toMatchObject({ frequency: 20000, gain: 12, q: 0.1 });
  });

  it('plays a band alone through its range', () => {
    const ops = listenOps('main', 'a', layer({}), flatBands()[0]);
    expect(ops).toEqual([{ op: 'add', path: '/compositions/main/layers/a/props/eq', value: [expect.objectContaining({ type: 'lowpass', frequency: 40 }), expect.objectContaining({ type: 'lowpass' })] }]);
  });
});
