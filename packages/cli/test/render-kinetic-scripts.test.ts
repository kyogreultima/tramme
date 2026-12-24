// Kinetic text lands exactly as the Text layer draws (plan C11): an emoji family, Arabic, Hindi and a
// decomposed accent, at the end of the animation, pixel for pixel. Contributors without Chrome skip
// it (CHROME_PATH points to one).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 640, H = 360, SIZE = 72;
const doc = (layer: Record<string, unknown>) => ({
  schema: 'tramme/1', meta: { title: 'kinetic' }, tokens: {}, root: 'main',
  assets: { kinetic: { type: 'module', src: 'plugins/kinetic.js' } }, plugins: ['kinetic'],
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 4, background: '#000000', motionBlur: { samples: 1, shutter: 0 }, layers: { a: layer }, order: ['a'] } },
});

describe.skipIf(!CHROME)('kinetic text in every script', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const still = async (d: unknown, t: number) => {
    await page.call('open', d, { raster: 'cpu' });
    const r = await page.call('still', t);
    expect(r.errors).toEqual([]);
    return page.pixels(r.url, W, H);
  };

  for (const text of ['👩‍👩‍👧', 'مرحبا بكم', 'नमस्ते दुनिया', 'Cafe\u0301 e\u0301te\u0301']) {
    it(`lands "${text}" as the Text layer draws it`, async () => {
      const kinetic = await still(doc({ type: 'text.kinetic', transform: { position: [W / 2, H / 2] }, props: { text, size: SIZE, mode: 'scatter', weight: 800, tracking: -0.01, lineHeight: 1.15 } }), 3.5);
      // the Text layer at the kinetic line's baseline (its block centred on the position)
      const plain = await still(doc({ type: 'text', transform: { position: [W / 2, H / 2 + SIZE * (0.82 - 1.15 / 2)] }, props: { text, size: SIZE, weight: 800, tracking: -0.01, align: 'center', color: '#FFFFFF' } }), 3.5);
      let differ = 0, inked = 0;
      for (let i = 0; i < kinetic.length; i++) { if (Math.abs(kinetic[i] - plain[i]) > 8) differ++; if (plain[i] > 64) inked++; }
      expect(inked).toBeGreaterThan(200);
      expect(differ).toBeLessThanOrEqual(inked * 0.01);
    }, 60_000);
  }
});
