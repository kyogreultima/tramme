// plan F12.2: ten end screens, the platform's element slots in 16:9 and round, inside the safe area and out of a vertical app's interface
import { describe, expect, it } from 'vitest';
import { applyOps, safeArea } from '@tramme/core';
import { newProject } from '@tramme/project';
import { END_SCREENS, endScreenOps, usableArea } from '../src/end-screens.ts';
import { DESTINATIONS } from '../src/destinations.ts';
import { editorRegistry } from '../src/vocabulary.ts';
import { FORMATS } from './one-click-inputs.ts';

const reg = editorRegistry();

describe('the end screens', () => {
  it('are ten', () => {
    expect(END_SCREENS).toHaveLength(10);
    expect(new Set(END_SCREENS.map((x) => x.id)).size).toBe(10);
  });

  it('keep out of what a vertical app covers, and inside the safe area otherwise', () => {
    const ui = DESTINATIONS.find((d) => d.id === 'short')!.hidden!;
    const tall = usableArea(1080, 1920);
    expect(tall.y).toBeGreaterThanOrEqual(1920 * ui.top - 1e-6);
    expect(tall.y + tall.h).toBeLessThanOrEqual(1920 * (1 - ui.bottom) + 1e-6);
    expect(tall.x + tall.w).toBeLessThanOrEqual(1080 * (1 - ui.right) + 1e-6);
    expect(usableArea(1920, 1080)).toEqual(safeArea(1920, 1080));
  });

  it('put every slot inside that area: the videos in 16:9, the subscribe button round', () => {
    for (const [w, h] of FORMATS) for (const x of END_SCREENS) {
      const doc = newProject({ name: 'T', width: w, height: h, fps: 30, duration: 12 }).doc;
      const { ops, slots } = endScreenOps(doc, doc.root, reg, x.id, { subtitle: '@tramme', items: 'a\nb\nc' }, 2, 10);
      const R = usableArea(w, h);
      for (const s of slots) {
        const [sx, sy, sw, sh] = s.box;
        expect(sx >= R.x - 1 && sy >= R.y - 1 && sx + sw <= R.x + R.w + 1 && sy + sh <= R.y + R.h + 1, `${x.id} ${w}x${h} ${s.kind}`).toBe(true);
        if (s.kind === 'subscribe') expect(sw).toBe(sh);
        else expect(sw / sh).toBeCloseTo(16 / 9, 1);
      }
      const next = applyOps(doc, ops).doc, added = Object.values(next.compositions[next.root].layers);
      for (const l of added) expect([l.in, l.out], x.id).toEqual([2, 12]);
    }
  });

  it('last 5 to 20 seconds', () => {
    const doc = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 40 }).doc;
    for (const [asked, got] of [[2, 5], [30, 20], [12, 12]]) {
      const next = applyOps(doc, endScreenOps(doc, doc.root, reg, 'two-videos', {}, 0, asked).ops).doc;
      expect(Object.values(next.compositions[next.root].layers)[0].out).toBe(got);
    }
  });
});
