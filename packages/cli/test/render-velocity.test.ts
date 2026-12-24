// The fast motion blur (motionBlur: 'velocity', the command line's and the online render's) drawn
// by Chrome, against the same frame at 32 sub-frames: a turn, a zoom and a move look the same.
// Contributors without Chrome skip these (CHROME_PATH points to one).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 320, H = 180;
/** a bar moving one way, alone on a dark ground, blurred over a whole frame's shutter */
function moving(transform: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  return {
    schema: 'tramme/1', meta: { title: 'velocity' }, tokens: {}, assets: {}, root: 'main',
    compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 2, background: '#000000', motionBlur: { samples: 32, shutter: 1 },
      layers: { bar: { type: 'shape.rect', transform: { position: [160, 90], ...transform }, props: { size: [120, 16], fill: '#FFFFFF', ...extra } } }, order: ['bar'] } },
  };
}
/** the move inside a nested composition, played at twice its speed */
function nested() {
  const d = moving({ position: { $expr: '[160 + (t - 2) * 300, 90]' } }) as any;
  d.compositions.inner = { ...d.compositions.main, name: 'inner', duration: 4, background: null };
  d.compositions.main = { ...d.compositions.main, layers: { shot: { type: 'comp', transform: { position: [160, 90] }, props: { comp: 'inner', speed: 2 } } }, order: ['shot'] };
  return d;
}
const CASES: Record<string, ReturnType<typeof moving>> = {
  nested: nested(),
  // half a turn in 6 frames
  turn: moving({ rotation: { $expr: 't * 900' } }),
  zoom: moving({ scale: { $expr: '[Math.exp((t - 1) * 6), Math.exp((t - 1) * 6)]' } }),
  move: moving({ position: { $expr: '[160 + (t - 1) * 600, 90 + (t - 1) * 300]' } }),
  // its size changes during the shutter: drawn at each sub-frame
  grow: moving({}, { size: { $expr: '[120 + (t - 1) * 1200, 16]' } }),
};

describe.skipIf(!CHROME)('the fast motion blur', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });

  const shot = async (d: unknown, opts: Record<string, unknown>) => {
    await page.call('open', d, { raster: 'cpu' });
    const r = await page.call('still', 1, opts);
    expect(r.errors).toEqual([]);
    return page.pixels(r.url, W, H);
  };
  const psnr = (a: Buffer, b: Buffer) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; const mse = s / a.length; return mse === 0 ? Infinity : 10 * Math.log10(255 ** 2 / mse); };

  for (const [name, d] of Object.entries(CASES)) {
    it(`matches 32 sub-frames: ${name}`, async () => {
      const exact = await shot(d, {}), fast = await shot(d, { motionBlur: 'velocity' }), sharp = await shot(d, { samples: 1 });
      // the blur shows: the fast frame is far from the sharp one, near the exact one
      expect(psnr(fast, sharp)).toBeLessThan(33);
      expect(psnr(fast, exact)).toBeGreaterThan(35);
    }, 60_000);
  }
});
