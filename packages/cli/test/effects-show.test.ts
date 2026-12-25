// An effect added shows at once (plan H1): each of the engine's effects, with what the menu sets (and the layer or
// file it cannot do without, given), changes the sample picture; and a layer's effects turned down to half show half.
// Contributors without Chrome skip it.

import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;

describe.skipIf(!CHROME)('an effect added shows at once', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const still = async (doc: unknown, t: number) => {
    await page.call('open', doc, { raster: 'gpu' });
    const r = await page.call('still', t);
    expect(r.errors).toEqual([]);
    return sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).removeAlpha().raw().toBuffer();
  };

  it('changes the picture, each of the engine\'s effects, as the menu adds it', async () => {
    const { docOf, gap, timeOf } = units!;
    const engine = units!.units.filter((u) => u.kind === 'effect' && !u.pack && !u.def.transition);
    expect(engine.length).toBeGreaterThanOrEqual(30);
    const bare = await still(docOf({ kind: 'preset', name: '-', def: {} }), 1.6), silent: string[] = [];
    for (const u of engine) {
      // against the same picture without the effect (one that reads other moments is shown on a picture that moves)
      const doc = docOf(u), plain = structuredClone(doc) as any;
      delete plain.compositions.main.effects; delete plain.compositions.main.layers.g?.effects;
      const ref = plain.compositions.main.layers.g?.transform ? await still(plain, timeOf(u)) : bare;
      if (gap(await still(doc, timeOf(u)), ref).worst < 12) silent.push(u.name);
    }
    expect(silent).toEqual([]);
  }, 300_000);

  it('shows half of a layer\'s effects at half strength, its shadow too', async () => {
    const doc = (mix?: number, effects = true) => ({
      schema: 'tramme/1', meta: { title: 'mix' }, tokens: {}, assets: {}, root: 'main',
      compositions: { main: { name: 'main', width: 320, height: 180, fps: 30, duration: 1, background: '#808080', order: ['a'], layers: {
        a: { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [160, 80], fill: '#FF0000' }, ...(mix === undefined ? {} : { effectsMix: mix }),
          effects: effects ? [{ id: 't', type: 'fx.tint', props: { color: '#0000FF', amount: 1 } }, { id: 's', type: 'fx.shadow', props: { color: '#000000', blur: 0, offset: [0, 50] } }] : [] },
      } } },
    });
    const px = (b: Buffer, x: number, y: number) => [b[(y * 320 + x) * 3], b[(y * 320 + x) * 3 + 1], b[(y * 320 + x) * 3 + 2]];
    const full = await still(doc(), 0.5), half = await still(doc(0.5), 0.5), none = await still(doc(0), 0.5), plain = await still(doc(undefined, false), 0.5);
    // the rectangle: blue, half way between red and blue, red
    expect(px(full, 160, 90)[2]).toBeGreaterThan(240);
    expect(Math.abs(px(half, 160, 90)[0] - 128)).toBeLessThan(6);
    expect(Math.abs(px(half, 160, 90)[2] - 128)).toBeLessThan(6);
    // its shadow under it, half as dark
    expect(px(full, 160, 133)[0]).toBeLessThan(10);
    expect(Math.abs(px(half, 160, 133)[0] - 64)).toBeLessThan(8);
    expect(units!.gap(none, plain).worst).toBeLessThan(2);
  }, 120_000);
});
