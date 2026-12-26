// The film watched full screen (plan K21): the social interface drawn over it, inside the areas its app covers, and the
// way a phone turns for it.

import { describe, expect, it } from 'vitest';
import { interfaceShapes, orientationOf, WATCH_UIS } from '../src/watch.ts';
import { DESTINATIONS } from '../src/destinations.ts';

describe('watching the film (plan K21)', () => {
  it('draws nothing without an interface', () => {
    expect(interfaceShapes('none', { width: 1080, height: 1920 })).toEqual([]);
  });
  it('draws each social interface inside the areas its app covers, never over the middle of the frame', () => {
    const c = { width: 1080, height: 1920 };
    for (const ui of WATCH_UIS.filter((x) => x !== 'none')) {
      const hidden = DESTINATIONS.find((d) => d.id === ui)!.hidden!, shapes = interfaceShapes(ui, c);
      expect(shapes.filter((s) => s.kind === 'button')).toHaveLength(4);
      for (const s of shapes) {
        const inTop = s.y + s.h <= hidden.top * c.height, inRight = s.x >= c.width * (1 - hidden.right) - 1, inBottom = s.y >= c.height * (1 - hidden.bottom) - 1;
        // the buttons sit in the right column; the bar at the top; the caption at the bottom
        expect(inTop || inRight || inBottom, `${ui} ${s.kind}`).toBe(true);
        expect(s.x >= 0 && s.y >= 0 && s.x + s.w <= c.width && s.y + s.h <= c.height).toBe(true);
      }
    }
  });
  it('turns a phone the way the film is', () => {
    expect(orientationOf({ width: 1920, height: 1080 })).toBe('landscape');
    expect(orientationOf({ width: 1080, height: 1920 })).toBe('portrait');
  });
});
