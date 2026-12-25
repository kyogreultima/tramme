// The films the assistant's recorded turns end on (plan E16): each turn's proposal applied to the
// document it began on, drawn at two instants, against the pictures kept beside the recording
// (apps/editor/test/turns/pictures). The answers and the proposal are compared in
// apps/editor/test/assistant-replay.test.ts. TRAMME_TURNS_ACCEPT=1 draws the pictures again.
// Contributors without Chrome skip it.

import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyOps } from '@tramme/core';
import { CHROME } from '../src/browser.ts';
import type { Turn } from '../../../apps/editor/test/turns/replay.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const DIR = path.resolve(import.meta.dirname, '../../../apps/editor/test/turns');
const PICS = path.join(DIR, 'pictures');
const ACCEPT = process.env.TRAMME_TURNS_ACCEPT === '1';
const THUMB = 160;
const turns = fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).sort().map((f) => [f, JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')) as Turn] as const);
const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;

describe.skipIf(!CHROME)('the films the assistant\'s turns end on', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); fs.mkdirSync(PICS, { recursive: true }); }, 120_000);
  afterAll(async () => { await page?.close(); });

  it.each(turns.map(([f, t]) => [t.name, f, t] as const))('%s', async (_n, file, t) => {
    const doc = applyOps(t.doc, t.ops).doc as any, c = doc.compositions[doc.root];
    await page.call('open', doc);
    const times = [c.duration * 0.3, c.duration * 0.6].map((x) => Math.round(x * 100) / 100);
    const bad: string[] = [], pictures: Record<string, string> = {};
    for (const at of times) {
      const { url, errors } = await page.call('still', at);
      bad.push(...errors.map((e: string) => `${at} s: ${e}`));
      const now = sharp(Buffer.from(url.split(',')[1], 'base64')).resize(THUMB, THUMB, { fit: 'inside' }).removeAlpha();
      const name = `${t.name}_${at.toFixed(2)}.png`;
      pictures[at.toFixed(2)] = `pictures/${name}`;
      if (ACCEPT) { await now.clone().png({ compressionLevel: 9 }).toFile(path.join(PICS, name)); continue; }
      const kept = t.pictures?.[at.toFixed(2)];
      if (!kept) { bad.push(`${at} s: no picture kept (TRAMME_TURNS_ACCEPT=1)`); continue; }
      const g = units!.gap(await sharp(path.join(DIR, kept)).removeAlpha().raw().toBuffer(), await now.raw().toBuffer());
      if (g.mean > 1.5 || g.big > 0.5) bad.push(`${at} s: not the same picture (mean gap ${g.mean.toFixed(2)}, ${g.big.toFixed(2)} % of pixels off by more than 40)`);
    }
    if (ACCEPT) fs.writeFileSync(path.join(DIR, file), JSON.stringify({ ...t, pictures }, null, 1) + '\n');
    expect(bad).toEqual([]);
  }, 120_000);
});
