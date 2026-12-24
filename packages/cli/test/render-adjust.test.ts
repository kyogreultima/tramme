// The adjustment layer drawn by Chrome: what it treats replaces what is under it (mixed by its
// opacity), on the processor and on the graphics card. Pixels known in advance.
// Contributors without Chrome skip these (CHROME_PATH points to one).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 320, H = 180;
/** a white square on a dark ground, an adjustment over it */
const doc = (opacity: number, adjust: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({
  schema: 'tramme/1', meta: { title: 'adjust' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 2, background: '#000000', motionBlur: { samples: 1, shutter: 0 }, ...extra,
    layers: {
      sq: { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [120, 120], fill: '#FFFFFF' } },
      adj: { type: 'adjust', transform: { opacity }, effects: [{ id: 'b', type: 'fx.blur', props: { radius: 24 } }], ...adjust },
    }, order: ['sq', 'adj'] } },
});

/** two white squares on a dark ground (left, right), an adjustment over both: masked to the left half, or inside a group with the right one */
const pair = (how: 'masked' | 'grouped') => {
  const left = { type: 'shape.rect', transform: { position: [80, 90] }, props: { size: [80, 80], fill: '#FFFFFF' } };
  const right = { type: 'shape.rect', transform: { position: [240, 90] }, props: { size: [80, 80], fill: '#FFFFFF' } };
  const blur = [{ id: 'b', type: 'fx.blur', props: { radius: 24 } }];
  const layers = how === 'masked'
    ? { left, right, adj: { type: 'adjust', transform: { position: [160, 90] }, effects: blur, masks: [{ id: 'm', props: { path: { v: [[-160, -90], [0, -90], [0, 90], [-160, 90]], closed: true } } }] } }
    : { left, right, adj: { type: 'adjust', effects: blur }, grp: { type: 'group', children: ['right', 'adj'] } };
  return { schema: 'tramme/1', meta: { title: 'adjust' }, tokens: {}, assets: {}, root: 'main',
    compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 2, background: '#000000', motionBlur: { samples: 1, shutter: 0 },
      layers, order: how === 'masked' ? ['left', 'right', 'adj'] : ['left', 'grp'] } } };
};

describe.skipIf(!CHROME)('an adjustment layer', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });

  /** the grey of the pixel at (x, y), with what the page said */
  const at = async (d: unknown, raster: 'cpu' | 'gpu', points: [number, number][]) => {
    await page.call('open', d, { raster });
    const r = await page.call('still', 0.5);
    expect(r.errors).toEqual([]);
    const px = await page.pixels(r.url, W, H);
    return points.map(([x, y]) => px[(y * W + x) * 3]);
  };
  // just inside the square's edge, and outside it
  const POINTS: [number, number][] = [[102, 90], [96, 90], [160, 90]];

  for (const raster of ['cpu', 'gpu'] as const) {
    it(`replaces the picture under it, mixed by its opacity (${raster})`, async () => {
      const [inner0, outer0, mid0] = await at(doc(0), raster, POINTS);
      expect([inner0, outer0, mid0]).toEqual([255, 0, 255]);
      const [inner1, outer1] = await at(doc(1), raster, POINTS);
      // blurred: the inside of the edge darker, the outside lit; the sharp square no longer shows through
      expect(inner1).toBeLessThan(220);
      expect(outer1).toBeGreaterThan(30);
      const [innerH, outerH] = await at(doc(0.5), raster, POINTS);
      expect(innerH).toBeCloseTo((inner0 + inner1) / 2, -0.7);
      expect(outerH).toBeCloseTo((outer0 + outer1) / 2, -0.7);
    }, 60_000);

    it(`treats the frame the same under a camera (${raster})`, async () => {
      expect(await at(doc(1, {}, { camera: { zoom: 1 } }), raster, POINTS)).toEqual(await at(doc(1), raster, POINTS));
    }, 60_000);
  }

  // just inside the left square's edge, just inside the right one's
  const PAIR: [number, number][] = [[42, 90], [202, 90]];
  it('treats only inside its masks', async () => {
    const [left, right] = await at(pair('masked'), 'cpu', PAIR);
    expect(left).toBeLessThan(220);
    expect(right).toBe(255);
  }, 60_000);

  it('inside a group, treats only the group\'s layers under it', async () => {
    const [left, right] = await at(pair('grouped'), 'cpu', PAIR);
    expect(left).toBe(255);
    expect(right).toBeLessThan(220);
  }, 60_000);
});
