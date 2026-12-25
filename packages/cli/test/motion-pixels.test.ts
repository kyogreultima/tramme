// One-click animations drawn (plan F2.1): in Chrome, at the end of every entrance and at the start of
// every exit the frame is the layer's own, pixel for pixel (the reveal effect sets itself aside, the
// motion modifiers add nothing), on a turned and scaled text and on a shape; in between it differs.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyOps, MOTION_ENTRANCES, motionOps, motionSettings, motionTarget, type TrammeDoc } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const FPS = 30;
const registry = builtinRegistry();

const film = (layer: Record<string, unknown>): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'motion' }, root: 'main', assets: {}, tokens: {},
  compositions: { main: { name: 'Main', width: 640, height: 360, fps: FPS, duration: 3, background: '#101418', order: ['a'], layers: { a: { in: 0.5, out: 2.5, ...layer } } } },
} as unknown as TrammeDoc);

const SUBJECTS: Record<string, TrammeDoc> = {
  text: film({ type: 'text', transform: { position: [320, 190], rotation: -8, scale: [1.3, 1.1], opacity: 0.9 }, props: { text: 'Bonjour', size: 72, weight: 700, align: 'center', color: '#FFC857' } }),
  shape: film({ type: 'shape.rect', transform: { position: { $k: [{ t: 0.5, v: [200, 180] }, { t: 2.5, v: [440, 180] }] } }, props: { size: [160, 100], fill: '#5B8CFF' } }),
};

describe.skipIf(!CHROME)('one-click animations, drawn', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const still = async (doc: TrammeDoc, t: number) => { await page.call('open', doc, { raster: 'gpu' }); const r = await page.call('still', t); expect(r.errors).toEqual([]); return r.url as string; };

  for (const [name, plain] of Object.entries(SUBJECTS)) {
    it(`ends each entrance and starts each exit on the ${name} itself`, async () => {
      const bad: string[] = [];
      for (const kind of MOTION_ENTRANCES) {
        const d = kind === 'slam' ? 4 / FPS : motionSettings(kind).duration;
        const ins = applyOps(plain, motionOps(plain, 'main', 'a', 'in', { kind }, motionTarget(registry, plain.compositions.main.layers.a), FPS)).doc;
        const outs = applyOps(plain, motionOps(plain, 'main', 'a', 'out', { kind }, motionTarget(registry, plain.compositions.main.layers.a), FPS)).doc;
        const end = 0.5 + d, start = 2.5 - d;
        if (await still(ins, end) !== await still(plain, end)) bad.push(`${kind}: the entrance ends elsewhere`);
        if (await still(outs, start) !== await still(plain, start)) bad.push(`${kind}: the exit starts elsewhere`);
        if (await still(ins, 0.5 + d / 4) === await still(plain, 0.5 + d / 4)) bad.push(`${kind}: the entrance does not show`);
        if (await still(outs, 2.5 - d / 4) === await still(plain, 2.5 - d / 4)) bad.push(`${kind}: the exit does not show`);
      }
      expect(bad).toEqual([]);
    }, 600_000);
  }
});
