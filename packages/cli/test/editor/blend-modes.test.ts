// Blend modes (plan J11): the twenty-three, each a square over a backdrop, drawn by the preview, compared with the
// values the formulas give, to 2/255. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BLEND_MODES, compositePixel } from '@tramme/core';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const B = [204, 102, 51, 255], S = [64, 128, 191, 255];

describe.skipIf(!CHROME)('blend modes', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('draws each as the formulas mix it', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      const spots = BLEND_MODES.map((_, i) => [120 + (i % 8) * 140, 140 + Math.floor(i / 8) * 200] as [number, number]);
      await page.evaluate((modes, spots) => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        const ops: unknown[] = [
          { op: 'add', path: `/compositions/${c}/layers/bg`, value: { type: 'shape.rect', name: 'Fond', transform: { position: [640, 360] }, props: { size: [1280, 720], fill: '#cc6633' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'bg' },
        ];
        modes.forEach((b: string, i: number) => {
          ops.push({ op: 'add', path: `/compositions/${c}/layers/m${i}`, value: { type: 'shape.rect', name: b, blend: b, transform: { position: spots[i] }, props: { size: [80, 80], fill: '#4080bf' } } });
          ops.push({ op: 'add', path: `/compositions/${c}/order/-`, value: `m${i}` });
        });
        T.commit('setup', ops);
        T.select([]);
      }, [...BLEND_MODES], spots);
      await sleep(800);
      const view = await page.$eval('.viewport canvas', (cv) => { const r = cv.getBoundingClientRect(); return { x: r.x, y: r.y, k: r.width / 1280 }; });
      const shot = await page.screenshot({ clip: { x: view.x, y: view.y, width: 1280 * view.k, height: 720 * view.k }, encoding: 'base64' });
      const got = await page.evaluate(async (b64, k, spots) => {
        const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
        const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight), g = c.getContext('2d')!; g.drawImage(img, 0, 0);
        const s = img.naturalWidth / (1280 * k);
        return spots.map(([x, y]: [number, number]) => [...g.getImageData(Math.round(x * k * s), Math.round(y * k * s), 1, 1).data].slice(0, 3));
      }, shot as string, view.k, spots);
      const off: string[] = [];
      BLEND_MODES.forEach((b, i) => {
        const want = compositePixel(b, S, B).slice(0, 3);
        if (want.some((v, ch) => Math.abs(v - got[i][ch]) > 2)) off.push(`${b}: drawn ${got[i].join(',')}, computed ${want.join(',')}`);
      });
      expect(off).toEqual([]);
    } finally { await p.close(); }
  }, 120_000);
});
