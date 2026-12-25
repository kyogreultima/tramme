import { describe, expect, it } from 'vitest';
import { textAnimators } from '@tramme/core';
import { animatorBands, movedAnimators } from '../src/animator-bands.ts';

describe('text animation bands (plan I5.4)', () => {
  const list = [...textAnimators('drop-letters', 60), ...textAnimators('sink-letters', 60), ...textAnimators('wave', 60)];
  it('one band per text animation: an entrance from the start, an exit up to the end, a loop over its first run', () => {
    const bands = animatorBands(list, 5);
    expect(bands.map((b) => [b.role, b.from, b.to, b.indices.length])).toEqual([['in', 0, 1.1, 2], ['out', 4.1, 5, 1], ['loop', 0, 1.2, 1]]);
  });
  it('moves a band and stretches it, its animators together, an exit keeping its end', () => {
    const [drop, sink] = animatorBands(list, 5);
    const later = movedAnimators(list, drop, 0.5, 2);
    expect(later.slice(0, 2).map((a) => [a.time!.at, a.time!.duration])).toEqual([[0.5, 2.2], [0.5, 2.2]]);
    expect(later.slice(2)).toEqual(list.slice(2));
    const longer = movedAnimators(list, sink, 0, 2);
    expect(longer[2].time).toEqual({ ...list[2].time, duration: 1.8 });
    expect(animatorBands(longer, 5)[1]).toMatchObject({ from: 3.2, to: 5 });
    // never before the clip
    expect(movedAnimators(list, drop, -3)[0].time!.at).toBe(0);
  });
});
