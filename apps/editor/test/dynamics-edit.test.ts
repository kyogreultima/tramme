import { describe, expect, it } from 'vitest';
import { defaultDynamics, type Layer } from '@tramme/core';
import { PITCH_WORKLET } from '@tramme/render';
import { layerDynamics, setDynamicsOps, stageChanged } from '../src/dynamics-edit.ts';

const layer = (props: Record<string, unknown>) => ({ type: 'audio', props: { audio: 's', ...props } }) as Layer;

describe('the dynamics panel\'s changes (plan M4)', () => {
  it('shows the older Compress amount as the compressor, and takes it away once written', () => {
    const l = layer({ compress: 0.5 });
    const d = layerDynamics(l);
    expect(d.compressor).toMatchObject({ on: true, ratio: 7 });
    const ops = setDynamicsOps('main', 'a', l, stageChanged(d, 'compressor', { threshold: -30 }));
    expect(ops[0]).toMatchObject({ op: 'add', path: '/compositions/main/layers/a/props/dynamics', value: { compressor: { threshold: -30, ratio: 7, on: true } } });
    expect(ops[1]).toEqual({ op: 'remove', path: '/compositions/main/layers/a/props/compress' });
    expect(setDynamicsOps('main', 'a', layer({}), defaultDynamics())).toHaveLength(1);
  });

  it('keeps a changed setting in range', () => {
    expect(stageChanged(defaultDynamics(), 'limiter', { ceiling: 6 }).limiter.ceiling).toBe(0);
  });

  it('ships the processor in the worklet the mixer loads', () => {
    expect(PITCH_WORKLET).toContain("registerProcessor('tramme-dynamics'");
    expect(PITCH_WORKLET).toContain('const createDynamics = function');
  });
});
