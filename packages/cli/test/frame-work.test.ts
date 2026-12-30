// What a frame costs, watched as counts, never as time (plan E13): the CI machine has no graphics
// card, so milliseconds say nothing there. On the four examples and the load cases of bench/load, a few
// frames are drawn and their work counted: GLSL passes, canvases made, pixels drawn through a canvas
// filter, layers painted, video frames decoded, bytes set aside (textures, canvas pixels). Each count
// per frame is kept in fixtures/frame-work.json; one that grows by more than 10 % fails, naming it.
// When more work is meant (a new effect in an example), TRAMME_WORK_ACCEPT=1 writes the counts again.
// Contributors without Chrome skip it.

import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { upgradeDoc } from '@tramme/core';
import { DOCUMENT } from '@tramme/project';
import { loadCases } from '../../../bench/load/cases.ts';
import { CHROME } from '../src/browser.ts';
import { FILM_EXAMPLES } from '../../../apps/editor/src/film-examples.ts';
import { makeCaseMedia } from '../src/load.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const FILE = path.join(import.meta.dirname, 'fixtures/frame-work.json');
const COUNTS = ['passes', 'canvases', 'filtered', 'layers', 'decoded', 'bytes'] as const;
type Work = Record<(typeof COUNTS)[number], number>;
const kept: Record<string, Work> = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {};
const ACCEPT = process.env.TRAMME_WORK_ACCEPT === '1';
const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;

interface Film { id: string; doc: any; base?: string; media?: (dir: string) => void }
// the examples made from film templates (plan S7) counted last: the canvases and contexts a film leaves behind are
// sized by the film before it, so the others keep the order their counts were kept in
const fromTemplates = new Set(FILM_EXAMPLES.map((x) => x.name));
const example = (name: string): Film => ({ id: `example ${name}`, doc: upgradeDoc(JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', name, DOCUMENT), 'utf8'))), base: `/examples/${name}/${DOCUMENT}` });
const films: Film[] = [
  ...fs.readdirSync(path.join(ROOT, 'examples')).sort().filter((name) => !fromTemplates.has(name)).map(example),
  ...loadCases().map((c) => ({ id: `load ${c.id}`, doc: c.doc, media: (dir: string) => makeCaseMedia(c, dir, () => {}) })),
  ...FILM_EXAMPLES.map((x) => example(x.name)),
];
/** the frames counted: four spread over the film, after one drawn to settle (fonts, first decode) */
const FRAMES = [0.2, 0.4, 0.6, 0.8];

describe.skipIf(!CHROME)('the work of a frame', () => {
  let page: AuditPage;
  const now: Record<string, Work> = {};
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => {
    await page?.close();
    if (ACCEPT && Object.keys(now).length === films.length) fs.writeFileSync(FILE, JSON.stringify(Object.fromEntries(Object.entries(now).sort()), null, 1) + '\n');
  });

  it.each(films.map((f) => [f.id, f] as const))('%s', async (_id, f) => {
    f.media?.(page.dir);
    const c = f.doc.compositions[f.doc.root];
    await page.call('open', f.doc, f.base ? { base: f.base } : {});
    await page.call('still', c.duration * 0.1);
    await page.call('work');
    for (const p of FRAMES) await page.call('still', Math.min(c.duration * p, c.duration - 1 / c.fps));
    const w = await page.call('work') as Work;
    const per = Object.fromEntries(COUNTS.map((k) => [k, Math.round(w[k] / FRAMES.length)])) as Work;
    now[f.id] = per;
    const was = kept[f.id];
    if (ACCEPT || !was) { expect(ACCEPT, `no counts kept for ${f.id}: run with TRAMME_WORK_ACCEPT=1`).toBe(true); return; }
    const grew = COUNTS.filter((k) => per[k] > was[k] * 1.1 + (k === 'bytes' ? 4096 : 0)).map((k) => `${k}: ${was[k]} → ${per[k]} a frame`);
    expect(grew).toEqual([]);
  }, 180_000);
});
