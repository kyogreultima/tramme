// A GIF of the showreel made scene by scene (plan D5) weighs at least 30 % less than the GIF made
// before (a palette for each frame, each frame whole), from the same frames: the GIF preset's size
// (640 px) and rate (15 frames a second). Contributors without Chrome skip it.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyPalette, GIFEncoder, quantize } from 'gifenc';
import { CHROME } from '../src/browser.ts';
import { GifScenes } from '../../../apps/editor/src/gif/encoder.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const W = 640, H = 360, FPS = 15;

describe.skipIf(!CHROME)('a GIF of the showreel', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });

  it('weighs at least 30 % less made scene by scene', async () => {
    const doc = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/showreel/document.tramme.json'), 'utf8'));
    const c = doc.compositions[doc.root];
    await page.call('open', doc, { base: '/examples/showreel/document.tramme.json', scale: W / c.width });
    const frames: Uint8Array[] = [];
    for (let k = 0; k < Math.round(c.duration * FPS); k++) {
      const r = await page.call('still', k / FPS);
      const { data } = await sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).ensureAlpha().resize(W, H, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
      frames.push(new Uint8Array(data));
    }
    // before: a palette for each frame, each frame whole
    const old = GIFEncoder();
    for (const px of frames) {
      const palette = quantize(px, 256, { format: 'rgba4444', oneBitAlpha: true });
      const transparentIndex = palette.findIndex((p) => p[3] === 0);
      old.writeFrame(applyPalette(px, palette, 'rgba4444'), W, H, { palette, delay: Math.round(1000 / FPS), transparent: transparentIndex >= 0, transparentIndex: Math.max(0, transparentIndex) });
    }
    old.finish();
    const gif = new GifScenes({ width: W, height: H, delay: Math.round(1000 / FPS) });
    for (const px of frames) gif.add(px);
    const now = gif.finish();
    console.log(`showreel GIF: ${(old.bytes().length / 1e6).toFixed(2)} MB before, ${(now.length / 1e6).toFixed(2)} MB scene by scene (${frames.length} frames)`);
    expect(now.length).toBeLessThan(old.bytes().length * 0.7);
  }, 600_000);
});
