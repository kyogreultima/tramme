// Along a path (plan K8.3), drawn in Chrome: a small square following an L-shaped route sits at the route's start, at
// its corner halfway through its time, and down its second leg later, where the picture shows it. Contributors without
// Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import type { TrammeDoc } from '@tramme/core';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 200, H = 200;
const film = (): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'along' }, root: 'main', assets: {}, tokens: {},
  compositions: { main: { name: 'Main', width: W, height: H, fps: 10, duration: 2, background: '#000000', order: ['route', 'car'], layers: {
    route: { type: 'shape.path', visible: false, transform: { position: [40, 40] }, props: { path: { v: [[0, 0], [120, 0], [120, 120]], closed: false } } },
    car: { type: 'shape.rect', transform: { position: { $v: [0, 0], $mod: [{ type: 'path', along: 'route' }] } }, props: { size: [16, 16], fill: '#FFFFFF' } },
  } } },
} as unknown as TrammeDoc);

describe.skipIf(!CHROME)('along a path, drawn', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });

  it('puts the square where the route says, through time', async () => {
    await page.call('open', film(), { raster: 'gpu' });
    // the brightest pixels' centre
    const centre = async (t: number) => {
      const r = await page.call('still', t); expect(r.errors).toEqual([]);
      const { data, info } = await sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      let sx = 0, sy = 0, n = 0;
      for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * 3] > 128) { sx += x; sy += y; n++; }
      return [sx / n, sy / n].map((v) => (v * W) / info.width);
    };
    for (const [t, at] of [[0, [40, 40]], [1, [160, 40]], [1.5, [160, 100]]] as const) {
      const c = await centre(t);
      expect(Math.hypot(c[0] - at[0], c[1] - at[1]), `${t}s: ${c}`).toBeLessThan(3);
    }
  }, 120_000);
});
