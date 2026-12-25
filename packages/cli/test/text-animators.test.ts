// The text animator (plan I5): a text whose animators are at rest is the text as it always was, to the pixel; a
// rise by letter halfway through has its first letters in place and its last ones still low and faint.
// Contributors without Chrome skip it.

import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
// widths a multiple of 8, as the renderer's canvas is
const W = 896, H = 304;
const RISE = [{ unit: 'letter', start: 0, end: 0.25, shape: 'ramp', time: { at: 0, duration: 1, ease: 'linear' }, values: { position: [0, 60], opacity: 0 } }];
const film = (props: Record<string, unknown>) => ({
  schema: 'tramme/1', meta: { title: 'animators' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 2, background: '#000000', order: ['t'], layers: {
    t: { type: 'text', transform: { position: [40, 150] }, props: { text: 'Letters rising one by one', size: 64, color: '#FFFFFF', ...props } },
  } } },
});

describe.skipIf(!CHROME)('the text animator', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const shot = async (props: Record<string, unknown>, t: number) => {
    await page.call('open', film(props), { raster: 'gpu' });
    const r = await page.call('still', t);
    expect(r.errors).toEqual([]);
    return sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).removeAlpha().raw().toBuffer();
  };
  const ink = (px: Buffer, x0: number, x1: number) => { let n = 0, ys = 0; for (let y = 0; y < H; y++) for (let x = x0; x < x1; x++) { const v = px[(y * W + x) * 3]; if (v > 100) { n++; ys += y; } } return { n, y: n ? ys / n : 0 }; };

  it('is the text as it always was once at rest, also in a column, outlined and in runs', async () => {
    for (const extra of [{}, { width: 400 }, { stroke: '#FF0000', strokeWidth: 4 }, { text: [{ text: 'Letters ' }, { text: 'rising', style: { weight: 800, color: '#E5402A' } }, { text: ' one by one' }] }]) {
      const plain = await shot(extra, 1.5), done = await shot({ ...extra, animators: RISE }, 1.5);
      expect(units!.gap(done, plain).worst, JSON.stringify(extra)).toBe(0);
    }
  }, 120_000);

  it('rises letter by letter: halfway, the first letters in place, the last still low and faint', async () => {
    const rest = await shot({}, 1.5), half = await shot({ animators: RISE }, 0.5), start = await shot({ animators: RISE }, 0);
    // at the start, nothing shows
    expect(ink(start, 0, W).n).toBe(0);
    const left = [40, 300] as const, right = [560, 856] as const;
    expect(Math.abs(ink(half, ...left).n - ink(rest, ...left).n) / ink(rest, ...left).n).toBeLessThan(0.05);
    expect(ink(half, ...right).n).toBeLessThan(ink(rest, ...right).n * 0.7);
    const r = ink(half, ...right);
    if (r.n) expect(r.y).toBeGreaterThan(ink(rest, ...right).y + 5);
  }, 120_000);

  it('moves whole words with a word unit', async () => {
    const words = await shot({ animators: [{ unit: 'word', start: 0, end: 0.5, shape: 'square', values: { position: [0, 80] } }] }, 0);
    const rest = await shot({}, 0);
    // the first two words (of four) moved down, the rest in place
    expect(ink(words, 40, 300).y).toBeGreaterThan(ink(rest, 40, 300).y + 40);
    expect(Math.abs(ink(words, 620, 856).y - ink(rest, 620, 856).y)).toBeLessThan(1);
  }, 120_000);
});
