// Old projects (plan E11): the projects each published version of Tramme saved, made again by that
// version's own code and drawn by its own `tramme still` (scripts/old-docs/make.ts keeps them in
// fixtures/old-docs), opened with today's code: each one reads in full, passes today's checks and gives
// the same pictures. A document several versions saved alike is kept once, drawn by the oldest.
// Contributors without Chrome skip the pictures.

import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fromLaterVersion, upgradeDoc, validate } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const DIR = path.join(import.meta.dirname, 'fixtures/old-docs');
const THUMB = 160;
interface Entry { tag: string; name: string; doc: string; times: number[] }
const index = JSON.parse(fs.readFileSync(path.join(DIR, 'index.json'), 'utf8')) as Entry[];
/** each document once, with the versions that saved it */
const docs = [...new Map(index.map((e) => [e.doc, { ...e, tags: index.filter((x) => x.doc === e.doc).map((x) => x.tag) }])).values()];
const read = (hash: string) => upgradeDoc(JSON.parse(fs.readFileSync(path.join(DIR, 'docs', `${hash}.json`), 'utf8')));
const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;

describe('old projects', () => {
  it('every published version left about a dozen projects or more', () => {
    const tags = [...new Set(index.map((e) => e.tag))];
    expect(tags.length).toBeGreaterThanOrEqual(20);
    for (const tag of tags) expect(index.filter((e) => e.tag === tag).length, tag).toBeGreaterThanOrEqual(10);
  });

  it.each(docs.map((d) => [`${d.name} (${d.tags[0]}${d.tags.length > 1 ? ` to ${d.tags.at(-1)}` : ''})`, d] as const))('%s reads in full and passes the checks', (_n, d) => {
    const doc = read(d.doc);
    expect(fromLaterVersion(doc)).toEqual([]);
    expect(validate(doc, builtinRegistry()).map((i) => `${i.path} ${i.message}`)).toEqual([]);
  });

  describe.skipIf(!CHROME)('drawn by today\'s code', () => {
    let page: AuditPage;
    beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
    afterAll(async () => { await page?.close(); });

    it.each(docs.map((d) => [`${d.name} (drawn by ${d.tags[0]})`, d] as const))('%s gives the same pictures', async (_n, d) => {
      const doc = read(d.doc) as any;
      const c = doc.compositions[doc.root];
      await page.call('open', doc);
      const bad: string[] = [];
      for (const t0 of d.times) {
        const t = Math.min(t0, c.duration - 1 / c.fps);
        const { url, errors } = await page.call('still', t);
        bad.push(...errors.map((e: string) => `${t0} s: ${e}`));
        const was = sharp(path.join(DIR, 'pictures', `${d.doc}_${t0.toFixed(3)}.png`)).removeAlpha();
        const now = await sharp(Buffer.from(url.split(',')[1], 'base64')).resize(THUMB, THUMB, { fit: 'inside' }).removeAlpha().raw().toBuffer();
        const g = units!.gap(await was.raw().toBuffer(), now);
        if (g.mean > 1.5 || g.big > 0.5) bad.push(`${t0} s: not the same picture (mean gap ${g.mean.toFixed(2)}, ${g.big.toFixed(2)} % of pixels off by more than 40)`);
      }
      expect(bad).toEqual([]);
    }, 120_000);
  });
});
