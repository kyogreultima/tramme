import { describe, expect, it } from 'vitest';
import { charactersOf, isWords, linesOf, readCtc, readSize } from '../src/index.ts';

const A = { thresh: 0.3, box: 0.6, unclip: 1.5 };

describe('the lines of text of a picture', () => {
  it('reads a picture with its long side brought to the size, both sides a multiple of 32', () => {
    expect(readSize(1920, 1080, 960)).toEqual([960, 544]);
    expect(readSize(100, 3000, 960)).toEqual([32, 960]);
  });

  it('joins the likely pixels into lines, keeps the confident ones and grows them back', () => {
    const w = 40, h = 20, prob = new Float32Array(w * h);
    // a line 20 × 4 px, sure of itself, and a speck of 2 × 2 px
    for (let y = 8; y < 12; y++) for (let x = 10; x < 30; x++) prob[y * w + x] = 0.9;
    for (let y = 2; y < 4; y++) for (let x = 2; x < 4; x++) prob[y * w + x] = 0.9;
    // a faint stretch: found above the threshold, too unsure to keep
    for (let y = 15; y < 19; y++) for (let x = 5; x < 35; x++) prob[y * w + x] = 0.4;
    const lines = linesOf(prob, w, h, A);
    expect(lines).toHaveLength(1);
    const [l] = lines, grow = (80 * 1.5) / (2 * 24);
    expect(l.x * w).toBeCloseTo(10 - grow);
    expect(l.w * w).toBeCloseTo(20 + 2 * grow);
    expect(l.y * h).toBeCloseTo(8 - grow);
  });

  it('reads the characters of a recognizer from its inference.yml', () => {
    const yml = "PostProcess:\n  name: CTCLabelDecode\n  character_dict:\n  - '0'\n  - a\n  - ''''\n  - \"\u00e9\"\n  - b\nOther: 1\n";
    expect(charactersOf(yml)).toEqual(['0', 'a', "'", 'é', 'b']);
    expect(charactersOf('nothing')).toEqual([]);
  });

  it('decodes a CTC reading: blanks and repeats dropped, the last class a space', () => {
    const chars = ['a', 'b'], classes = 4;
    // a a _ b b _ space a: "ab a"
    const steps = [1, 1, 0, 2, 2, 0, 3, 1];
    const probs = new Float32Array(steps.length * classes);
    steps.forEach((c, s) => { probs[s * classes + c] = 0.9; });
    expect(readCtc(probs, steps.length, classes, chars)).toEqual({ text: 'ab a', score: expect.closeTo(0.9) });
  });

  it('keeps what reads as words: two different letters or digits, read with confidence', () => {
    expect(isWords({ text: 'NASA', score: 0.99 })).toBe(true);
    expect(isWords({ text: '1M3-581', score: 0.95 })).toBe(true);
    expect(isWords({ text: '000', score: 0.92 })).toBe(false);
    expect(isWords({ text: 'be', score: 0.42 })).toBe(false);
    expect(isWords({ text: ':', score: 0.99 })).toBe(false);
  });
});
