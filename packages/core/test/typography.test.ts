import { describe, expect, it } from 'vitest';
import { docTypography, typeset, typesetValue } from '../src/index.ts';

const show = (s: string) => s.replace(/\u202F/g, '⍽').replace(/\u00A0/g, '·');

describe('typography by language (plan I10)', () => {
  it('sets French: thin spaces before ; ! ?, a no-break space before : and inside « »', () => {
    expect(show(typeset('Bonjour ! Vraiment? Oui; enfin : "voilà"', 'fr'))).toBe('Bonjour⍽! Vraiment⍽? Oui⍽; enfin·: «·voilà·»');
    expect(show(typeset("L'école... -- et c'est tout", 'fr'))).toBe('L’école… — et c’est tout');
    // a time and an address keep their colon
    expect(typeset('à 12:30 sur https://tramme.app', 'fr')).toBe('à 12:30 sur https://tramme.app');
    // twice, the same
    const once = typeset('Quoi ?! "Non" : fini.', 'fr');
    expect(typeset(once, 'fr')).toBe(once);
  });
  it('sets English and German quotes, and the common signs elsewhere', () => {
    expect(typeset(`She said "it's 'fine'"...`, 'en')).toBe('She said “it’s ‘fine’”…');
    expect(typeset('Er sagte "ja"', 'de')).toBe('Er sagte „ja“');
    expect(typeset('a - b ... c', 'it')).toBe('a – b … c'.replace(' … ', ' … '));
  });
  it('sets each run of a styled text, and is on for a project in French', () => {
    expect(typesetValue([{ text: 'Oui !' }, { text: 'Non?', style: { bold: true } }], 'fr')).toEqual([{ text: 'Oui\u202F!' }, { text: 'Non\u202F?', style: { bold: true } }]);
    expect(docTypography({ meta: { title: '', lang: 'fr-BJ' } })).toBe(true);
    expect(docTypography({ meta: { title: '', lang: 'fr', typography: false } })).toBe(false);
    expect(docTypography({ meta: { title: '' } })).toBe(false);
  });
});
