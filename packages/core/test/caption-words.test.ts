import { describe, expect, it } from 'vitest';
import { emojiOf, keyList, speakersOf, suggestKeywords, wordKey } from '../src/index.ts';

const words = (s: string) => s.split(' ').map((w, i) => ({ w, s: i, e: i + 0.5 }));

describe('the words a caption sets apart (plan I8)', () => {
  it('compares words without their case and punctuation', () => {
    expect(wordKey('« Paris, »')).toBe('paris');
    expect([...keyList('Paris, 50 %; prix')]).toEqual(['paris', '50', 'prix']);
  });
  it('proposes figures, names and long rare words', () => {
    const k = suggestKeywords(words('En 2024 nous avons lancé Tramme à Cotonou avec une ambition extraordinaire et puis voilà le reste de la journée'), 5);
    expect(k.has('2024')).toBe(true);
    expect(k.has('tramme') || k.has('cotonou')).toBe(true);
    expect(k.has('nous')).toBe(false);
    expect(k.size).toBeLessThanOrEqual(4);
  });
  it('finds a word\'s emoji and the speakers in order', () => {
    expect(emojiOf({ Feu: '🔥' }, 'feu!')).toBe('🔥');
    expect(emojiOf({ feu: '🔥' }, 'eau')).toBeNull();
    expect(speakersOf([{ w: 'a', s: 0, e: 1, speaker: 'B' }, { w: 'b', s: 1, e: 2, speaker: 'A' }, { w: 'c', s: 2, e: 3, speaker: 'B' }, { w: 'd', s: 3, e: 4 }])).toEqual(['B', 'A']);
  });
});
