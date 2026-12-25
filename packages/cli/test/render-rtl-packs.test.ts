// The chat, interface and charts packs laid out for a language written from the right (plan I11), drawn by Chrome:
// the bubbles, the check boxes and the axes go to the other side, their writing kept readable. Contributors without
// Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

describe.skipIf(!CHROME)('packs mirrored for a language written from the right', () => {
  let page: AuditPage, units: typeof import('../../../scripts/audit/units.ts');
  beforeAll(async () => { units = await import('../../../scripts/audit/units.ts'); page = await units.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const W = 960, H = 540;
  const draw = async (name: string, props: Record<string, unknown>, lang?: string) => {
    const doc: any = units.docOf(units.units.find((x) => x.name === name)!, props);
    if (lang) doc.meta.lang = lang;
    doc.compositions.main.background = '#000000';
    await page.call('open', doc, { raster: 'cpu' });
    const r = await page.call('still', 1);
    expect(r.errors).toEqual([]);
    return page.pixels(r.url, W, H);
  };
  /** the mean x of the pixels a test picks */
  const meanX = (px: Uint8Array | number[], pick: (r: number, g: number, b: number) => boolean) => {
    let sum = 0, n = 0;
    for (let i = 0; i < W * H; i++) if (pick(px[i * 3], px[i * 3 + 1], px[i * 3 + 2])) { sum += i % W; n++; }
    return n ? sum / n : NaN;
  };
  const red = (r: number, g: number, b: number) => r > 180 && g < 90 && b < 90;
  const mirroredDiff = (a: Uint8Array | number[], b: Uint8Array | number[]) => {
    let d = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) d += Math.abs(a[(y * W + x) * 3 + c] - b[(y * W + (W - 1 - x)) * 3 + c]);
    return d / (W * H * 3);
  };

  it('moves the own bubbles to the left, by the project\'s language, its words unmirrored', async () => {
    const props = { script: 'A: hi there\nB: [0.2s] hello you', progress: 1, size: 40, mine: '#FF2020', screen: [600, 520] };
    const ltr = await draw('chat.thread', props), rtl = await draw('chat.thread', props, 'ar');
    expect(meanX(ltr, red)).toBeGreaterThan(W / 2 + 20);
    expect(meanX(rtl, red)).toBeLessThan(W / 2 - 20);
    expect(Math.abs(meanX(rtl, red) - (W - 1 - meanX(ltr, red)))).toBeLessThan(3);
    // a mirror of the picture would read backwards: the drawing differs from one
    expect(mirroredDiff(ltr, rtl)).toBeGreaterThan(0.5);
    const asked = await draw('chat.thread', { ...props, direction: 'ltr' }, 'ar');
    expect(meanX(asked, red)).toBeGreaterThan(W / 2 + 20);
  }, 60_000);

  it('puts a row\'s check on the right and a chart\'s axis on the other side', async () => {
    const row = { text: 'Plan the launch', done: true, accent: '#FF2020', width: 800 };
    expect(meanX(await draw('ui.row', row), red)).toBeLessThan(W / 2 - 200);
    expect(meanX(await draw('ui.row', { ...row, direction: 'rtl' }), red)).toBeGreaterThan(W / 2 + 200);
    const bars = { size: [800, 440], values: [{ label: 'a', value: 2 }, { label: 'b', value: 8 }, { label: 'c', value: 6 }], fill: '#FF2020', showValues: false };
    const a = await draw('chart.bar', bars), b = await draw('chart.bar', bars, 'he');
    // the first bar is the shortest: the bars' weight moves with the axis
    const firstBar = (px: Uint8Array | number[]) => { const xs: number[] = []; for (let x = 0; x < W; x++) { let n = 0; for (let y = 0; y < H; y++) if (red(px[(y * W + x) * 3], px[(y * W + x) * 3 + 1], px[(y * W + x) * 3 + 2])) n++; xs.push(n); } return xs; };
    const ca = firstBar(a), cb = firstBar(b);
    const left = (c: number[]) => c.findIndex((n) => n > 0), right = (c: number[]) => W - 1 - [...c].reverse().findIndex((n) => n > 0);
    expect(Math.abs(left(cb) - (W - 1 - right(ca)))).toBeLessThan(3);
    expect(ca[left(ca) + 3]).toBeLessThan(cb[left(cb) + 3]);
  }, 60_000);
});
