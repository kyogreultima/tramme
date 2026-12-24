// The reference pictures (packages/cli/test/references/, made by scripts/audit/references.ts):
// every layer, effect and preset of the catalogue, each transition at its middle and frames of
// the examples, drawn again and compared to what was kept. A failure names the element and
// leaves the picture drawn, the one expected and their difference in TRAMME_REFERENCE_OUT
// (the CI keeps that folder). After a change meant to show, `pnpm audit:accept` keeps the new ones.
// Contributors without Chrome skip these (CHROME_PATH points to one).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const REFERENCES = path.resolve(import.meta.dirname, 'references');
const names: string[] = JSON.parse(fs.readFileSync(path.join(REFERENCES, 'index.json'), 'utf8'));
const OUT = process.env.TRAMME_REFERENCE_OUT ?? path.join(os.tmpdir(), 'tramme-references-failed');

describe('the references are kept small', () => {
  it('every reference listed is there, nothing else, under 2 MB in all', () => {
    const files = fs.readdirSync(REFERENCES).filter((f) => f.endsWith('.webp')).map((f) => f.slice(0, -5)).sort();
    expect(files).toEqual([...names].sort());
    const size = files.reduce((n, f) => n + fs.statSync(path.join(REFERENCES, `${f}.webp`)).size, 0);
    expect(size).toBeLessThan(2e6);
  });
});

describe.skipIf(!CHROME)('the catalogue drawn as kept', () => {
  let page: AuditPage, refs: typeof import('../../../scripts/audit/references.ts');
  beforeAll(async () => {
    refs = await import('../../../scripts/audit/references.ts');
    const { openAuditPage } = await import('../../../scripts/audit/units.ts');
    page = await openAuditPage();
  }, 120_000);
  afterAll(async () => { await page?.close(); });

  it.each(names)('%s', async (name) => {
    const c = refs.cases().find((x) => x.name === name);
    expect(c, `${name} is no longer in the catalogue: pnpm audit:accept`).toBeDefined();
    const { pixels, errors } = await refs.draw(page, c!);
    expect(errors, `${c!.what} drew with errors`).toEqual([]);
    const m = refs.measure(await refs.readReference(name), pixels);
    if (!m.same) {
      fs.mkdirSync(OUT, { recursive: true });
      fs.writeFileSync(path.join(OUT, `${name}.got.png`), await refs.png(pixels));
      fs.copyFileSync(path.join(REFERENCES, `${name}.webp`), path.join(OUT, `${name}.expected.webp`));
      fs.writeFileSync(path.join(OUT, `${name}.diff.png`), await refs.png(m.diff));
    }
    expect(m.same, `${c!.what} no longer looks as kept: SSIM ${m.ssim.toFixed(4)} (more than ${refs.SAME.ssim} expected), ${(m.off * 100).toFixed(2)} % of pixels far off (under ${refs.SAME.off * 100} % expected); pictures in ${OUT}, pnpm audit:accept if the change is meant`).toBe(true);
  }, 60_000);
});
