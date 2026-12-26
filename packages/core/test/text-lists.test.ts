import { describe, expect, it } from 'vitest';
import { animatorStates, layoutTextBox } from '../src/index.ts';

const measure = (s: string, size: number) => s.length * size * 0.5;
const base = { size: 20, lineHeight: 1.2, align: 'left' as const };

describe('lists in a text (plan I14)', () => {
  it('numbers each paragraph, indents it, and lines up its second line under its text', () => {
    const l = layoutTextBox({ ...base, text: 'One short\nA second item long enough to wrap\nThree', width: 200, list: 'numbered', listIndent: 1.5 }, measure);
    expect(l.markers!.map((m) => m.text)).toEqual(['1.', '2.', '3.']);
    // every line of an item starts 30 px in (1.5 em of 20 px), so the second line of item 2 sits under its text
    expect(l.lines.every((x) => x.x === 30)).toBe(true);
    const second = l.lines.filter((x) => x.paragraph === 1);
    expect(second.length).toBeGreaterThan(1);
    // each line keeps to the width its indent leaves
    expect(second.every((x) => x.width <= 170 + 0.01)).toBe(true);
    // the marks right-aligned in the margin, on their item's first line
    expect(l.markers!.map((m) => [m.x, m.y])).toEqual([[22, 0], [22, l.lines[1].y], [22, l.lines[l.lines.length - 1].y]]);
  });
  it('gives a bullet of choice, and skips blank lines between items', () => {
    const l = layoutTextBox({ ...base, text: 'Apples\n\nPears', list: 'bullet', bullet: '–' }, measure);
    expect(l.markers!.map((m) => [m.text, m.line])).toEqual([['–', 0], ['–', 2]]);
    expect(l.lines[0].x).toBeCloseTo(28, 9);
  });
  it('moves an item as one piece for an animator by item', () => {
    const letters = [0, 0, 0, 1, 1].map((item, i) => ({ word: i, line: item, item }));
    const st = animatorStates([{ unit: 'item', start: 0, end: 0.5, values: { opacity: 0 } }], { letter: 5, word: 5, line: 2, item: 2 }, (i) => letters[i], 0);
    // the first item covered, the second not: its letters together
    expect(new Set(st.slice(0, 3).map((s) => s.opacity)).size).toBe(1);
    expect(st[0].opacity).not.toBe(st[3].opacity);
  });
});
