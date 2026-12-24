// A mask grown and feathered (plan B17): its edge rises smoothly, with no bright ridge where the
// blurred fill and the blurred stroke used to overlap. Contributors without Chrome skip this.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 320, H = 180;
const DISC = { v: [[0, -50], [50, 0], [0, 50], [-50, 0]], i: [[-27.6, 0], [0, -27.6], [27.6, 0], [0, 27.6]], o: [[27.6, 0], [0, 27.6], [-27.6, 0], [0, -27.6]], closed: true };
const doc = (props: Record<string, unknown>) => ({
  schema: 'tramme/1', meta: { title: 'mask' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#FFFFFF', motionBlur: { samples: 1, shutter: 0 },
    layers: { frame: { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [320, 180], fill: '#0000FF' }, masks: [{ id: 'm', props: { path: DISC, ...props } }] } }, order: ['frame'] } },
});

describe.skipIf(!CHROME)('a grown, feathered mask', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });

  for (const raster of ['cpu', 'gpu'] as const) for (const expansion of [20, -15]) {
    it(`rises without a ridge from its middle out (expansion ${expansion}, ${raster})`, async () => {
      await page.call('open', doc({ expansion, feather: 20 }), { raster });
      const r = await page.call('still', 0.5);
      expect(r.errors).toEqual([]);
      const px = await page.pixels(r.url, W, H);
      // red is 0 inside (blue), 255 outside (white): along the radius it may only rise
      const red = Array.from({ length: 140 }, (_, i) => px[(90 * W + 160 + i) * 3]);
      expect(red[0]).toBeLessThan(10);
      expect(red[139]).toBeGreaterThan(245);
      for (let i = 1; i < red.length; i++) expect(red[i], `at ${i} px from the middle`).toBeGreaterThanOrEqual(red[i - 1]);
      // and through its edge it keeps rising, without a shelf where the two blurs met
      const from = red.findIndex((v) => v >= 64), to = red.findIndex((v) => v >= 250);
      for (let i = from + 4; i <= to; i += 4) expect(red[i], `at ${i} px from the middle`).toBeGreaterThan(red[i - 4]);
    }, 60_000);
  }
});
