// Several selected layers dragged together (plan C13): the same move in the frame, each layer moved
// as seen from its own parent.
import { describe, expect, it } from 'vitest';
import { deltaIn, movedPositions, type Affine } from '../src/move-many.ts';

const I: Affine = [1, 0, 0, 1, 0, 0];
const turned: Affine = [0, 1, -1, 0, 500, 300]; // a parent turned 90° clockwise, moved
const doubled: Affine = [2, 0, 0, 2, 0, 0];

describe('a move of several layers', () => {
  it('moves each by the drag, seen from its parent', () => {
    const out = movedPositions([{ pos0: [100, 100], parent: I }, { pos0: [10, 20], parent: turned }, { pos0: [0, 0], parent: doubled }], [0, 0], [30, 0]);
    expect(out[0]).toEqual([130, 100]);
    // 30 px to the right of the frame is 30 px "down" in a parent turned 90°
    expect(out[1]).toEqual([10, -10]);
    expect(out[2]).toEqual([15, 0]);
  });

  it('keeps to one axis with Shift, and a move and its reverse land where they started', () => {
    expect(movedPositions([{ pos0: [0, 0], parent: I }], [0, 0], [40, 12], true)).toEqual([[40, 0]]);
    const there = movedPositions([{ pos0: [5, 5], parent: turned }], [0, 0], [17, -9]);
    expect(movedPositions([{ pos0: there[0], parent: turned }], [17, -9], [0, 0])).toEqual([[5, 5]]);
    expect(deltaIn([0, 0, 0, 0, 0, 0], [3, 4])).toEqual([0, 0]);
  });
});

describe('a common box for several layers (plan K1)', async () => {
  const { commonBox, cornerScale, scaledAbout, turnedAbout, applyAffine } = await import('../src/move-many.ts');
  const mirrored: Affine = [-1, 0, 0, 1, 800, 0];
  const two = [
    { pos0: [100, 100] as [number, number], rot0: 0, scale0: [1, 1] as [number, number], parent: I },
    { pos0: [10, 20] as [number, number], rot0: 15, scale0: [2, 1] as [number, number], parent: turned },
  ];
  it('turns two layers round the common centre, each with it; or each round its own anchor', () => {
    const out = turnedAbout(two, [300, 100], 90);
    // the first's anchor goes a quarter turn round the pivot
    expect(out[0]).toEqual({ position: [300, -100], rotation: 90 });
    expect(out[1].rotation).toBe(105);
    // seen in the picture, the second's anchor went round the pivot too
    const w = applyAffine(turned, out[1].position), w0 = applyAffine(turned, two[1].pos0);
    expect(Math.hypot(w[0] - 300, w[1] - 100)).toBeCloseTo(Math.hypot(w0[0] - 300, w0[1] - 100), 1);
    expect(turnedAbout(two, [300, 100], 30, true).map((x) => x.position)).toEqual([[100, 100], [10, 20]]);
    // a mirroring parent turns its child the other way, so it turns the same way in the picture
    expect(turnedAbout([{ pos0: [0, 0], rot0: 10, scale0: [1, 1], parent: mirrored }], [0, 0], 20, true)[0].rotation).toBe(-10);
  });
  it('scales from the opposite corner or the centre, and swaps the factors on a layer turned a quarter', () => {
    const box = commonBox([[[0, 0], [100, 0], [100, 50], [0, 50]], [[200, 100], [300, 100], [300, 200], [200, 200]]]);
    expect(box).toEqual({ x: 0, y: 0, w: 300, h: 200 });
    expect(cornerScale(box, 2, [600, 300])).toEqual({ pivot: [0, 0], scale: [2, 1.5] });
    expect(cornerScale(box, 2, [600, 300], false, true).scale).toEqual([2, 2]);
    expect(cornerScale(box, 0, [-150, -100], true).pivot).toEqual([150, 100]);
    expect(cornerScale(box, 2, [0, 0]).scale).toEqual([0.01, 0.01]);
    const quarter = scaledAbout([{ pos0: [0, 0], rot0: 90, scale0: [1, 1], parent: I }, { pos0: [50, 50], rot0: 0, scale0: [1, 2], parent: doubled }], [0, 0], [2, 1]);
    expect(quarter[0].scale).toEqual([1, 2]);
    // inside a parent scaled twice, the anchor still moves by the picture's factor
    expect(quarter[1]).toEqual({ position: [100, 50], scale: [2, 2] });
  });
  it('turns twenty layers in different parents and back again: where they started, to the hundredth of a pixel', () => {
    const parents: Affine[] = [I, turned, doubled, mirrored, [0.8, 0.6, -0.6, 0.8, 40, -20]];
    const many = Array.from({ length: 20 }, (_, i) => ({ pos0: [i * 37 - 200, (i * 53) % 410 - 90] as [number, number], rot0: i * 7, scale0: [1, 1] as [number, number], parent: parents[i % parents.length] }));
    for (const deg of [30, 45, 90, 137.5]) {
      const there = turnedAbout(many, [321, 123], deg);
      const back = turnedAbout(many.map((l, i) => ({ ...l, pos0: there[i].position, rot0: there[i].rotation })), [321, 123], -deg);
      back.forEach((b, i) => {
        expect(b.rotation).toBe(many[i].rot0);
        expect(Math.abs(b.position[0] - many[i].pos0[0])).toBeLessThanOrEqual(0.011);
        expect(Math.abs(b.position[1] - many[i].pos0[1])).toBeLessThanOrEqual(0.011);
      });
      const grown = scaledAbout(many, [0, 0], [2, 2]), shrunk = scaledAbout(many.map((l, i) => ({ ...l, pos0: grown[i].position, scale0: grown[i].scale })), [0, 0], [0.5, 0.5]);
      shrunk.forEach((b, i) => { expect(b.scale).toEqual([1, 1]); expect(Math.abs(b.position[0] - many[i].pos0[0])).toBeLessThanOrEqual(0.011); });
    }
  });
});

describe('a gesture on several layers in a document (plan K1)', async () => {
  const { applyOps } = await import('@tramme/core');
  const { newProject } = await import('@tramme/project');
  const { transformManyOps, turnedAbout } = await import('../src/move-many.ts');
  it('writes the key at the time shown on an animated layer, the value on the others, in one change undone in one', () => {
    const doc = newProject({ name: 'K1', width: 1280, height: 720, fps: 30, duration: 4 }).doc;
    const c = doc.compositions.main;
    c.layers.g = { type: 'group', transform: { position: [400, 300], rotation: 30 }, children: ['in'], props: {} } as never;
    c.layers.in = { type: 'shape.rect', transform: { position: [50, 0], rotation: { $k: [{ t: 0, v: 0 }, { t: 2, v: 90 }] } }, props: { size: [80, 80] } } as never;
    c.layers.out = { type: 'shape.rect', transform: { position: [900, 300] }, props: { size: [80, 80] } } as never;
    c.order.push('g', 'out');
    const turned = turnedAbout([{ pos0: [400, 300], rot0: 30, scale0: [1, 1], parent: [1, 0, 0, 1, 0, 0] }, { pos0: [900, 300], rot0: 0, scale0: [1, 1], parent: [1, 0, 0, 1, 0, 0] }], [650, 300], 90);
    const ops = transformManyOps(doc, 'main', [{ id: 'g', ...turned[0] }, { id: 'out', ...turned[1] }, { id: 'in', rotation: 45 }], 1);
    const r = applyOps(doc, ops), l = r.doc.compositions.main.layers;
    expect(l.g.transform).toMatchObject({ position: [650, 50], rotation: 120 });
    expect(l.out.transform).toMatchObject({ position: [650, 550], rotation: 90 });
    expect((l.in.transform!.rotation as { $k: { t: number; v: number }[] }).$k.map((k) => [k.t, k.v])).toEqual([[0, 0], [1, 45], [2, 90]]);
    expect(applyOps(r.doc, r.inverse).doc).toEqual(doc);
  });
});

describe('aligning and spacing (plan K4)', async () => {
  const { alignTarget, alignToMoves, distributeMoves, sameSizeScales } = await import('../src/move-many.ts');
  const boxes = [{ x: 100, y: 100, w: 50, h: 50 }, { x: 300, y: 200, w: 100, h: 20 }, { x: 180, y: 400, w: 20, h: 80 }];
  const frame = { width: 1280, height: 720 }, safe = { x: 64, y: 36, w: 1152, h: 648 };
  it('aligns to the selection, the frame, the safe zone or the key layer', () => {
    expect(alignToMoves(boxes, 'left', alignTarget(boxes, 'selection', frame, safe))).toEqual([[0, 0], [-200, 0], [-80, 0]]);
    expect(alignToMoves(boxes, 'right', alignTarget(boxes, 'frame', frame, safe))[0]).toEqual([1130, 0]);
    expect(alignToMoves(boxes, 'top', alignTarget(boxes, 'safe', frame, safe))[1]).toEqual([0, -164]);
    // the key layer (the first chosen) stays, the others meet its middle
    expect(alignToMoves(boxes, 'vcenter', alignTarget(boxes, 'key', frame, safe))).toEqual([[0, 0], [0, -85], [0, -315]]);
    // a single layer: the frame, whatever is asked
    expect(alignTarget([boxes[0]], 'selection', frame, safe)).toEqual({ x: 0, y: 0, w: 1280, h: 720 });
  });
  it('spaces evenly between the first and the last, or across the frame', () => {
    // widths 50 + 20 + 100 = 170 over 100..400: two gaps of 65
    expect(distributeMoves(boxes, 'x')).toEqual([[0, 0], [0, 0], [35, 0]]);
    expect(distributeMoves(boxes.slice(0, 2), 'x')).toEqual([[0, 0], [0, 0]]);
    const across = distributeMoves(boxes, 'y', { x: 0, y: 0, w: 1280, h: 720 });
    expect(across[0]).toEqual([0, -100]);
    expect(across[2][1] + boxes[2].y + boxes[2].h).toBeCloseTo(720, 6);
  });
  it('gives the same width or height, in proportion or not', () => {
    expect(sameSizeScales(boxes, [[1, 1], [2, 1], [1, 1]], 'w', 100)).toEqual([[2, 1], [2, 1], [5, 1]]);
    expect(sameSizeScales(boxes, [[1, 1], [1, 1], [1, 1]], 'h', 40, true)[2]).toEqual([0.5, 0.5]);
  });
});
