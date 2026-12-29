import { describe, expect, it } from 'vitest';
import { BLEND_MODES, blendColor, compositePixel, PASS_BLENDS, validate } from '../src/index.ts';
import { builtinRegistry } from '../../nodes/src/index.ts';

describe('blend modes (plan J11)', () => {
  it('has twenty-three, six of them mixed by the renderer', () => {
    expect(BLEND_MODES).toHaveLength(23);
    expect([...PASS_BLENDS].sort()).toEqual(['dissolve', 'divide', 'linear-light', 'pin-light', 'subtract', 'vivid-light']);
  });
  it('mixes as the W3C and the usual editors write them', () => {
    const b: [number, number, number] = [0.8, 0.4, 0.2], s: [number, number, number] = [0.25, 0.5, 0.75];
    expect(blendColor('multiply', b, s).map((v) => +v.toFixed(3))).toEqual([0.2, 0.2, 0.15]);
    expect(blendColor('difference', b, s).map((v) => +v.toFixed(3))).toEqual([0.55, 0.1, 0.55]);
    expect(blendColor('subtract', b, s).map((v) => +v.toFixed(3))).toEqual([0.55, 0, 0]);
    expect(blendColor('divide', b, s).map((v) => +v.toFixed(3))).toEqual([1, 0.8, 0.267]);
    expect(blendColor('linear-light', b, s).map((v) => +v.toFixed(3))).toEqual([0.3, 0.4, 0.7]);
    expect(blendColor('pin-light', b, s).map((v) => +v.toFixed(3))).toEqual([0.5, 0.4, 0.5]);
    // luminosity keeps the backdrop's colour, the source's lightness
    const lum = (c: number[]) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
    expect(lum(blendColor('luminosity', b, s))).toBeCloseTo(lum(s), 5);
  });
  it('lays a pixel over another, each alone where the other is not', () => {
    expect(compositePixel('multiply', [255, 0, 0, 255], [0, 0, 0, 0])).toEqual([255, 0, 0, 255]);
    expect(compositePixel('multiply', [255, 128, 0, 255], [128, 255, 255, 255])).toEqual([128, 128, 0, 255]);
    expect(compositePixel('normal', [255, 255, 255, 255], [0, 0, 0, 255], 0.5)).toEqual([128, 128, 128, 255]);
    // dissolve: the source whole or not at all, about as often as its opacity
    let shown = 0;
    for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) if (compositePixel('dissolve', [255, 255, 255, 255], [0, 0, 0, 255], 0.3, x, y)[0] === 255) shown++;
    expect(shown / 1600).toBeGreaterThan(0.25);
    expect(shown / 1600).toBeLessThan(0.35);
  });
  it('accepts every mode on a layer', () => {
    const doc = { schema: 'tramme/1', meta: { title: 'd' }, tokens: {}, assets: {}, root: 'm', compositions: { m: { name: 'm', width: 10, height: 10, fps: 10, duration: 1, order: BLEND_MODES.map((_, i) => `l${i}`), layers: Object.fromEntries(BLEND_MODES.map((b, i) => [`l${i}`, { type: 'shape.rect', blend: b }])) } } };
    expect(validate(doc, builtinRegistry()).filter((x) => x.path.includes('blend'))).toEqual([]);
  });
});
