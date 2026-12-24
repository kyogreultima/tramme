import { describe, expect, it } from 'vitest';
import { cells, counter, counterPairs } from '../src/text.ts';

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


describe('a counter whose number of digits changes (plan C10)', () => {
  it('pairs the digits from the right, separators with separators', () => {
    expect(counterPairs('99', '100')).toEqual([{ a: '', b: '1' }, { a: '9', b: '0' }, { a: '9', b: '0' }]);
    expect(counterPairs('999', '1,000')).toEqual([{ a: '', b: '1' }, { a: '', b: ',' }, { a: '9', b: '0' }, { a: '9', b: '0' }, { a: '9', b: '0' }]);
    expect(counterPairs('1,200', '980')).toEqual([{ a: '1', b: '' }, { a: '2', b: '9' }, { a: '0', b: '8' }, { a: '0', b: '0' }]);
    expect(counterPairs('9 %', '10 %')).toEqual([{ a: '', b: '1' }, { a: '9', b: '0' }, { a: ' ', b: ' ' }, { a: '%', b: '%' }]);
    // the same length: by position, as before
    expect(counterPairs('00', '42')).toEqual([{ a: '0', b: '4' }, { a: '0', b: '2' }]);
  });

  it('keeps the units under the units while it rolls, the new digit coming in from nothing', () => {
    const drawn: [string, number, number][] = [];
    const g = {
      measureText: () => ({ width: 10 }), fillText: (s: string, x: number, y: number) => drawn.push([s, x, y]),
      save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, set font(_: string) {}, set letterSpacing(_: string) {}, set fillStyle(_: unknown) {}, textAlign: '', textBaseline: '',
    } as unknown as CanvasRenderingContext2D;
    const props = Object.fromEntries(Object.entries(counter.props).map(([k, d]) => [k, (d as { default: unknown }).default])) as never as Parameters<NonNullable<typeof counter.render.canvas2d>>[1];
    counter.render.canvas2d!(g, { ...props, from: '99', to: '100', progress: 0.5, turns: 0, align: 'left', size: 10 }, { asset: () => 'x' } as never);
    const xs = [...new Set(drawn.map(([, x]) => x))].sort((a, b) => a - b);
    // three columns: the leading 1 rolling in, the tens and the units rolling from 9 to 0
    expect(xs).toHaveLength(3);
    expect(drawn.filter(([s, x]) => x === xs[0]).map(([s]) => s)).toEqual(['1']);
    expect(drawn.filter(([, x]) => x === xs[2]).map(([s]) => s).sort()).toEqual(['0', '9']);
  });
});
