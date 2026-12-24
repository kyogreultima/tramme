// The layers drawn on the graphics card ('gpu', the editor's way) and on the processor ('cpu', exact
// anti-aliasing) give the same film: frames of each example, compared.
// Contributors without Chrome skip these (CHROME_PATH points to one).

import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pictureDiff } from '@tramme/core';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const EXAMPLES = path.resolve(import.meta.dirname, '../../../examples');
const examples = fs.readdirSync(EXAMPLES).filter((e) => fs.existsSync(path.join(EXAMPLES, e, 'document.tramme.json'))).sort();

describe.skipIf(!CHROME)('the graphics card and the processor', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });

  it.each(examples)('draw the example %s alike (PSNR of 40 dB at least)', async (ex) => {
    const doc = JSON.parse(fs.readFileSync(path.join(EXAMPLES, ex, 'document.tramme.json'), 'utf8')), comp = doc.compositions[doc.root];
    const base = `/examples/${ex}/document.tramme.json`, scale = 640 / comp.width, w = 640, h = Math.round(comp.height * scale);
    const shot = async (raster: 'cpu' | 'gpu', t: number) => {
      await page.call('open', doc, { raster, base, scale });
      const r = await page.call('still', t), px = await page.pixels(r.url, w, h);
      return { data: new Uint8ClampedArray(w * h * 4).map((_, i) => (i % 4 === 3 ? 255 : px[(i >> 2) * 3 + (i % 4)])), width: w, height: h };
    };
    for (const k of [0.3, 0.7]) {
      const t = Math.round(comp.duration * k * comp.fps) / comp.fps;
      const d = pictureDiff(await shot('cpu', t), await shot('gpu', t));
      expect(d.psnr, `${ex} at ${t.toFixed(2)} s`).toBeGreaterThan(40);
    }
  }, 120_000);
});
