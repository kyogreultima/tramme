// Numbers and lists as people type them (plan C9).
import { describe, expect, it } from 'vitest';
import { readData, readNumber, splitItems } from '../src/read-numbers.ts';

describe('a number as written', () => {
  it('reads the French and the English way', () => {
    const v = (s: string, o = {}) => readNumber(s, o)?.value;
    expect(v('12,5')).toBe(12.5);
    expect(v('12.5')).toBe(12.5);
    expect(v('1 200')).toBe(1200);
    expect(v('1\u202F200')).toBe(1200);
    expect(v('1\u00A0200,50')).toBe(1200.5);
    expect(v('1,200')).toBe(1200);
    expect(v('1,200', { decimalComma: true })).toBe(1.2);
    expect(v('1,200.50')).toBe(1200.5);
    expect(v('1.200,50')).toBe(1200.5);
    expect(v('\u22123')).toBe(-3);
    expect(v('-0,8')).toBe(-0.8);
    expect(v('1.5k')).toBe(1500);
    expect(v('3,2 M€')).toBe(3200000);
    expect(v('2 Md')).toBe(2e9);
  });

  it('keeps the unit around the number', () => {
    expect(readNumber('12 %')).toEqual({ value: 12, unit: '%' });
    expect(readNumber('$3.2M')).toEqual({ value: 3200000, unit: '$' });
    expect(readNumber('12 kg')).toEqual({ value: 12, unit: 'kg' });
    expect(readNumber('EUR 40')).toEqual({ value: 40, unit: 'EUR' });
  });

  it('says when there is no number', () => {
    expect(readNumber('lots')).toBeNull();
    expect(readNumber('about 12')).toBeNull();
    expect(readNumber('')).toBeNull();
  });
});

describe('a list as written', () => {
  it('is separated by semicolons or lines when there are any, by commas otherwise', () => {
    expect(splitItems('Paris; Rome; Le Caire, Égypte')).toEqual(['Paris', 'Rome', 'Le Caire, Égypte']);
    expect(splitItems('Paris, Rome')).toEqual(['Paris', 'Rome']);
    expect(splitItems('One\nTwo, three')).toEqual(['One', 'Two, three']);
  });

  it('as data, lists what it could not read', () => {
    expect(readData('A: 12; B: lots; C: 3')).toEqual({ rows: [{ label: 'A', value: 12, unit: '' }, { label: 'C', value: 3, unit: '' }], unread: ['B: lots'] });
    expect(readData('3, 7').rows.map((r) => r.value)).toEqual([3, 7]);
  });
});
