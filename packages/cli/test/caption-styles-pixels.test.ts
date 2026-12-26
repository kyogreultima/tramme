// Caption styles (plan F8), drawn in Chrome on a real sentence said: each style draws without an error, changes the
// plain captions, and no two styles give the same picture. Their families are not fetched here. Contributors without
// Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { applyOps, type TrammeDoc } from '@tramme/core';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';
import { CAPTION_STYLES, captionStyleOps } from '../../../apps/editor/src/caption-styles.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 360, H = 240;
const WORDS = [['Une', 0.3, 0.6], ['image', 0.6, 1.0], ['vaut', 1.0, 1.3], ['mille', 1.3, 1.7], ['mots', 1.7, 2.4]].map(([w, s, e]) => ({ w, s, e }));
const film = (): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'captions' }, root: 'main', tokens: { accent: { type: 'color', value: '#FF4F79' }, accent2: { type: 'color', value: '#FFC857' } },
  assets: { words: { type: 'json', name: 'Words', src: `data:application/json,${encodeURIComponent(JSON.stringify({ words: WORDS }))}` } },
  compositions: { main: { name: 'Main', width: W, height: H, fps: 30, duration: 3, background: '#3A5A7A', order: ['cap'], layers: {
    cap: { type: 'captions', transform: { position: [W / 2, H / 2] }, props: { transcript: 'words', size: 34, width: 320, maxWords: 4 } },
  } } },
} as unknown as TrammeDoc);

describe.skipIf(!CHROME)('caption styles, drawn', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });

  it('each changes the captions, and no two give the same picture', async () => {
    // "mille" being said
    const draw = async (doc: TrammeDoc) => { await page.call('open', doc, { raster: 'gpu' }); const r = await page.call('still', 1.5); expect(r.errors).toEqual([]); return sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).removeAlpha().raw().toBuffer(); };
    const plain = await draw(film());
    const shots = new Map<string, Buffer>(), bad: string[] = [];
    for (const s of CAPTION_STYLES) {
      const doc = film();
      const px = await draw(applyOps(doc, captionStyleOps(doc, [{ compId: 'main', id: 'cap' }], s)).doc);
      if (units!.gap(plain, px).mean < 0.5) bad.push(`${s.id}: barely changes the captions`);
      shots.set(s.id, px);
    }
    const ids = [...shots.keys()];
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const g = units!.gap(shots.get(ids[i])!, shots.get(ids[j])!);
      if (g.mean < 0.3) bad.push(`${ids[i]} and ${ids[j]} look the same (mean ${g.mean.toFixed(2)})`);
    }
    expect(bad).toEqual([]);
  }, 600_000);
});
