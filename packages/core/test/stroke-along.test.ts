import { describe, expect, it } from 'vitest';
import { alongPieces, drawnPathOf, stopColor, withHeads } from '../src/index.ts';

const line = { v: [[0, 0], [100, 0]] as [number, number][], closed: false };

describe('heads on a path (plan J3.2)', () => {
  it('puts the arrow\'s heads on an open path, none on a closed one', () => {
    const h = withHeads(line, 'triangle', 'open', 20);
    expect(h.contours).toHaveLength(2);
    expect(h.contours![1].v[1]).toEqual([100, 0]);
    expect(withHeads({ ...line, closed: true }, 'open', 'open', 20).contours).toBeUndefined();
    expect(drawnPathOf({ path: line, endHead: 'bar', headSize: 10 }).contours![0].v).toEqual([[100, 6], [100, -6]]);
    expect(drawnPathOf({ path: line })).toBe(line);
  });
});

describe('a gradient along the stroke (plan J3.2)', () => {
  const stops: [number, string][] = [[0, '#000000'], [1, '#ffffff']];
  it('reads a gradient\'s colour at a point of it', () => {
    expect(stopColor(stops, 0)).toBe('#000000');
    expect(stopColor(stops, 1)).toBe('#ffffff');
    expect(stopColor([[1, '#ff0000'], [0, '#0000ff']], 0)).toBe('#0000ff');
  });
  it('cuts the outline into pieces that go from the first colour to the last', () => {
    const pieces = alongPieces(line, stops, null);
    expect(pieces.length).toBe(25);
    expect(pieces[0].a).toEqual([0, 0]);
    expect(pieces.at(-1)!.b[0]).toBeCloseTo(100, 6);
    expect(pieces[0].color).not.toBe(pieces.at(-1)!.color);
  });
  it('keeps to the runs a trim leaves', () => {
    const pieces = alongPieces(line, stops, [[0.5, 1]]);
    expect(pieces[0].a[0]).toBeCloseTo(50, 6);
    expect(pieces.every((x) => x.a[0] >= 50 - 1e-9)).toBe(true);
  });
});

import { profileAt, taperedStroke } from '../src/index.ts';

describe('a stroke whose width changes along it (plan J3.3)', () => {
  it('reads its width from its profile', () => {
    expect(profileAt('even', 0.3, 0.1)).toBe(1);
    expect(profileAt('start', 0, 0.1)).toBeCloseTo(0.1, 9);
    expect(profileAt('end', 0, 0.1)).toBe(1);
    expect(profileAt('both', 0.5, 0)).toBe(1);
    expect(profileAt('middle', 0.5, 0)).toBeCloseTo(0, 9);
  });
  it('makes the stroke a shape, thin where the profile says', () => {
    const body = taperedStroke(line, 20, 'start', 0, null)!;
    expect(body.closed).toBe(true);
    // the start a point, the end 20 px across
    expect(body.v[0]).toEqual([0, 0]);
    const n = body.v.length / 2;
    expect(Math.abs(body.v[n - 1][1] - body.v[n][1])).toBeCloseTo(20, 6);
    // one contour per run of a trim or dashes
    expect(taperedStroke(line, 20, 'both', 0.2, [[0, 0.3], [0.6, 1]])!.contours).toHaveLength(1);
  });
});
