// Layers pinned on four corners or turned in perspective, drawn by Chrome: a state seen edge-on
// (three corners on a line, a turn of 90°) draws nothing and fails nothing, before and after it the layer is there.
// Contributors without Chrome skip these (CHROME_PATH points to one).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const doc = (layer: Record<string, unknown>) => ({
  schema: 'tramme/1', meta: { title: 'warp' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: 320, height: 180, fps: 30, duration: 3, background: '#000000', motionBlur: { samples: 1, shutter: 0 }, layers: { a: { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [200, 120], fill: '#FF0000' }, ...layer } }, order: ['a'] } },
});

describe.skipIf(!CHROME)('a layer seen edge-on', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });

  /** how much of the frame is red, with what the page said */
  const red = async (t: number) => {
    const r = await page.call('still', t), px = await page.pixels(r.url, 320, 180);
    let n = 0;
    for (let i = 0; i < px.length; i += 3) if (px[i] > 128 && px[i + 1] < 64) n++;
    return { share: n / (320 * 180), errors: r.errors as string[] };
  };

  it('a corner pin animated through a flat state: drawn before and after, nothing in the middle, no error', async () => {
    const k = (a: number[], b: number[], c: number[]) => ({ $k: [{ t: 0, v: a }, { t: 1, v: b }, { t: 2, v: c }] });
    await page.call('open', doc({ effects: [{ id: 'p', type: 'fx.pin', props: {
      tl: k([60, 30], [60, 90], [60, 30]), tr: k([260, 30], [160, 90], [260, 30]), br: k([260, 150], [260, 90], [260, 150]), bl: k([60, 150], [60, 150], [60, 150]),
    } }] }), { raster: 'gpu' });
    for (const t of [0, 2]) expect((await red(t)).share).toBeGreaterThan(0.3);
    const mid = await red(1);
    expect(mid.errors).toEqual([]);
    expect(mid.share).toBeLessThan(0.01);
  }, 60_000);

  it('a turn in perspective through 90°: drawn before and after, nothing at 90°, no error', async () => {
    await page.call('open', doc({ transform: { position: [160, 90], rotationY: { $k: [{ t: 0, v: 0 }, { t: 1, v: 90 }, { t: 2, v: 180 }] } } }), { raster: 'gpu' });
    for (const t of [0, 2]) expect((await red(t)).share).toBeGreaterThan(0.3);
    const mid = await red(1);
    expect(mid.errors).toEqual([]);
    expect(mid.share).toBeLessThan(0.01);
  }, 60_000);
});
