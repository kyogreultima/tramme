import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { embeddable, faceWeight, fontAxes, fontNames, fontSettings } from '../src/index.ts';

const inter = fs.readFileSync(new URL('../../../examples/launch-film/assets/fonts/Inter.ttf', import.meta.url));

describe('variable fonts and features (plan I4)', () => {
  it('reads a variable font\'s axes and registers it for its range of weights', () => {
    const axes = fontAxes(inter);
    expect(axes.map((a) => a.tag)).toContain('wght');
    const w = axes.find((a) => a.tag === 'wght')!;
    expect(faceWeight(inter)).toBe(`${Math.round(w.min)} ${Math.round(w.max)}`);
    // what the asset says wins; a file that is no font keeps 400
    expect(faceWeight(inter, '700')).toBe('700');
    expect(faceWeight(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]))).toBe('400');
  });

  it('writes a layer\'s axes and features as CSS', () => {
    expect(fontSettings({})).toEqual({ variation: '', feature: '' });
    expect(fontSettings({ wdth: 80, axes: { GRAD: 50, bad: 1, wdth: 120 }, features: 'tnum smcp -liga nope!' })).toEqual({ variation: '"wdth" 80, "GRAD" 50', feature: '"tnum" 1, "smcp" 1, "liga" 0' });
  });
});

describe('a font file\'s names and licence (plan I4)', () => {
  it('reads the family and the embedding bits, and judges what may travel in a project', () => {
    const n = fontNames(inter)!;
    expect(n.family).toBe('Inter');
    expect(embeddable(n.fsType)).toBe(true);
    expect(embeddable(0x0002)).toBe(false);
    expect(embeddable(0x0004)).toBe(true);
    expect(embeddable(0x0008)).toBe(true);
    expect(embeddable(0x0200)).toBe(false);
    expect(fontNames(new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0, 0, 0, 0]))).toBeNull();
  });
});
