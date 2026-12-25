// The hard texts (plan E10) through every layer that draws a text, the editor's and the packs': each
// text of apps/editor/test/hard-texts.ts set in each of its text settings, drawn in Chrome, with no
// error. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage, Unit } from '../../../scripts/audit/units.ts';
import { HARD_TEXTS } from '../../../apps/editor/test/hard-texts.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
/** the text settings of a layer: words a person types (not code, data, a colour or a file) */
const textProps = (u: Unit) => Object.entries<any>(u.def.props ?? {}).filter(([, d]) => (d.type === 'text' || d.type === 'string') && !d.format && !d.options && !d.assetType).map(([k]) => k);
const list = units ? units.units.filter((u) => u.kind === 'node' && !units.NEEDS.has(u.name) && textProps(u).length) : [];

describe.skipIf(!CHROME)('the hard texts drawn', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });

  it('there are layers that draw text, the packs\' among them', () => {
    expect(list.length).toBeGreaterThan(3);
    expect(list.some((u) => u.pack)).toBe(true);
  });

  it.each(list.map((u) => [`${u.name}${u.pack ? ` (${u.pack})` : ''}`, u] as const))('%s', async (_name, u) => {
    const bad: string[] = [];
    for (const prop of textProps(u)) for (const [k, text] of Object.entries(HARD_TEXTS)) {
      try {
        await page.call('open', units!.docOf(u, { [prop]: text }), { raster: 'gpu' });
        const r = await page.call('still', 0.7);
        for (const e of r.errors) bad.push(`${prop} = ${k}: ${e}`);
      } catch (e) { bad.push(`${prop} = ${k}: ${units!.said(e)}`); }
    }
    expect(bad).toEqual([]);
  }, 300_000);
});
