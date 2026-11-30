import { describe, expect, it } from 'vitest';
import { angleOfDrag, fieldDelays, timeVolume, volumeNumber } from '../src/index.ts';

describe('the volume of a time field', () => {
  const row = (d: number[]) => d;

  it('orders the elements by their delay and brings the values to 0..1 together', () => {
    const v = timeVolume([row([0, 5, 10]), row([0, 0, 5]), row([10, 10, 10])], [0.4, 0.8, 0]);
    expect(v.order).toEqual([2, 0, 1]);
    expect(v.cells).toEqual([[1, 1, 1], [0, 0.5, 1], [0, 0, 0.5]]);
    // nothing moves: the middle everywhere
    expect(timeVolume([[3, 3], [3, 3]], [0, 1]).cells).toEqual([[0.5, 0.5], [0.5, 0.5]]);
  });

  it('gives each element the delay the field gives it', () => {
    const corners = [[0, 0], [100, 0], [100, 100], [0, 100]] as [number, number][];
    const els = [{ id: 'a', pos: [0, 50] as [number, number], index: 0 }, { id: 'b', pos: [100, 50] as [number, number], index: 1 }];
    expect(fieldDelays({ mode: 'angle', amount: 1, angle: 0 }, els, corners)).toEqual([0, 1]);
    const back = fieldDelays({ mode: 'angle', amount: 1, angle: 180 }, els, corners);
    expect(back[0]).toBeCloseTo(1);
    expect(back[1]).toBeCloseTo(0);
    expect(fieldDelays({ mode: 'rank', amount: 0.2, from: 'last' }, els, corners)).toEqual([0.2, 0]);
    expect(fieldDelays({ mode: 'distance', amount: 1 }, els, corners, [0, 50])[0]).toBe(0);
  });

  it('reads any value as one number, and a drag as the direction the modifier reads', () => {
    expect(volumeNumber(2)).toBe(2);
    expect(volumeNumber([3, 4])).toBe(5);
    expect(volumeNumber('#FFFFFF')).toBeCloseTo(1);
    expect(volumeNumber('none')).toBeNaN();
    expect(angleOfDrag(1, 0)).toBe(0);
    expect(angleOfDrag(0, 1)).toBe(90);
    expect(angleOfDrag(-1, 0)).toBe(180);
    expect(angleOfDrag(0, -1)).toBe(270);
  });
});
