// Snapping in the picture (plan K2): edges and middles of the frame and the other layers, safe zones and guides,
// equal gaps, the same size, 15° turns; and 500 layers compared quickly.
import { describe, expect, it } from 'vitest';
import { snapAngle, snapMove, snapResize, snapTargets, type Box } from '../src/snap-picture.ts';

const frame = { width: 1280, height: 720 };
describe('snapping in the picture', () => {
  it('lands an edge or a middle on the frame or another layer, within the threshold only', () => {
    const t = snapTargets(frame, [{ x: 100, y: 100, w: 200, h: 100 }]);
    const box: Box = { x: 500, y: 400, w: 100, h: 50 };
    // its middle near the frame's middle (640): 590 + 50
    expect(snapMove(box, [87, 0], t, 6).delta).toEqual([90, 0]);
    // its left edge near the other layer's right edge (300), its top near its top (100)
    const r = snapMove(box, [-196, -297], t, 6);
    expect(r.delta).toEqual([-200, -300]);
    expect(r.lines.map((l) => [l.axis, l.at])).toEqual(expect.arrayContaining([['x', 300], ['y', 100]]));
    // too far: the move as it is
    expect(snapMove(box, [-150, 33], t, 6).delta).toEqual([-150, 33]);
  });
  it('uses the safe zones and the guides', () => {
    const t = snapTargets(frame, [], { xs: [333] }, [{ x: 64, y: 36, w: 1152, h: 648 }]);
    expect(snapMove({ x: 0, y: 200, w: 10, h: 10 }, [62, 0], t, 6).delta).toEqual([64, 0]);
    expect(snapMove({ x: 0, y: 200, w: 10, h: 10 }, [331, 0], t, 6).delta).toEqual([333, 0]);
  });
  it('puts a box at equal gaps between its two neighbours, and shows both gaps', () => {
    const t = snapTargets(frame, [{ x: 100, y: 300, w: 100, h: 100 }, { x: 500, y: 300, w: 100, h: 100 }]);
    // room 300 for a box of 100: 100 on each side, so x = 300
    const r = snapMove({ x: 0, y: 320, w: 100, h: 40 }, [296, 0], t, 6);
    expect(r.delta[0]).toBe(300);
    expect(r.gaps.map((g) => g.length)).toEqual([100, 100]);
  });
  it('resizes onto an edge or to the size of another layer', () => {
    const t = snapTargets(frame, [{ x: 900, y: 0, w: 240, h: 80 }]);
    // its right edge onto the other's left (900)
    expect(snapResize({ x: 600, y: 300, w: 297, h: 50 }, [1, 0], t, 6).box).toMatchObject({ x: 600, w: 300 });
    // the same width as the other (240), dragging the left edge
    expect(snapResize({ x: 400, y: 500, w: 243, h: 50 }, [-1, 0], t, 6).box).toMatchObject({ x: 403, w: 240 });
  });
  it('turns onto 15° steps when near', () => {
    expect(snapAngle(43.5)).toBe(45);
    expect(snapAngle(40)).toBe(40);
    expect(snapAngle(-89)).toBe(-90);
  });
  it('compares a move among 500 layers quickly, the targets made once', () => {
    const boxes = Array.from({ length: 500 }, (_, i) => ({ x: (i * 37) % 1200, y: (i * 53) % 700, w: 40 + (i % 9) * 10, h: 30 + (i % 7) * 10 }));
    const t = snapTargets(frame, boxes);
    const t0 = performance.now();
    for (let i = 0; i < 120; i++) snapMove({ x: 10, y: 10, w: 80, h: 60 }, [i * 3.3, i * 1.7], t, 6);
    // two seconds of pointer moves at 60 a second, well under a frame each
    expect((performance.now() - t0) / 120).toBeLessThan(8);
  });
});
