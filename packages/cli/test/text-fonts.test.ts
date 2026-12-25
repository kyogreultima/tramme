// A variable font's axes and the font's features on a text layer (plan I4), with Inter (a variable font in the
// examples): the weight drives its wght axis, an axis set by its tag changes the letters, and tnum gives figures of
// one width. Contributors without Chrome skip it.

import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 800, H = 200, X = 40;
const film = (props: Record<string, unknown>) => ({
  schema: 'tramme/1', meta: { title: 'fonts' }, tokens: {}, root: 'main',
  assets: { inter: { type: 'font', src: '/examples/launch-film/assets/fonts/Inter.ttf', family: 'Inter' } },
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', order: ['t'], layers: {
    t: { type: 'text', transform: { position: [X, 140] }, props: { text: 'Hamburg 1111', size: 80, color: '#FFFFFF', font: 'inter', ...props } },
  } } },
});

describe.skipIf(!CHROME)('a variable font on a text layer', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const shot = async (props: Record<string, unknown>) => {
    await page.call('open', film(props), { raster: 'gpu' });
    const r = await page.call('still', 0);
    expect(r.errors).toEqual([]);
    const px = await sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).removeAlpha().raw().toBuffer();
    let n = 0, right = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (px[(y * W + x) * 3] > 128) { n++; right = Math.max(right, x); }
    return { px, n, right };
  };

  it('follows the weight along its axis, an axis set by its tag, and its features', async () => {
    const thin = await shot({ weight: 100 }), regular = await shot({ weight: 400 }), black = await shot({ weight: 900 });
    // a real thin weight and a real black one: far less ink, far more (a faked bold only adds a little)
    expect(thin.n).toBeLessThan(regular.n * 0.6);
    expect(black.n).toBeGreaterThan(regular.n * 1.4);
    // the same axis set by its tag
    const tagged = await shot({ weight: 400, axes: { wght: 900 } });
    expect(Math.abs(tagged.n - black.n) / black.n).toBeLessThan(0.05);
    // figures of one width: tnum makes the ones as wide as the widest figure
    const tab = await shot({ features: 'tnum' });
    expect(tab.right).toBeGreaterThan(regular.right + 40);
  }, 120_000);
});
