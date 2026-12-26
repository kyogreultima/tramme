// Cropping in the picture (plan K10), with the mouse: a double click on an image shows its handles, an edge dragged and
// Enter keep the crop in one change with the picture where it was, a ratio chosen sets the frame's shape, a drag inside
// slides the picture, Escape leaves it as it was. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('cropping in the picture', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('crops an image by its handles, a ratio and a slide', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        const src = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><rect width="400" height="400" fill="#2EC4B6"/><rect x="400" width="400" height="400" fill="#FF4F79"/></svg>');
        T.commit('add', [{ op: 'add', path: '/assets/pic', value: { type: 'image', src } },
          { op: 'add', path: `/compositions/${c}/layers/i`, value: { type: 'image', name: 'Pic', transform: { position: [640, 360] }, props: { image: 'pic', size: [400, 400] } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'i' }]);
      });
      await sleep(800);
      const layer = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.i; });
      const onPage = (x: number, y: number) => page.evaluate((x, y) => { const r = document.querySelector('.stage svg.overlay')!.getBoundingClientRect(), T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return { x: r.x + (x / c.width) * r.width, y: r.y + (y / c.height) * r.height, k: r.width / c.width }; }, x, y);
      const open = async () => { const at = await onPage(600, 330); await page.mouse.click(at.x, at.y); await page.mouse.click(at.x, at.y, { count: 2 }); await page.waitForSelector('.crop-handle[data-h="e"]', { timeout: 10_000 }); };
      await open();
      // the whole picture shown while cropping: the layer drawn uncropped
      expect(await page.evaluate(() => { const T = (window as any).__tramme; return T.S.draft.peek()?.compositions[T.S.compId.peek()].layers.i.props.crop; })).toBe(false);
      // the right edge 100 px in
      const e = await page.evaluate(() => { const r = document.querySelector('.crop-handle[data-h="e"]')!.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
      const { k } = await onPage(0, 0);
      await page.mouse.move(e.x, e.y); await page.mouse.down(); await page.mouse.move(e.x - 100 * k, e.y, { steps: 6 });
      await page.mouse.up();
      await page.keyboard.press('Enter');
      await sleep(200);
      let l = await layer();
      expect(l.props.size.map((x: number) => Math.round(x))).toEqual([300, 400]);
      expect(l.transform.position.map((x: number) => Math.round(x))).toEqual([590, 360]);
      expect(l.props.fit).toBe('cover');
      expect(await page.$('.crop-handle')).toBeNull();
      await page.evaluate(() => (window as any).__tramme.undo());
      expect((await layer()).props.size).toEqual([400, 400]);
      // a ratio: 16:9 about the middle, as large as the picture lets it
      await open();
      await page.evaluate(() => document.querySelector<HTMLElement>('.crop-bar [data-ratio="16:9"]')!.click());
      await sleep(100);
      await page.evaluate(() => document.querySelector<HTMLElement>('.crop-done')!.click());
      await sleep(200);
      l = await layer();
      expect(l.props.size[0] / l.props.size[1]).toBeCloseTo(16 / 9, 3);
      await page.evaluate(() => (window as any).__tramme.undo());
      // a slide inside the frame: the picture moved under it, the frame kept
      await open();
      const mid = await onPage(640, 360);
      await page.mouse.move(mid.x + 20, mid.y + 20); await page.mouse.down(); await page.mouse.move(mid.x + 20 + 150 * k, mid.y + 20, { steps: 6 }); await page.mouse.up();
      await page.keyboard.press('Enter');
      await sleep(200);
      l = await layer();
      expect(l.props.size).toEqual([400, 400]);
      expect(l.transform.position).toEqual([640, 360]);
      expect(l.props.focus[0]).toBeCloseTo(0.5 - 150 / 800, 3);
      // Escape: nothing changed
      const before = JSON.stringify(await layer());
      await open();
      await page.mouse.move(e.x, e.y); await page.mouse.down(); await page.mouse.move(e.x - 80 * k, e.y, { steps: 4 }); await page.mouse.up();
      await page.keyboard.press('Escape');
      await sleep(200);
      expect(JSON.stringify(await layer())).toBe(before);
      expect(await page.evaluate(() => (window as any).__tramme.S.draft.peek())).toBeNull();
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
