import { describe, expect, it } from 'vitest';
import { captionGroups, cutBefore, joinGroups, readingSpeed, replaceWords, retextWords, shiftWords, translationOf } from '../src/index.ts';

const words = (s: string, step = 0.5) => s.split(' ').map((w, i) => ({ w, s: i * step, e: i * step + step * 0.8 }));

describe('correcting captions (plan I9)', () => {
  it('keeps the time of a word corrected, and shares the time of the words added', () => {
    const w = words('le chat noir dort');
    const fixed = retextWords(w, 0, 4, 'Le chat noir dort.');
    expect(fixed.map((x) => [x.w, x.s, x.e])).toEqual([['Le', 0, 0.4], ['chat', 0.5, 0.9], ['noir', 1, 1.4], ['dort.', 1.5, 1.9]]);
    // one word typed in place of another: its place's time
    expect(retextWords(w, 1, 2, 'chien')[1]).toMatchObject({ w: 'chien', s: 0.5, e: 0.9 });
    // two words added between two kept: the time between them, by length
    const more = retextWords(w, 0, 4, 'le chat tout petit noir dort');
    expect(more.map((x) => x.w)).toEqual(['le', 'chat', 'tout', 'petit', 'noir', 'dort']);
    expect(more[2].s).toBeCloseTo(0.9, 3); expect(more[3].e).toBeCloseTo(1, 3);
    expect(more[2].e).toBeLessThanOrEqual(more[3].s + 1e-9);
    // emptied: the words are gone
    expect(retextWords(w, 1, 3, '').map((x) => x.w)).toEqual(['le', 'dort']);
  });
  it('cuts and joins groups by hand', () => {
    const w = words('un deux trois quatre cinq six');
    expect(captionGroups(w, { maxWords: 6, maxChars: 80 })).toHaveLength(1);
    const cut = cutBefore(w, 2);
    expect(captionGroups(cut, { maxWords: 6, maxChars: 80 }).map((g) => g.words.length)).toEqual([2, 4]);
    const g = captionGroups(cut, { maxWords: 6, maxChars: 80 });
    expect(captionGroups(joinGroups(cut, g, 0), { maxWords: 6, maxChars: 80 })).toHaveLength(1);
    // a join holds against the end of a sentence and the limits
    const s = words('Fini. Pas encore');
    expect(captionGroups(s)).toHaveLength(2);
    expect(captionGroups(joinGroups(s, captionGroups(s), 0))).toHaveLength(1);
  });
  it('shifts times, never before 0', () => {
    const w = words('a b c');
    expect(shiftWords(w, 1, 3, 0.25).map((x) => x.s)).toEqual([0, 0.75, 1.25]);
    expect(shiftWords(w, 0, 3, -1)[0].s).toBe(0);
  });
  it('replaces a word or a phrase everywhere, keeping its time and punctuation', () => {
    const w = words('Tramme est Tramme, vraiment tramme');
    const r = replaceWords(w, 'tramme', 'Trame');
    expect(r.count).toBe(3);
    expect(r.words.map((x) => x.w)).toEqual(['Trame', 'est', 'Trame,', 'vraiment', 'Trame']);
    expect(r.words[2].s).toBe(1);
    const p = replaceWords(words('un petit chat ici'), 'petit chat', 'chaton');
    expect(p.words.map((x) => x.w)).toEqual(['un', 'chaton', 'ici']);
    expect(replaceWords(words('Chat chat'), 'chat', 'X', { caseSensitive: true }).count).toBe(1);
  });
  it('measures how fast a group is read, and lays a translation on the groups', () => {
    const g = { s: 0, e: 1, words: words('abcdefghij abcdefghij') };
    expect(readingSpeed(g)).toBe(21);
    const tr = translationOf([g, { s: 1, e: 2, words: [] }], ['bonjour', ''], 'fr');
    expect(tr.words).toEqual([{ w: 'bonjour', s: 0, e: 1 }]);
    expect(tr.language).toBe('fr');
  });
});
