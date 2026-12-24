// A layer that fails (plan B18): in the preview the rest of the frame is drawn and the layer is
// listed; an export stops with a message that names the layer, the instant and the cause.
// Contributors without Chrome skip these (CHROME_PATH points to one).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 160, H = 90;
const doc = {
  schema: 'tramme/1', meta: { title: 'broken' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 2, background: '#000000', motionBlur: { samples: 1, shutter: 0 },
    layers: {
      ok: { type: 'shape.rect', transform: { position: [40, 45] }, props: { size: [40, 40], fill: '#FFFFFF' } },
      bad: { type: 'shape.rect', name: 'Badge', transform: { position: [120, 45] }, props: { size: [40, 40], fill: '#FFFFFF', radius: { $expr: 'nowhere.radius' } } },
    }, order: ['ok', 'bad'] } },
};

describe.skipIf(!CHROME)('a layer that fails', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });

  it('leaves the rest of the preview drawn, and is listed', async () => {
    await page.call('open', doc, { raster: 'cpu', isolate: true });
    const r = await page.call('still', 0.5);
    expect(r.errors.join(' ')).toMatch(/nowhere/);
    const px = await page.pixels(r.url, W, H);
    expect(px[(45 * W + 40) * 3]).toBe(255);
  }, 60_000);

  it('stops an export with the layer, the instant and the cause', async () => {
    await page.call('open', doc, { raster: 'cpu', isolate: false });
    await expect(page.call('still', 0.5)).rejects.toThrow(/layer "Badge" at 0\.50 s: .*nowhere/);
  }, 60_000);
});
