// The spectrum (plan H14.3): the audiogram pack's wave, in each of its styles, playing with the layer and moving
// with the sound, drawn in Chrome. Contributors without Chrome skip it.

import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 320, H = 180;

/** a sound loud in its lows for the first second, silent after */
const frames = 50, analysis = {
  version: 1, kind: 'audio-analysis', duration: 4, rate: 50,
  envelope: { rms: Array(200).fill(0.4), low: Array(200).fill(0.4), mid: Array(200).fill(0.4), high: Array(200).fill(0.4) },
  onsets: [], tempo: null, beats: [], downbeats: [], sections: [], bandsRate: 12.5,
  bands: Array.from({ length: 32 }, () => Array.from({ length: frames }, (_, f) => (f < 12 ? 0.9 : 0))),
};

const film = (style: string) => ({
  schema: 'tramme/1', meta: { title: 'spectrum' }, tokens: {}, root: 'main', plugins: ['pack'],
  assets: { pack: { type: 'module', src: 'plugins/audiogram.js' }, beat: { type: 'json', src: `data:application/json,${encodeURIComponent(JSON.stringify(analysis))}` } },
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 4, background: '#000000', order: ['w'], layers: {
    w: { type: 'audiogram.wave', transform: { position: [W / 2, H / 2] }, props: { analysis: 'beat', style, follow: 'time', size: [280, 140], count: 24, fill: '#FFFFFF', ink: '#FF0000' } },
  } } },
});

describe.skipIf(!CHROME)('the spectrum', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const lit = async (style: string, t: number) => {
    await page.call('open', film(style), { raster: 'gpu' });
    const r = await page.call('still', t);
    expect(r.errors).toEqual([]);
    const b = await sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).removeAlpha().raw().toBuffer();
    let n = 0, red = 0;
    for (let i = 0; i < b.length; i += 3) { if (b[i + 1] > 100) n++; if (b[i] > 200 && b[i + 1] < 60) red++; }
    return { n, red };
  };

  it('rises with the sound in every style, plays with the layer, and shows no playhead', async () => {
    for (const style of ['bars', 'mirror', 'line', 'ring', 'particles']) {
      const loud = await lit(style, 0.5), quiet = await lit(style, 2.5);
      expect(loud.n, style).toBeGreaterThan(quiet.n + 200);
      expect(loud.red, style).toBe(0);
    }
  }, 120_000);
});
