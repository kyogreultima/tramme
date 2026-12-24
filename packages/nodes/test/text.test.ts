import { describe, expect, it } from 'vitest';
import { cells, counter } from '../src/text.ts';

/** a context whose glyphs have the widths given (8 for any other) */
const ctx = (widths: Record<string, number>) => ({ measureText: (ch: string) => ({ width: widths[ch] ?? 8 }) }) as unknown as CanvasRenderingContext2D;

describe('counter', () => {
  it('rolls every digit in a cell as wide as the widest digit, other signs at their own width', () => {
    const c = ctx({ '1': 10, '8': 14, ',': 5, d: 12 });
    expect(cells(c, '1,8')).toEqual([14, 5, 14]);
    expect(cells(c, '1,8', 0.5)).toEqual([14, 5, 14]);
    // a letter is not a digit, even "d"
    expect(cells(c, 'd%')).toEqual([12, 8]);
  });

  it('lands set as type: each digit settles to its own width at the end of the roll', () => {
    const c = ctx({ '1': 10, '8': 14, ',': 5 });
    expect(cells(c, '1,8', 1)).toEqual([10, 5, 14]);
    const mid = cells(c, '1,8', 0.925)[0];
    expect(mid).toBeGreaterThan(10);
    expect(mid).toBeLessThan(14);
  });

  it('rolls a value that starts with an emoji: as many cells as characters, no number that is not one', () => {
    const drawn: string[] = [];
    const c = new Proxy({ measureText: (ch: string) => ({ width: ch === '👍' ? 20 : 8 }), fillText: (s: string) => { drawn.push(String(s)); } } as Record<string, unknown>, {
      get: (t, k: string) => (k in t ? t[k] : () => {}),
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    const defaults = Object.fromEntries(Object.entries(counter.props).map(([k, d]) => [k, d.default]));
    counter.render.canvas2d!(c, { ...defaults, from: '👍 09', to: '👍 12', progress: 0.5 } as never, { asset: () => 'sans-serif' } as never);
    expect(drawn.some((s) => s.includes('NaN'))).toBe(false);
    expect(drawn).toContain('👍');
    expect(cells(c, '👍 12', 0.5)).toHaveLength(4);
  });
});

