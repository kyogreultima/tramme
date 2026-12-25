// The thirty text animations (plan I5.3), drawn in Chrome: each moves the text where it should, shows it, and
// leaves it exactly as the plain text draws it at rest (an entrance after its sweep, an exit before its own,
// a loop where each run starts again). Contributors without Chrome skip it (CHROME_PATH points to one).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TEXT_ANIMATIONS, textAnimators } from '@tramme/core';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 640, H = 360, SIZE = 72;
const doc = (animators?: unknown) => ({
  schema: 'tramme/1', meta: { title: 'text animations' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 4, background: '#000000', motionBlur: { samples: 1, shutter: 0 }, order: ['a'], layers: {
    a: { type: 'text', in: 0, out: 4, transform: { position: [W / 2, H / 2] }, props: { text: 'Words in motion\nline two', size: SIZE, color: '#FFFFFF', align: 'center', ...(animators ? { animators } : {}) } },
  } } },
});

describe.skipIf(!CHROME)('thirty text animations in Chrome', () => {
  let page: AuditPage;
  let plain: Uint8Array | number[];
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); plain = await still(doc(), 1); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const still = async (d: unknown, t: number) => {
    await page.call('open', d, { raster: 'cpu' });
    const r = await page.call('still', t);
    expect(r.errors).toEqual([]);
    return page.pixels(r.url, W, H);
  };
  const differ = (a: ArrayLike<number>, b: ArrayLike<number>) => { let n = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 8) n++; return n; };
  const ink = (a: ArrayLike<number>) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (a[i] > 64) n++; return n; };

  for (const x of TEXT_ANIMATIONS) {
    it(`${x.id}: moves the text, shows it, and leaves it at rest`, async () => {
      const film = doc(textAnimators(x.id, SIZE));
      const [moving, rest] = x.role === 'in' ? [0.35, 3] : x.role === 'out' ? [3.75, 1] : [0.45, x.make(SIZE)[0].time!.repeat!];
      const m = await still(film, moving), r = await still(film, rest);
      expect(differ(m, plain), 'moves').toBeGreaterThan(200);
      expect(ink(m), 'shows something').toBeGreaterThan(x.role === 'loop' ? ink(plain) * 0.5 : 40);
      expect(differ(r, plain), 'at rest').toBe(0);
    }, 60_000);
  }
});
