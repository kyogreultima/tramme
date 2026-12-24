// The packs' effects drawn by Chrome: what a headless test cannot see (a shader that does not compile, a setting it never receives).
// Contributors without Chrome skip these (CHROME_PATH points to one).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pictureDiff } from '@tramme/core';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

describe.skipIf(!CHROME)('the packs\' effects, rendered', () => {
  let page: AuditPage, units: typeof import('../../../scripts/audit/units.ts');
  beforeAll(async () => { units = await import('../../../scripts/audit/units.ts'); page = await units.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });

  const frame = async (doc: unknown, t: number) => {
    const r = await page.call('still', t);
    expect(r.errors, JSON.stringify(doc).slice(0, 80)).toEqual([]);
    const px = await page.pixels(r.url, 480, 270);
    return { data: new Uint8ClampedArray(px.length / 3 * 4).map((_, i) => (i % 4 === 3 ? 255 : px[(i >> 2) * 3 + (i % 4)])), width: 480, height: 270 };
  };

  it('the boil compiles, holds for its frames and moves after them (its whole-number settings reach the shader)', async () => {
    const u = units.units.find((x) => x.name === 'fx.boil')!;
    const doc = units.docOf(u, { amount: 4, every: 2, seed: 3 });
    await page.call('open', doc, { raster: 'gpu' });
    const a = await frame(doc, 1), held = await frame(doc, 1 + 1 / 30), moved = await frame(doc, 1 + 2 / 30);
    expect(pictureDiff(a, held).max).toBeLessThanOrEqual(2);
    expect(pictureDiff(a, moved).max).toBeGreaterThan(20);
    await page.call('open', units.docOf(u, { amount: 4, every: 2, seed: 4 }), { raster: 'gpu' });
    expect(pictureDiff(a, await frame(doc, 1)).max, 'another seed, another boil').toBeGreaterThan(20);
  }, 60_000);
});
