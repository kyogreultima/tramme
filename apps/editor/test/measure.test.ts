// Measuring in the picture (plan K19): the gaps between two boxes, a position as text and back, a position pasted.

import { describe, expect, it } from 'vitest';
import { applyOps } from '@tramme/core';
import { newProject } from '@tramme/project';
import { editorRegistry } from '../src/vocabulary.ts';
import { colourPropOf, frameRect, measureGaps, parsePosition, pastePositionOps, positionText } from '../src/measure.ts';

describe('measuring (plan K19)', () => {
  it('measures the one gap between two boxes apart, across where they face each other', () => {
    const g = measureGaps({ x: 0, y: 0, w: 100, h: 100 }, { x: 150, y: 50, w: 100, h: 100 });
    expect(g).toEqual([{ axis: 'x', length: 50, from: [100, 75], to: [150, 75] }]);
    const v = measureGaps({ x: 0, y: 0, w: 100, h: 100 }, { x: 20, y: 130, w: 40, h: 10 });
    expect(v).toEqual([{ axis: 'y', length: 30, from: [40, 100], to: [40, 130] }]);
  });
  it('measures the four gaps to the frame around a box inside it', () => {
    const g = measureGaps({ x: 100, y: 50, w: 200, h: 100 }, frameRect({ width: 1280, height: 720 }));
    expect(g.map((x) => [x.axis, x.length])).toEqual([['x', 100], ['x', 980], ['y', 50], ['y', 570]]);
  });
  it('measures nothing along an axis where the boxes overlap without one holding the other', () => {
    expect(measureGaps({ x: 0, y: 0, w: 100, h: 100 }, { x: 50, y: 50, w: 100, h: 100 })).toEqual([]);
  });
  it('writes a position as text and reads it back, French decimals too', () => {
    expect(positionText([640.123, 360])).toBe('640.12, 360');
    expect(parsePosition('640.12, 360')).toEqual([640.12, 360]);
    expect(parsePosition('[12,5; 7]')).toEqual([12.5, 7]);
    expect(parsePosition('nothing')).toBeNull();
  });
  it('pastes a position outright, and as a key where it is animated', () => {
    const { doc } = newProject({ name: 'M', width: 1280, height: 720, fps: 30, duration: 4 });
    const c = Object.keys(doc.compositions)[0];
    doc.compositions[c].layers = {
      a: { type: 'shape.rect', transform: { position: [0, 0] }, props: {} },
      b: { type: 'shape.rect', transform: { position: { $k: [{ t: 0, v: [0, 0] }, { t: 2, v: [100, 0] }] } }, props: {} },
    } as never;
    doc.compositions[c].order = ['a', 'b'];
    const after = applyOps(doc, pastePositionOps(doc, c, ['a', 'b'], [640, 360], 1)).doc;
    expect(after.compositions[c]?.layers.a?.transform?.position).toEqual([640, 360]);
    const keys = (after.compositions[c]?.layers.b?.transform?.position as { $k: { t: number; v: number[] }[] }).$k;
    expect(keys.find((k) => k.t === 1)?.v).toEqual([640, 360]);
  });
  it('gives a picked colour to the fill of a shape', () => {
    const reg = editorRegistry();
    expect(colourPropOf(reg, 'shape.rect')).toBe('fill');
    expect(colourPropOf(reg, 'nothing.here')).toBeNull();
  });
});
