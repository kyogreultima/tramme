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

describe('columns and tab stops (plan I14)', () => {
  it('sets six lines on two columns of three', () => {
    const l = layoutTextBox({ ...base, text: 'one\ntwo\nthree\nfour\nfive\nsix', width: 430, columns: 2, columnGap: 1.5 }, measure);
    // each column (430 - 30) / 2 = 200 wide, the second 30 px after the first
    expect(l.column).toBe(200);
    expect(l.lines.map((x) => [x.text, x.x, x.y])).toEqual([['one', 0, 0], ['two', 0, 24], ['three', 0, 48], ['four', 230, 0], ['five', 230, 24], ['six', 230, 48]]);
    expect(l.box.h).toBeCloseTo(68, 9);
    // given a height, each column filled to it in turn
    const tall = layoutTextBox({ ...base, text: 'a\nb\nc\nd\ne', width: 430, height: 70, columns: 2 }, measure);
    expect(tall.lines.map((x) => x.x > 100)).toEqual([false, false, false, true, true]);
  });
  it('aligns a column of prices on its tab stops', () => {
    const l = layoutTextBox({ ...base, text: 'Tea\t2,50 €\nHot chocolate\t3,80 €', tabSize: 8 }, measure);
    const prices = l.lines.filter((x) => /€/.test(x.text));
    // "Tea" (30 px) to the first stop (160), "Hot chocolate" (130 px) too
    expect(prices.map((x) => x.x)).toEqual([160, 160]);
    expect(prices.map((x) => [x.from, x.to])).toEqual([[4, 10], [25, 31]]);
    expect(l.lines.filter((x) => !/€/.test(x.text)).map((x) => x.y)).toEqual([0, 24]);
    // a cell past a stop goes to the next one
    const far = layoutTextBox({ ...base, text: 'A rather long name here\tX', tabSize: 8 }, measure);
    expect(far.lines.map((x) => x.x)).toEqual([0, 320]);
  });
});

describe('a drop cap (plan I14)', () => {
  it('rises as tall as its lines, the lines beside it indented, the third back at the margin', () => {
    const text = 'Once upon a time there was a small town by a river where every morning the bakers sang and the boats came in.';
    const l = layoutTextBox({ ...base, text, width: 300, dropCap: 2 }, measure);
    const cap = l.dropCap!;
    expect(cap.text).toBe('O');
    // its capitals from the first line's to the second line's baseline: 0.72 of its size = 24 + 0.72 × 20
    expect(cap.size * 0.72).toBeCloseTo(24 + 14.4, 6);
    expect([cap.x, cap.y]).toEqual([0, 24]);
    // the first line starts after it, without its letter
    expect(l.lines[0].text.startsWith('nce')).toBe(true);
    expect(l.lines[0].from).toBe(1);
    const capW = cap.size * 0.5 + 3;
    expect(l.lines[0].x).toBeCloseTo(capW, 6);
    expect(l.lines[1].x).toBeCloseTo(capW, 6);
    expect(l.lines[2].x).toBe(0);
    expect(layoutTextBox({ ...base, text, width: 300 }, measure).dropCap).toBeUndefined();
  });
});
