import { describe, expect, it } from 'vitest';
import type { Paint } from '@tramme/core';
import { movePaintHandle, paintHandles } from '../src/paint-handles.ts';
import { GRADIENT_PRESETS, presetPaint } from '../src/gradient-presets.ts';

const lin: Exclude<Paint, string | null> = { type: 'linear', from: [-100, 0], to: [100, 0], stops: [[0, '#000'], [1, '#fff']] };

describe('a gradient\'s points on the picture (plan J9.4)', () => {
  it('shows its ends and its stops', () => {
    expect(paintHandles(lin).map((h) => [h.key, h.at])).toEqual([['from', [-100, 0]], ['to', [100, 0]]]);
    expect(paintHandles({ ...lin, stops: [[0, '#000'], [0.25, '#888'], [1, '#fff']] } as Paint).map((h) => [h.key, h.at])).toEqual([['from', [-100, 0]], ['to', [100, 0]], ['stop:1', [-50, 0]]]);
    expect(paintHandles('#fff')).toEqual([]);
  });
  it('moves an end, slides a stop along its line, turns a conic one', () => {
    expect((movePaintHandle(lin, 'to', [100, 50]) as any).to).toEqual([100, 50]);
    expect((movePaintHandle(lin, 'stop:1', [50, 30]) as any).stops[1][0]).toBe(0.75);
    const conic: Exclude<Paint, string | null> = { type: 'conic', center: [0, 0], angle: 0, stops: [[0, '#000'], [1, '#fff']] };
    expect((movePaintHandle(conic, 'angle', [50, 0]) as any).angle).toBe(90);
    expect((movePaintHandle(conic, 'stop:0', [0, 40]) as any).stops[0][0]).toBe(0.5);
    const radial: Exclude<Paint, string | null> = { type: 'radial', center: [0, 0], radius: 10, stops: [[0, '#000'], [1, '#fff']] };
    expect((movePaintHandle(radial, 'radius', [30, 40]) as any).radius).toBe(50);
  });
});

describe('gradients ready to use (plan J9.4)', () => {
  it('has forty, of every kind, laid over the layer\'s box', () => {
    expect(GRADIENT_PRESETS).toHaveLength(40);
    expect(new Set(GRADIENT_PRESETS.map((p) => p.kind))).toEqual(new Set(['linear', 'radial', 'conic', 'mesh']));
    expect(new Set(GRADIENT_PRESETS.map((p) => p.id)).size).toBe(40);
    const box = { x: -200, y: -100, w: 400, h: 200 };
    expect(presetPaint(GRADIENT_PRESETS.find((p) => p.id === 'sunset')!, box)).toMatchObject({ type: 'linear', from: [0, -100], to: [0, 100] });
    expect(presetPaint(GRADIENT_PRESETS.find((p) => p.id === 'iris')!, box)).toMatchObject({ type: 'mesh', box: [-200, -100, 400, 200] });
  });
});
