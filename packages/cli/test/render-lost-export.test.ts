// The graphics card taken back during a long export (plan B24): the frame being made waits for it,
// is made again, and the film comes out the same frame by frame; a card that does not come back stops
// the export, saying so. Contributors without Chrome skip these (CHROME_PATH points to one).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 320, H = 180;
const doc = {
  schema: 'tramme/1', meta: { title: 'long' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 10, duration: 2, background: '#203040', motionBlur: { samples: 1, shutter: 0 },
    effects: [{ id: 'v', type: 'look.vignette', props: { amount: 0.4, over: 'picture' } }, { id: 'g', type: 'look.grain', props: { amount: 0.02, seed: 3 } }],
    layers: {
      ball: { type: 'shape.ellipse', transform: { position: { $k: [{ t: 0, v: [40, 90] }, { t: 2, v: [280, 90] }] } }, props: { size: [60, 60], fill: '#FF6040' }, effects: [{ id: 'b', type: 'fx.glow', props: { strength: 2 } }] },
      cube: { type: 'solid.3d', transform: { position: [160, 60], rotation: { $k: [{ t: 0, v: 0 }, { t: 2, v: 90 }] } }, props: { shape: 'box', size: [50, 50, 50], color: '#E0C040' } },
    },
    order: ['ball', 'cube'] } },
};

describe.skipIf(!CHROME)('the graphics card lost during an export', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });

  it('gives the same film, frame by frame, across two losses', async () => {
    await page.call('open', doc, { raster: 'gpu', isolate: false });
    const calm = await page.call('film', 12);
    expect(new Set(calm).size).toBe(12);
    await page.call('open', doc, { raster: 'gpu', isolate: false });
    expect(await page.call('film', 12, [3, 8])).toEqual(calm);
  }, 120_000);

  it('stops, saying so, when the card does not come back', async () => {
    await page.call('open', doc, { raster: 'gpu', isolate: false });
    await page.call('lose', -1);
    await expect(page.call('film', 1, [], { restoreWait: 300 })).rejects.toThrow(/did not come back within/);
    await page.call('restore');
  }, 60_000);
});
