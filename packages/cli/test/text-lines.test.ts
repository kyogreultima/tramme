// Outlines, lines and a marker on text (plan I2): an outline behind the letters keeps their shape, one over them
// eats into it, a second goes around the first, and the underline, strike-through and highlight land where a
// reader expects them. Contributors without Chrome skip it.

import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 640, H = 240, BASE = 140;
const film = (props: Record<string, unknown>) => ({
  schema: 'tramme/1', meta: { title: 'lines' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', order: ['t'], layers: {
    t: { type: 'text', transform: { position: [60, BASE] }, props: { text: 'Bold type', size: 96, weight: 800, color: '#FFFFFF', ...props } },
  } } },
});

describe.skipIf(!CHROME)('lines on text', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const shot = async (props: Record<string, unknown>) => {
    await page.call('open', film(props), { raster: 'gpu' });
    const r = await page.call('still', 0);
    expect(r.errors).toEqual([]);
    return sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).removeAlpha().raw().toBuffer();
  };
  const is = (px: Buffer, i: number, c: 'white' | 'red' | 'blue' | 'yellow') => {
    const [r, g, b] = [px[i * 3], px[i * 3 + 1], px[i * 3 + 2]];
    return c === 'white' ? r > 200 && g > 200 && b > 200 : c === 'red' ? r > 200 && g < 60 && b < 60 : c === 'blue' ? b > 200 && r < 60 && g < 60 : r > 200 && g > 200 && b < 60;
  };
  const count = (px: Buffer, c: 'white' | 'red' | 'blue' | 'yellow', rows?: [number, number]) => { let n = 0; for (let y = rows?.[0] ?? 0; y < (rows?.[1] ?? H); y++) for (let x = 0; x < W; x++) if (is(px, y * W + x, c)) n++; return n; };

  it('keeps the letters whole with an outline behind them, eats into them with one over them', async () => {
    const plain = await shot({});
    const letters = [...Array(W * H).keys()].filter((i) => is(plain, i, 'white'));
    expect(letters.length).toBeGreaterThan(2000);
    const behind = await shot({ stroke: '#FF0000', strokeWidth: 6 });
    const kept = letters.filter((i) => is(behind, i, 'white')).length / letters.length;
    expect(kept).toBeGreaterThan(0.97);
    expect(count(behind, 'red')).toBeGreaterThan(1500);
    const front = await shot({ stroke: '#FF0000', strokeWidth: 6, strokePosition: 'front' });
    expect(letters.filter((i) => is(front, i, 'white')).length / letters.length).toBeLessThan(0.85);
    // a second outline around the first
    const two = await shot({ stroke: '#FF0000', strokeWidth: 6, stroke2: '#0000FF', stroke2Width: 8 });
    expect(count(two, 'blue')).toBeGreaterThan(1500);
    expect(count(two, 'red')).toBeGreaterThan(1000);
  }, 60_000);

  it('underlines below the baseline, strikes through the middle and highlights behind the letters', async () => {
    const under = await shot({ underline: true, underlineColor: '#FF0000' });
    expect(count(under, 'red', [BASE + 4, BASE + 24])).toBeGreaterThan(250 * 3);
    expect(count(under, 'red', [0, BASE])).toBe(0);
    const struck = await shot({ strike: true, underlineColor: '#FF0000' });
    expect(count(struck, 'red', [BASE - 40, BASE - 14])).toBeGreaterThan(250 * 3);
    const marked = await shot({ highlight: '#FFFF00' });
    // the marker sits behind the letters: they stay white over it
    expect(count(marked, 'yellow', [BASE - 40, BASE + 12])).toBeGreaterThan(2000);
    expect(count(marked, 'white')).toBeGreaterThan(2000);
  }, 60_000);
});
