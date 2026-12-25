import { describe, expect, it } from 'vitest';
import { cachedMeasure, wrapText, wrapToBox } from '../src/index.ts';
import { graphemes } from '../src/graphemes.ts';

// one unit per letter (a space too): widths easy to reason about
const mono = (s: string) => graphemes(s).length;
const lines = (text: string, width: number, o: Record<string, unknown> = {}) => wrapText(text, mono, { width, ...o }).lines.map((l) => l.text);

describe('where a line breaks (plan I1)', () => {
  it('breaks after spaces, never at a no-break space, and keeps typed line breaks', () => {
    expect(lines('the cat sat on the mat', 10)).toEqual(['the cat', 'sat on the', 'mat']);
    expect(lines('page\u00A012 of the book', 9)).toEqual(['page\u00A012', 'of the', 'book']);
    expect(lines('one\ntwo three', 20)).toEqual(['one', 'two three']);
    expect(lines('', 10)).toEqual(['']);
  });

  it('never puts « ! ? : ; » or a closing sign at the start of a line, nor an opening one at its end', () => {
    expect(lines('Vraiment ? Oui !', 11)).toEqual(['Vraiment ?', 'Oui !']);
    // too narrow for the word and its sign: they stay together, a little wide
    expect(lines('Vraiment ? Oui !', 9)[0]).toMatch(/\?$/);
    expect(lines('Il a dit « bonjour » hier', 12)).toEqual(['Il a dit', '« bonjour »', 'hier']);
    expect(lines('Attention : le pont', 10)).toEqual(['Attention :', 'le pont']);
  });

  it('breaks between Chinese and Japanese signs, not before their closing punctuation', () => {
    const l = lines('東京は日本の首都です。大阪は', 5);
    expect(l.every((x) => !/^[。、]/.test(x))).toBe(true);
    expect(l.join('')).toBe('東京は日本の首都です。大阪は');
    expect(Math.max(...l.map(mono))).toBeLessThanOrEqual(6);
  });

  it('breaks Thai between its words', () => {
    const text = 'สวัสดีครับยินดีต้อนรับ', l = lines(text, 8, { lang: 'th' });
    expect(l.length).toBeGreaterThan(1);
    expect(l.join('')).toBe(text);
    // never inside a cluster: every line is made of whole letters
    for (const x of l) expect(graphemes(x).join('')).toBe(x);
  });

  it('breaks after a hyphen inside a word and at a typed soft hyphen, showing a hyphen there', () => {
    expect(lines('a well-known fact', 8)).toEqual(['a well-', 'known', 'fact']);
    expect(lines('extra\u00ADordinary', 8)).toEqual(['extra-', 'ordinary']);
    // a soft hyphen where the line does not break shows nothing
    expect(lines('extra\u00ADordinary', 20)).toEqual(['extraordinary']);
  });

  it('can hyphenate words where a dictionary says', () => {
    const hyphenate = (w: string) => (w === 'typography' ? ['ty', 'pog', 'ra', 'phy'] : [w]);
    expect(lines('fine typography', 9, { hyphenate })).toEqual(['fine ty-', 'pography']);
  });

  it('cuts a word wider than the line, and says so', () => {
    const w = wrapText('a supercalifragilistic word', mono, { width: 8 });
    expect(w.cut).toBe(true);
    expect(w.lines.every((l) => l.width <= 8)).toBe(true);
  });
});

describe('the modes', () => {
  const text = 'The quick brown fox jumps over the lazy dog';
  it('breaks between letters in letters mode', () => {
    expect(lines('abcdefghij', 4, { mode: 'letters' })).toEqual(['abcd', 'efgh', 'ij']);
  });
  it('balances the lines: as many, about as long', () => {
    const greedy = lines(text, 30), even = lines(text, 30, { mode: 'balance' });
    expect(even.length).toBe(greedy.length);
    const spread = (l: string[]) => Math.max(...l.map(mono)) - Math.min(...l.map(mono));
    expect(spread(even)).toBeLessThan(spread(greedy));
  });
  it('leaves no word alone on the last line in pretty mode', () => {
    expect(lines('one two three four five six', 23).at(-1)).toBe('six');
    expect(lines('one two three four five six', 23, { mode: 'pretty' }).at(-1)).toBe('five six');
  });
  it('ends the last line allowed with an ellipsis', () => {
    const w = wrapText(text, mono, { width: 12, maxLines: 2 });
    expect(w.lines.map((l) => l.text)).toEqual(['The quick', 'brown fox…']);
    expect(w.cut).toBe(true);
    expect(w.lines.every((l) => l.width <= 12)).toBe(true);
  });
  it('marks the last line of each paragraph, for justified text', () => {
    expect(wrapText('aa bb cc\ndd', mono, { width: 5 }).lines.map((l) => l.end)).toEqual([false, true, true]);
  });
});

describe('a size that fits the box', () => {
  // at a size, a letter is 0.5 em wide
  const at = (s: string, size: number) => graphemes(s).length * size * 0.5;
  const text = 'Big news for everyone today';
  it('shrinks down to the smallest size, the largest that fits', () => {
    const r = wrapToBox(text, at, { width: 300, size: 80, fit: 'shrink', min: 20, maxLines: 2, lineHeight: 1.2 });
    expect(r.size).toBeLessThan(80);
    expect(r.size).toBeGreaterThanOrEqual(20);
    expect(r.cut).toBe(false);
    expect(r.lines.length).toBeLessThanOrEqual(2);
    expect(wrapToBox(text, at, { width: 300, size: r.size + 1, maxLines: 2, lineHeight: 1.2 }).cut).toBe(true);
  });
  it('fills the box: grows to the largest size that fits its height', () => {
    const r = wrapToBox('Hi there', at, { width: 400, height: 300, size: 20, fit: 'grow', lineHeight: 1.2 });
    expect(r.size).toBeGreaterThan(20);
    expect(r.size * (1 + (r.lines.length - 1) * 1.2)).toBeLessThanOrEqual(300.01);
  });
  it('keeps the size given when nothing is asked', () => {
    expect(wrapToBox(text, at, { width: 300, size: 80, lineHeight: 1.2 }).size).toBe(80);
  });
});

it('measures the same line once for a style', () => {
  let n = 0;
  const m = cachedMeasure('test|1', (s: string) => { n++; return s.length; });
  m('abc'); m('abc'); m('abcd');
  expect(n).toBe(2);
});

describe('where each line sits in the text (plan I3)', () => {
  it('gives each line its place, its break spaces left out, and measures by range when asked', () => {
    const text = 'one two\nthree four';
    const w = wrapText(text, mono, { width: 6 });
    expect(w.lines.map((l) => text.slice(l.from, l.to))).toEqual(['one', 'two', 'three', 'four']);
    // a range measure that counts the letters of the word two as three times as wide
    expect(lines('one two three', 10)).toEqual(['one two', 'three']);
    const ranged = wrapText('one two three', mono, { width: 10, measureRange: (a, b) => { let n = 0; for (let i = a; i < b; i++) n += i >= 4 && i < 7 ? 3 : 1; return n; } });
    expect(ranged.lines.map((l) => l.text)).toEqual(['one', 'two', 'three']);
    const soft = wrapText('extra\u00ADordinary', mono, { width: 8 });
    expect(soft.lines[0].hyphen).toBe(true);
    expect('extra\u00ADordinary'.slice(soft.lines[1].from, soft.lines[1].to)).toBe('ordinary');
  });
});
