import { describe, expect, it } from 'vitest';
import { captionRows, saveTranscript, wordAtCaret } from '../src/caption-edit.ts';

const words = (s: string) => s.split(' ').map((w, i) => ({ w, s: i * 0.2, e: i * 0.2 + 0.18 }));

describe('correcting a captions layer (plan I9)', () => {
  it('gives each group a row with its words, its text and its speed', () => {
    const rows = captionRows(words('un deux trois quatre cinq six sept'), { maxWords: 3, maxChars: 40 });
    expect(rows.map((r) => [r.from, r.to, r.text])).toEqual([[0, 3, 'un deux trois'], [3, 6, 'quatre cinq six'], [6, 7, 'sept']]);
    expect(rows[1].fast).toBe(true);
  });
  it('finds the word under the caret', () => {
    expect(wordAtCaret('un deux trois', 0)).toBe(0);
    expect(wordAtCaret('un deux trois', 4)).toBe(1);
    expect(wordAtCaret('un deux trois', 8)).toBe(2);
  });
  it('saves a version as a file named after its content, the asset pointed at it', async () => {
    const doc = { assets: { tr: { type: 'json', src: 'assets/transcripts/voix.json', name: 'Voix' } } } as any;
    const written: string[] = [];
    const op = await saveTranscript(doc, 'tr', { version: 1, duration: 1, words: words('a b') }, async (p) => { written.push(p); return p; });
    expect(written[0]).toMatch(/^assets\/transcripts\/voix\.[a-z0-9]+\.json$/);
    expect(op).toEqual({ op: 'replace', path: '/assets/tr', value: { type: 'json', src: written[0], name: 'Voix' } });
    // a second edit of that version: one name, not a growing one
    const again = await saveTranscript({ assets: { tr: (op as any).value } } as any, 'tr', { version: 1, duration: 1, words: words('a c') }, async (p) => p);
    expect((again as any).value.src).toMatch(/^assets\/transcripts\/voix\.[a-z0-9]+\.json$/);
  });
});
