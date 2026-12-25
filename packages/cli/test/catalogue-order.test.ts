// The catalogue's "after others" rule in the CI (plan E5): every layer, effect and preset of the
// editor and its packs, drawn at one instant, then at others, then at the first again, gives the
// same picture: nothing it draws keeps anything from one frame to the next (a simulation steps
// from its checkpoints, an effect holds no buffer of the frame before). Contributors without
// Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const list = units ? units.units.filter((u) => !units.NEEDS.has(u.name)) : [];
const AT = 1.6;

describe.skipIf(!CHROME)('the same frame, drawn after others', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });

  it.each(list.map((u) => [`${u.kind} ${u.name}${u.pack ? ` (${u.pack})` : ''}`, u] as const))('%s', async (_name, u) => {
    await page.call('open', units!.docOf(u), { raster: 'gpu' });
    const first = await page.call('still', AT);
    expect(first.errors).toEqual([]);
    for (const t of [3.1, 0.2, 2.4]) await page.call('still', t);
    const again = await page.call('still', AT);
    const g = units!.gap(await page.pixels(first.url), await page.pixels(again.url));
    expect(g.worst, `not the same picture after others: mean ${g.mean.toFixed(2)}, worst ${g.worst}`).toBeLessThanOrEqual(2);
  }, 60_000);
});
