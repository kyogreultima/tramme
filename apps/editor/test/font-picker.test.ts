import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { findFamilies, projectFamilies } from '../src/typefaces/pick.ts';
import { mainScript, scriptSample } from '../src/typefaces/samples.ts';
import type { Catalogue } from '../src/typefaces/catalogue.ts';

const catalogue: Catalogue = JSON.parse(fs.readFileSync(new URL('../data/typefaces.json', import.meta.url), 'utf8'));
const doc = { assets: { a: { type: 'font', src: 'x.woff2', family: 'Inter', weight: '100 900' }, b: { type: 'font', src: 'y.woff2', family: 'Lora', weight: '700' }, c: { type: 'image', src: 'z.png' } } } as never;

describe('choosing a font (plan I4)', () => {
  it('lists the project\'s families, one each', () => {
    expect(projectFamilies(doc)).toEqual([{ family: 'Inter', asset: 'a' }, { family: 'Lora', asset: 'b' }]);
  });
  it('finds families by name, the project\'s first, and by the letters typed', () => {
    const byName = findFamilies(catalogue, projectFamilies(doc), 'inter');
    expect(byName[0]).toEqual({ family: 'Inter', asset: 'a' });
    expect(byName.length).toBeGreaterThan(1);
    // Cyrillic letters: families that cover Cyrillic, none from the project by name
    const cyr = findFamilies(catalogue, projectFamilies(doc), 'Жж');
    expect(cyr.length).toBeGreaterThan(3);
    expect(cyr.every((f) => f.font?.subsets.includes('cyrillic'))).toBe(true);
    const jp = findFamilies(catalogue, [], 'こんにちは');
    expect(jp.every((f) => f.font?.subsets.includes('japanese'))).toBe(true);
  });
  it('shows a family in its own script', () => {
    expect(mainScript(['latin', 'cyrillic'])).toBe('latin');
    expect(scriptSample(['japanese'])).toMatch(/[ぁ-ん]/);
    expect(scriptSample(['arabic'])).toMatch(/[\u0600-\u06FF]/);
  });
});
