// Drawing tools (plan K12): keys, boxes dragged, lines and arrows, a stroke by hand made smooth, the pen's points.

import { describe, expect, it } from 'vitest';
import { dragBox, drawnLayer, intoLayer, lineShape, pencilPath, penPath, snap45, toolForKey } from '../src/draw-tools.ts';

const k = (key: string, o: { shift?: boolean; ctrl?: boolean } = {}) => ({ key, shiftKey: !!o.shift, ctrlKey: !!o.ctrl, metaKey: false, altKey: false });

describe('drawing tools (plan K12)', () => {
  it('chooses a tool by its key, Shift+L going from the line to the arrow', () => {
    expect([toolForKey(k('r'), 'select'), toolForKey(k('E'), 'select'), toolForKey(k('v'), 'rect'), toolForKey(k('h'), 'select')]).toEqual(['rect', 'ellipse', 'select', 'hand']);
    expect(toolForKey(k('L', { shift: true }), 'select')).toBe('line');
    expect(toolForKey(k('L', { shift: true }), 'line')).toBe('arrow');
    expect(toolForKey(k('l'), 'select')).toBeNull();
    expect(toolForKey(k('r', { ctrl: true }), 'select')).toBeNull();
    expect(toolForKey(k('q'), 'select')).toBeNull();
  });
  it('drags a box, even with Shift, from its middle with Alt', () => {
    expect(dragBox([100, 100], [300, 200])).toEqual({ position: [200, 150], size: [200, 100] });
    expect(dragBox([100, 100], [300, 200], { even: true })).toEqual({ position: [200, 200], size: [200, 200] });
    expect(dragBox([100, 100], [150, 120], { fromMiddle: true })).toEqual({ position: [100, 100], size: [100, 40] });
    expect(dragBox([300, 200], [100, 100])).toEqual({ position: [200, 150], size: [200, 100] });
  });
  it('draws a line, at 45° steps with Shift, and an arrow with its head', () => {
    const l = lineShape([0, 0], [100, 10], { snap: true });
    expect(l.path.v.map((p) => p.map((x) => Math.round(x)))).toEqual([[-50, 0], [50, 0]]);
    expect(l.position.map((x) => Math.round(x))).toEqual([50, 0]);
    const a = lineShape([0, 0], [100, 0], { arrow: true, head: 20 });
    expect(a.path.v.length).toBe(5);
    expect(a.path.v[1]).toEqual(a.path.v[3]);
  });
  it('smooths a stroke by hand, and closes it when it ends where it began', () => {
    const pts: [number, number][] = Array.from({ length: 60 }, (_, i) => [100 + 50 * Math.cos((i / 59) * Math.PI * 2), 100 + 50 * Math.sin((i / 59) * Math.PI * 2)]);
    const loop = pencilPath(pts)!;
    expect(loop.path.closed).toBe(true);
    expect(loop.path.v.length).toBeLessThan(60);
    expect(loop.position.map((x) => Math.round(x))).toEqual([100, 100]);
    const line = pencilPath([[0, 0], [50, 1], [100, 0]])!;
    expect(line.path.closed).toBe(false);
    expect(line.path.i![0]).toEqual([0, 0]);
  });
  it('makes the pen\'s points a path, a dragged point smooth', () => {
    const p = penPath([{ p: [0, 0] }, { p: [100, 0], out: [120, 30] }, { p: [100, 100] }], true);
    expect(p.path.closed).toBe(true);
    expect(p.path.o![1]).toEqual([20, 30]);
    expect(p.path.i![1]).toEqual([-20, -30]);
  });
  it('outlines a line in the ink colour, fills a closed shape', () => {
    const base = { type: 'shape.path', name: 'Path', transform: { position: [0, 0] }, props: { fill: '#2EC4B6' } };
    const open = drawnLayer(base, { node: 'shape.path', position: [10, 20], path: { v: [[0, 0], [1, 1]], closed: false }, filled: false }, '#111111');
    expect(open.props).toMatchObject({ fill: null, stroke: '#111111', lineCap: 'round' });
    expect(open.transform!.position).toEqual([10, 20]);
    const rect = drawnLayer({ type: 'shape.rect', props: { size: [10, 10] } }, { node: 'shape.rect', position: [5, 5], size: [80.4, 40.6] }, '#000');
    expect(rect.props!.size).toEqual([80, 41]);
  });
});

describe('the pen (plan J7.1)', () => {
  it('snaps a point or a handle to the nearest 45°, as far away', () => {
    expect(snap45([0, 0], [100, 8])).toEqual([100.3195, 0]);
    const d = snap45([10, 10], [60, 70]);
    expect(d[0] - 10).toBeCloseTo(d[1] - 10, 3);
  });
  it('breaks a point\'s handle with Alt: the curve comes in straight', () => {
    const smooth = penPath([{ p: [0, 0] }, { p: [100, 0], out: [130, 30] }, { p: [100, 100] }], false).path;
    const broken = penPath([{ p: [0, 0] }, { p: [100, 0], out: [130, 30], broken: true }, { p: [100, 100] }], false).path;
    expect(smooth.i?.[1]).toEqual([-30, -30]);
    expect(broken.i?.[1]).toEqual([0, 0]);
    expect(broken.o?.[1]).toEqual([30, 30]);
  });
  it('carries a drawn path into a layer\'s own space, closed', () => {
    // a layer at (200, 100), turned a quarter: its inverse
    const m = { a: 0, b: -1, c: 1, d: 0, e: -100, f: 200 };
    const out = intoLayer({ v: [[-10, 0], [10, 0], [0, 10]], o: [[5, 0], [0, 0], [0, 0]], closed: false }, [200, 100], m);
    expect(out.closed).toBe(true);
    expect(out.v[0]).toEqual([0, 10]);
    expect(out.o?.[0]).toEqual([0, -5]);
  });
});
