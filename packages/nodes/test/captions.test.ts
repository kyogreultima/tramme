// Captions lay out a group in the width (plan C5): the whole group shrinks for a word too long, lines
// are balanced, French double punctuation never starts a line, right-to-left words go from the right,
// and a language written without spaces breaks between characters.

import { describe, expect, it } from 'vitest';
import { captions, layoutCaption, type CaptionLayout } from '../src/captions.ts';

/** a measure of 0.6 em a letter at 100 px (a space too) */
const measure = (s: string) => [...s].length * 60;
const words = (s: string) => s.split(' ');
/** the widest line, drawn: its pieces from left to right, scaled with the group */
const drawn = (L: CaptionLayout) => Math.max(...L.lines.map((line) => Math.max(...line.map((w) => w.x + w.width)) - Math.min(...line.map((w) => w.x)))) * L.scale;
const text = (L: CaptionLayout) => L.lines.map((line) => line.map((w) => w.w).join(' '));

describe('a caption group laid out', () => {
  it('shrinks the whole group, never word by word, for a word wider than the width', () => {
    const L = layoutCaption(words('IL EST ANTICONSTITUTIONNELLEMENT VRAI'), measure, { width: 900, pad: 28 });
    expect(L.scale).toBeLessThan(1);
    expect(drawn(L) + 28 * L.scale).toBeLessThanOrEqual(900 + 1e-6);
    // every word at the same size: one scale for the group
    expect(new Set(L.lines.flat().map((w) => w.width / [...w.w].length)).size).toBe(1);
  });

  it('keeps the size when every word fits', () => {
    expect(layoutCaption(words('un deux trois'), measure, { width: 900, pad: 0 }).scale).toBe(1);
  });

  it('balances its lines', () => {
    // greedy at 900 px: « aaaa bbbb cccc dddd eeee » then « ffff »
    const L = layoutCaption(words('aaaa bbbb cccc dddd eeee ffff'), measure, { width: 1500, pad: 0 });
    expect(L.lines.map((l) => l.length)).toEqual([3, 3]);
  });

  it('never starts a line with French double punctuation', () => {
    const L = layoutCaption(words('aaaaaaa bbbbbbbbb !'), measure, { width: 1000, pad: 0 });
    expect(text(L).every((l) => !l.startsWith('!'))).toBe(true);
    expect(text(L).at(-1)).toMatch(/bbbbbbbbb !$/);
  });

  it('sets right-to-left words from the right', () => {
    const L = layoutCaption(['مرحبا', 'بكم'], measure, { width: 900, pad: 0, language: 'ar' });
    const [first, second] = L.lines[0];
    expect(first.x).toBeGreaterThan(second.x);
    expect(first.x + first.width).toBeCloseTo(-(second.x), 6);
  });

  it('breaks a word between characters in a language written without spaces', () => {
    const L = layoutCaption(['今日は', 'とても良い天気ですね本当に素晴らしい一日'], measure, { width: 900, pad: 0, language: 'ja' });
    expect(L.scale).toBe(1);
    expect(drawn(L)).toBeLessThanOrEqual(900);
    expect(L.lines.length).toBeGreaterThan(1);
    // no space between the words either
    const line = L.lines[0];
    for (let j = 1; j < line.length; j++) expect(line[j].x).toBeCloseTo(line[j - 1].x + line[j - 1].width, 6);
  });
});

describe('the box of a captions layer', () => {
  const props = (transcript: string | null) => Object.fromEntries(Object.entries(captions.props).map(([k, d]) => [k, (d as { default: unknown }).default])) as never as Parameters<NonNullable<typeof captions.bounds>>[0] & { transcript: string | null };
  const host = (words: string[]) => ({ asset: () => ({ version: 1, duration: 9, language: 'en', words: words.map((w, i) => ({ w, s: i * 0.3, e: i * 0.3 + 0.25 })) }) }) as never;

  it('is as tall as the group with the most lines', () => {
    const p = { ...props('t'), transcript: 't', width: 300, maxWords: 6, maxChars: 80 };
    const short = captions.bounds!(p, host(['one', 'two']))!;
    const tall = captions.bounds!(p, host(['several', 'words', 'that', 'need', 'many', 'lines']))!;
    expect(tall.h).toBeGreaterThan(short.h * 1.5);
    expect(short.h).toBeLessThan(p.size * 2.5);
  });
});
