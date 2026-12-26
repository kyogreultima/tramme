// Text styles (plan F4), all 41, drawn in Chrome on a short title: each style draws without an error, changes the plain
// title, and no two styles give the same picture. Their families are not fetched here: each is drawn in the browser's
// own sans serif, so what tells them apart is their colours, outlines, backgrounds and effects. Contributors without
// Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { applyOps, type TrammeDoc } from '@tramme/core';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';
import { TEXT_STYLES, textStyleOps } from '../../../apps/editor/src/text-styles.ts';
import { editorRegistry } from '../../../apps/editor/src/vocabulary.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 320, H = 180, reg = editorRegistry();
const film = (): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'styles' }, root: 'main', assets: {}, tokens: { accent: { type: 'color', value: '#FF4F79' }, accent2: { type: 'color', value: '#FFC857' } },
  compositions: { main: { name: 'Main', width: W, height: H, fps: 30, duration: 4, background: '#1D2433', order: ['t'], layers: {
    t: { type: 'text', transform: { position: [W / 2, H / 2 + 20] }, props: { text: 'Bold', size: 70, align: 'center', color: '#FFFFFF' } },
  } } },
} as unknown as TrammeDoc);

describe.skipIf(!CHROME)('text styles, drawn', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });

  it('each changes the title, and no two give the same picture', async () => {
    // drawn after their entrances, at 3.5 s
    const draw = async (doc: TrammeDoc) => { await page.call('open', doc, { raster: 'gpu' }); const r = await page.call('still', 3.5); expect(r.errors, JSON.stringify(doc.compositions.main.layers.t.effects ?? [])).toEqual([]); return sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).removeAlpha().raw().toBuffer(); };
    const plain = await draw(film());
    const shots = new Map<string, Buffer>(), bad: string[] = [];
    for (const s of TEXT_STYLES) {
      const doc = film();
      const px = await draw(applyOps(doc, textStyleOps(doc, 'main', ['t'], s, reg)).doc);
      if (units!.gap(plain, px).mean < 1) bad.push(`${s.id}: barely changes the title`);
      shots.set(s.id, px);
    }
    const ids = [...shots.keys()];
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const g = units!.gap(shots.get(ids[i])!, shots.get(ids[j])!);
      if (g.mean < 0.4) bad.push(`${ids[i]} and ${ids[j]} look the same (mean ${g.mean.toFixed(2)})`);
    }
    expect(bad).toEqual([]);
  }, 600_000);
});
