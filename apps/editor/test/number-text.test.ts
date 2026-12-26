// A number typed in a field (plan K15): sums, a comma or a point, a share of the value held, the field's unit.

import { describe, expect, it } from 'vitest';
import { parseNumber } from '../src/number-text.ts';

describe('a number typed in a field (plan K15)', () => {
  it('works out a sum, with a comma or a point', () => {
    expect(parseNumber('1920/2+40')).toBe(1000);
    expect(parseNumber('1,5')).toBe(1.5);
    expect(parseNumber(' 2 * 3 ')).toBe(6);
    expect(parseNumber('abc')).toBeNull();
    expect(parseNumber('alert(1)')).toBeNull();
  });
  it('reads a share of the value held', () => {
    expect(parseNumber('50%', { current: 300 })).toBe(150);
    expect(parseNumber('50%+10', { current: 300 })).toBe(160);
    // in a field whose unit is a percentage, 50% is fifty
    expect(parseNumber('50%', { current: 300, unit: '%' })).toBe(50);
    expect(parseNumber('50%')).toBeNull();
  });
  it('takes the field\'s unit off, and converts another of the same kind', () => {
    expect(parseNumber('12px', { unit: 'px' })).toBe(12);
    expect(parseNumber('45°', { unit: 'deg' })).toBe(45);
    expect(parseNumber('45deg', { unit: 'deg' })).toBe(45);
    expect(parseNumber('500ms', { unit: 's' })).toBe(0.5);
    expect(parseNumber('2s', { unit: 's' })).toBe(2);
    expect(parseNumber('12px', { unit: 'deg' })).toBeNull();
  });
});
