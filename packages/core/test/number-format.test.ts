import { describe, expect, it } from 'vitest';
import { countValue, writeValue, readValue, steppedValue } from '../src/index.ts';

const nb = (s: string) => s.replace(/[\u00A0\u202F]/g, ' ');

describe('numbers, dates and money as a language writes them (plan I12)', () => {
  it('writes money in French and in English', () => {
    expect(nb(writeValue(1234.5, { format: 'currency', currency: 'EUR', decimals: 2, lang: 'fr' }))).toBe('1 234,50 €');
    expect(writeValue(1234.5, { format: 'currency', currency: 'EUR', decimals: 2, lang: 'en' })).toBe('€1,234.50');
    expect(nb(writeValue(1234.5, { decimals: 1, lang: 'fr' }))).toBe('1 234,5');
    expect(writeValue(1234.5, { decimals: 1, lang: 'en', grouping: false })).toBe('1234.5');
  });
  it('writes a percent, a short big number, a sign and a unit', () => {
    expect(nb(writeValue(42, { format: 'percent', lang: 'fr' }))).toBe('42 %');
    expect(writeValue(42, { format: 'percent', lang: 'en' })).toBe('42%');
    expect(nb(writeValue(1_200_000, { format: 'compact', lang: 'fr' }))).toBe('1,2 M');
    expect(writeValue(1_200_000, { format: 'compact', lang: 'en' })).toBe('1.2M');
    expect(writeValue(12, { sign: true, lang: 'en' })).toBe('+12');
    expect(nb(writeValue(21, { unit: '°C', lang: 'fr' }))).toBe('21 °C');
  });
  it('writes a duration, a date and a time of day', () => {
    expect(writeValue(90, { format: 'duration', lang: 'en' })).toBe('1:30');
    expect(writeValue(3723, { format: 'duration', lang: 'en' })).toBe('1:02:03');
    expect(writeValue(5.25, { format: 'duration', decimals: 1, lang: 'fr' })).toBe('0:05,2');
    expect(writeValue(readValue('2024-05-01', 'date'), { format: 'date', lang: 'en' })).toBe('May 1, 2024');
    expect(writeValue(readValue('14:05', 'clock'), { format: 'clock', lang: 'fr' })).toBe('14:05:00');
  });
  it('reads what a person types', () => {
    expect(readValue('1 234,5', 'number', 'fr')).toBe(1234.5);
    expect(readValue('1,234.5')).toBe(1234.5);
    expect(readValue('1,234', 'number', 'en')).toBe(1234);
    expect(readValue('1,5', 'number', 'en')).toBe(1.5);
    expect(readValue('1.234', 'number', 'de')).toBe(1234);
    expect(readValue('1:00', 'duration')).toBe(60);
    expect(readValue('1:30', 'clock')).toBe(5400);
    expect(readValue('-3')).toBe(-3);
    expect(readValue('abc')).toBeNaN();
    expect(steppedValue(59.2, 0, true)).toBe(60);
    expect(steppedValue(59.2, 0, false)).toBe(59);
  });
  it('counts down from 1:00 to 0:00, and stops there', () => {
    const at = (elapsed: number) => countValue({ format: 'duration', from: '1:00', to: '0:00', mode: 'timer', rate: -1, elapsed, lang: 'en' });
    expect(at(0).text).toBe('1:00');
    expect(at(0.5).text).toBe('1:00');
    expect(at(1).text).toBe('0:59');
    expect(at(1.25).phase).toBeCloseTo(0.25, 5);
    expect(at(59.9).text).toBe('0:01');
    expect(at(75).text).toBe('0:00');
    // counted by its progress: halfway from 0 to 1 000 €
    expect(nb(countValue({ format: 'currency', currency: 'EUR', from: 0, to: 1000, progress: 0.5, lang: 'fr' }).text)).toBe('500 €');
    expect(countValue({ from: 0, to: 100, progress: 1 }).text).toBe('100');
  });
});
