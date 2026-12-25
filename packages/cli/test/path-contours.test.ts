// A path with several contours (plan I7) drawn in Chrome: a letter's hole stays open.

import fs from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { onePath, textToPaths } from '@tramme/interop/text-paths';
import { pathBounds } from '@tramme/core';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 320, H = 320;
const inter = new Uint8Array(fs.readFileSync(new URL('../../../examples/launch-film/assets/fonts/Inter.ttf', import.meta.url)));

describe.skipIf(!CHROME)('a path with several contours in Chrome', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  it('leaves the hole of an "o" open', async () => {
    const o = onePath(textToPaths(inter, [{ text: 'o', x: 0, y: 0 }], { size: 280 })![0].contours)!;
    const b = pathBounds(o)!, cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    const doc = {
      schema: 'tramme/1', meta: { title: 'o' }, tokens: {}, assets: {}, root: 'main',
      compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', order: ['o'], layers: { o: { type: 'shape.path', transform: { position: [W / 2 - cx, H / 2 - cy] }, props: { path: o, fill: '#FFFFFF' } } } } },
    };
    await page.call('open', doc, { raster: 'cpu' });
    const r = await page.call('still', 0);
    expect(r.errors).toEqual([]);
    const px = await page.pixels(r.url, W, H), at = (x: number, y: number) => px[(Math.round(y) * W + Math.round(x)) * 3];
    // the middle open, the ring drawn
    expect(at(W / 2, H / 2)).toBeLessThan(30);
    expect(at(W / 2 - b.w / 2 + 8, H / 2)).toBeGreaterThan(220);
  }, 60_000);
});
