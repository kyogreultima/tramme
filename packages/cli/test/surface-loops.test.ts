// Animated backgrounds (plan F6), drawn in Chrome: each compiles, moves, and is back to its first image
// at the end of its loop, so a background laid over the whole film, or repeated, has no jump (E5).
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import type { TrammeDoc } from '@tramme/core';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';
import { SURFACES, surfaceLayer, type SurfaceKind } from '../../../apps/editor/src/surfaces.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const LOOP = 2.4, W = 320, H = 180;
const loops = (Object.keys(SURFACES) as SurfaceKind[]).filter((k) => SURFACES[k].loop);

const film = (kind: SurfaceKind): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: kind }, root: 'main', assets: {}, tokens: {},
  compositions: { main: { name: 'Main', width: W, height: H, fps: 30, duration: LOOP * 2, background: '#404850', order: ['bg'], layers: { bg: surfaceLayer(kind, { width: W, height: H }, SURFACES[kind].colors, { loop: LOOP }) } } },
} as unknown as TrammeDoc);

const pixels = async (url: string) => sharp(Buffer.from(url.split(',')[1], 'base64')).removeAlpha().raw().toBuffer();

describe.skipIf(!CHROME)('animated backgrounds, drawn', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const still = async (doc: TrammeDoc, t: number) => { const r = await page.call('still', t); expect(r.errors, `${doc.meta.title} at ${t} s`).toEqual([]); return pixels(r.url as string); };

  it('move, and come back to their first image at the end of the loop', async () => {
    const bad: string[] = [];
    for (const kind of loops) {
      const doc = film(kind);
      await page.call('open', doc, { raster: 'gpu' });
      const [a, mid, b] = [await still(doc, 0), await still(doc, LOOP / 2), await still(doc, LOOP)];
      const back = units!.gap(a, b), moved = units!.gap(a, mid);
      if (back.mean > 0.3 || back.worst > 24) bad.push(`${kind}: the end of the loop differs from its start (mean ${back.mean.toFixed(2)}, worst ${back.worst})`);
      if (moved.mean < 0.3) bad.push(`${kind}: nothing moves in the middle of the loop`);
      if (a.every((v) => v === a[0])) bad.push(`${kind}: draws one flat colour`);
    }
    expect(bad).toEqual([]);
  }, 240_000);
});
