// A split screen's panels swapped by dragging one onto the other (plan N15): their pictures change places, each
// panel keeping its place and size. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('a split screen in the viewer', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('swaps two panels dropped one onto the other', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        const svg = (fill: string) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="${fill}"/></svg>`);
        const panel = (asset: string, x: number) => ({ type: 'image', name: asset, transform: { position: [x, 360] }, props: { image: asset, size: [636, 720], fit: 'cover' } });
        T.commit('split', [
          { op: 'add', path: '/assets/teal', value: { type: 'image', src: svg('#2EC4B6') } },
          { op: 'add', path: '/assets/pink', value: { type: 'image', src: svg('#FF4F79') } },
          { op: 'add', path: `/compositions/${c}/layers/split-panel-1`, value: panel('teal', 318) },
          { op: 'add', path: `/compositions/${c}/layers/split-panel-2`, value: panel('pink', 962) },
          { op: 'replace', path: `/compositions/${c}/order`, value: ['split-panel-1', 'split-panel-2'] },
        ]);
      });
      await sleep(800);
      const onPage = (x: number, y: number) => page.evaluate((x, y) => { const r = document.querySelector('.stage svg.overlay')!.getBoundingClientRect(), T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return { x: r.x + (x / c.width) * r.width, y: r.y + (y / c.height) * r.height }; }, x, y);
      // grabbed away from its centre, where a selected layer's anchor point is the handle
      const from = await onPage(418, 260), to = await onPage(962, 360);
      await page.mouse.click(from.x, from.y);
      await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 10 }); await page.mouse.up();
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers['split-panel-1'].props.image === 'pink'; }, { timeout: 10_000 });
      const layers = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers; });
      expect(layers['split-panel-2'].props.image).toBe('teal');
      // each stayed in its place
      expect(layers['split-panel-1'].transform.position).toEqual([318, 360]);
      expect(layers['split-panel-2'].transform.position).toEqual([962, 360]);
    } finally { await p.close(); }
  }, 180_000);
});
