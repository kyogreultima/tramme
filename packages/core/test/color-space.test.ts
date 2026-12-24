// Colours mixed where the eye mixes them (plan B23): OKLab keeps the lightness even, OKLCh keeps the
// colour too; straight sRGB stays the default, so documents made before look as they did.

import { describe, expect, it } from 'vitest';
import { Evaluator, mixColor, parseColor, sampleKeyframes, toOklab, fromOklab, validate } from '../src/index.ts';
import { makeDoc, registry } from './fixtures.ts';

const chroma = (css: string) => { const [r, g, b] = parseColor(css); const [, a, bb] = toOklab(r, g, b); return Math.hypot(a, bb); };
const light = (css: string) => { const [r, g, b] = parseColor(css); return toOklab(r, g, b)[0]; };

describe('mixing colours', () => {
  it('goes back and forth through OKLab', () => {
    for (const c of ['#1C1917', '#F59E0B', '#6366F1', '#FFFFFF', '#000000']) {
      const [r, g, b] = parseColor(c), back = fromOklab(...toOklab(r, g, b));
      back.forEach((v, i) => expect(Math.abs(v - [r, g, b][i])).toBeLessThan(0.5));
    }
  });

  it('blue to yellow: grey in the middle in sRGB, even in OKLab, coloured in OKLCh', () => {
    const s = mixColor('#0000FF', '#FFFF00', 0.5), lab = mixColor('#0000FF', '#FFFF00', 0.5, 'oklab'), lch = mixColor('#0000FF', '#FFFF00', 0.5, 'oklch');
    expect(s).toBe('#808080');
    expect(light(lab)).toBeCloseTo((light('#0000FF') + light('#FFFF00')) / 2, 2);
    expect(chroma(lch)).toBeGreaterThan(0.12);
    expect(chroma(lch)).toBeGreaterThan(chroma(s) + 0.1);
    // the ends are the colours themselves, the alpha mixed straight
    expect(mixColor('#0000FF', '#FFFF00', 0, 'oklch')).toBe('#0000FF');
    expect(mixColor('#0000FF', '#FFFF00', 1, 'oklab')).toBe('#FFFF00');
    expect(parseColor(mixColor('rgba(255,0,0,0)', '#FF0000', 0.5, 'oklab'))[3]).toBeCloseTo(0.5, 3);
  });

  it('a grey end takes the other end\'s hue in OKLCh', () => {
    const mid = mixColor('#808080', '#FF0000', 0.5, 'oklch'), [r, g, b] = parseColor(mid);
    expect(r).toBeGreaterThan(g + 20);
    expect(r).toBeGreaterThan(b + 20);
  });

  it('animates a colour in the space its key names, sRGB without one', () => {
    const tokens = makeDoc().tokens;
    const keys = [{ t: 0, v: '#0000FF', space: 'oklch' as const }, { t: 1, v: '#FFFF00' }];
    expect(chroma(sampleKeyframes('color', keys, 0.5, tokens) as string)).toBeGreaterThan(0.12);
    expect(sampleKeyframes('color', [{ t: 0, v: '#0000FF' }, { t: 1, v: '#FFFF00' }], 0.5, tokens)).toBe('#808080');
  });

  it('checks the spaces a document names', () => {
    const d = makeDoc();
    d.compositions.main.layers.bg.props!.fill = { type: 'linear', from: [0, 0], to: [10, 0], stops: [[0, '#000000'], [1, '#FFFFFF']], space: 'hsl' } as never;
    d.compositions.main.layers.a.props!.radius = { $k: [{ t: 0, v: 0, space: 'lab' }, { t: 1, v: 1 }] } as never;
    const issues = validate(d, registry()).map((i) => i.message ?? String(i));
    expect(issues.join(' ')).toMatch(/gradient: space/);
    expect(issues.join(' ')).toMatch(/space: 'srgb', 'oklab' or 'oklch'/);
    d.compositions.main.layers.bg.props!.fill = { type: 'linear', from: [0, 0], to: [10, 0], stops: [[0, '#000000'], [1, '#FFFFFF']], space: 'oklch' } as never;
    d.compositions.main.layers.a.props!.radius = { $k: [{ t: 0, v: 0, space: 'oklab' }, { t: 1, v: 1 }] } as never;
    expect(validate(d, registry())).toEqual([]);
    expect(() => new Evaluator(d, registry()).frame(0.5)).not.toThrow();
  });
});
