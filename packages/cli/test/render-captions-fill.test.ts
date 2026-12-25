// A caption's word filling as it is said (plan I8), drawn in Chrome: the accent covers more of the word as the
// voice goes on, and the word before it is filled whole. Contributors without Chrome skip it.

import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 1080, H = 600;
const transcript = { version: 1, duration: 3, language: 'en', words: [{ w: 'Make', s: 0, e: 0.5 }, { w: 'something', s: 0.5, e: 1.5 }, { w: 'great', s: 1.5, e: 2 }] };

describe.skipIf(!CHROME)('a caption word filling as it is said', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  it('fills more of the word as the voice goes on', async () => {
    fs.writeFileSync(path.join(page.dir, 'fill.json'), JSON.stringify(transcript));
    const doc = {
      schema: 'tramme/1', meta: { title: 'fill' }, tokens: {}, root: 'main', assets: { words: { type: 'json', src: 'fill.json' } },
      compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 3, background: '#000000', motionBlur: { samples: 1, shutter: 0 }, order: ['cap'],
        layers: { cap: { type: 'captions', transform: { position: [W / 2, H / 2] }, props: { transcript: 'words', size: 90, highlight: 'fill', activeColor: '#FF0000', color: '#FFFFFF', animation: 'none' } } } } },
    };
    await page.call('open', doc, { raster: 'cpu' });
    const red = async (t: number) => {
      const r = await page.call('still', t);
      expect(r.errors).toEqual([]);
      const px = await page.pixels(r.url, W, H);
      let n = 0;
      for (let i = 0; i < W * H; i++) if (px[i * 3] > 180 && px[i * 3 + 1] < 80 && px[i * 3 + 2] < 80) n++;
      return n;
    };
    const quarter = await red(0.75), most = await red(1.35), after = await red(1.9);
    expect(quarter).toBeGreaterThan(200);
    expect(most).toBeGreaterThan(quarter * 1.5);
    // "Make" and "something" filled, most of "great"
    expect(after).toBeGreaterThan(most);
  }, 60_000);
});
