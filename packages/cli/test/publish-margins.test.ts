// A film published for a place keeps its framing (plan D1): for each destination, a film with a
// shape 100 px from its four edges is exported with the same margins, relative to the film's
// picture; at the place's proportions the export renders it at the place's size, otherwise a
// version holds it whole. The document itself is the same before and after.
// Contributors without Chrome skip these (CHROME_PATH points to one).

import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyOps, type TrammeDoc } from '@tramme/core';
import { CHROME } from '../src/browser.ts';
import { exportTargetOf, PUBLISH_PRESETS, reframeOps } from '../../../apps/editor/src/publish.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 1280, H = 720, M = 100;
const film = (): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'margins' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'Film', width: W, height: H, fps: 24, duration: 1, background: '#1E2A38', motionBlur: { samples: 1, shutter: 0 },
    layers: { box: { type: 'shape.rect', transform: { position: [W / 2, H / 2] }, props: { size: [W - 2 * M, H - 2 * M], fill: '#F5F0E8' } } }, order: ['box'] } },
} as unknown as TrammeDoc);

/** the box drawn in a picture: the bounds of its light pixels */
async function boxOf(png: Buffer) {
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let x0 = info.width, y0 = info.height, x1 = -1, y1 = -1;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    if (data[(y * info.width + x) * 3] < 200) continue;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return { width: info.width, height: info.height, x0, y0, x1: x1 + 1, y1: y1 + 1 };
}

describe.skipIf(!CHROME)('a film published for each place', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });

  const shot = async (d: TrammeDoc, compId: string, scale: number) => {
    await page.call('open', d, { raster: 'cpu', scale, compId });
    const r = await page.call('still', 0.5);
    expect(r.errors).toEqual([]);
    return boxOf(Buffer.from((r.url as string).split(',')[1], 'base64'));
  };

  for (const p of PUBLISH_PRESETS) {
    it(`${p.id}: the same margins, the document unchanged`, async () => {
      const doc = film(), before = structuredClone(doc), c = doc.compositions.main;
      const target = exportTargetOf(c, p);
      let b, area;
      if (target) {
        // the place's proportions: the composition rendered at the place's size
        b = await shot(doc, 'main', target.scale);
        expect([b.width, b.height]).toEqual([target.width, target.height]);
        area = { x: 0, y: 0, w: target.width, h: target.height };
      } else {
        // other proportions: a version that holds the film whole, on its colour or a gradient of it
        const frame = { width: p.width, height: p.height! }, r = reframeOps(doc, 'main', frame, p.id === 'short' ? 'gradient' : 'plate', c.name);
        const v = applyOps(doc, r.ops).doc;
        expect(v.compositions.main).toEqual(before.compositions.main);
        b = await shot(v, r.compId, 1);
        expect([b.width, b.height]).toEqual([frame.width, frame.height]);
        const k = Math.min(frame.width / W, frame.height / H);
        area = { x: (frame.width - W * k) / 2, y: (frame.height - H * k) / 2, w: W * k, h: H * k };
      }
      const rel = (v: number, at: number, size: number, of: number) => ((v - at) / size) * of;
      // each edge of the box at 100 px of the film's picture, within a pixel of the film
      expect(Math.abs(rel(b.x0, area.x, area.w, W) - M)).toBeLessThan(2.5);
      expect(Math.abs(rel(b.y0, area.y, area.h, H) - M)).toBeLessThan(2.5);
      expect(Math.abs(rel(b.x1, area.x, area.w, W) - (W - M))).toBeLessThan(2.5);
      expect(Math.abs(rel(b.y1, area.y, area.h, H) - (H - M))).toBeLessThan(2.5);
      expect(doc).toEqual(before);
    }, 60_000);
  }
});
