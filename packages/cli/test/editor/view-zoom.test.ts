// The picture's view (plan K11), with the mouse and the keys: Ctrl and the wheel zoom about the pointer, the wheel
// alone moves the view, Ctrl+0, Ctrl+plus and minus, Shift+2 frames the selection, Shift+1 fits, up to 3200 %, and
// Space held to move the view does not also play. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('the picture\'s view', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('zooms about the pointer, by keys and to the selection', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [{ op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', transform: { position: [1000, 200] }, props: { size: [100, 100], fill: '#2EC4B6' } } }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' }]);
      });
      await sleep(500);
      // where a picture point is on the page, and the zoom
      const view = () => page.evaluate(() => { const r = document.querySelector('.stage svg.overlay')!.getBoundingClientRect(), T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return { x: r.x, y: r.y, k: r.width / c.width }; });
      const v0 = await view();
      // the point (320, 180) under the pointer stays under it
      const at = { x: v0.x + 320 * v0.k, y: v0.y + 180 * v0.k };
      await page.mouse.move(at.x, at.y);
      await page.keyboard.down('Control'); await page.mouse.wheel({ deltaY: -400 }); await page.keyboard.up('Control');
      await sleep(200);
      const v1 = await view();
      expect(v1.k).toBeGreaterThan(v0.k * 1.5);
      expect(Math.abs(v1.x + 320 * v1.k - at.x)).toBeLessThan(2);
      expect(Math.abs(v1.y + 180 * v1.k - at.y)).toBeLessThan(2);
      // the wheel alone moves the view
      await page.mouse.wheel({ deltaY: 100 });
      await sleep(200);
      const v2 = await view();
      expect(v2.k).toBeCloseTo(v1.k, 6);
      expect(Math.round(v1.y - v2.y)).toBe(100);
      // Ctrl+0: 100 %; Ctrl+plus: the next step
      await page.keyboard.down('Control'); await page.keyboard.press('Digit0'); await page.keyboard.up('Control');
      await sleep(100);
      expect((await view()).k).toBeCloseTo(1, 3);
      await page.keyboard.down('Control'); await page.keyboard.press('Equal'); await page.keyboard.up('Control');
      await sleep(100);
      expect((await view()).k).toBeCloseTo(1.5, 3);
      // up to 3200 %
      for (let i = 0; i < 12; i++) { await page.keyboard.down('Control'); await page.keyboard.press('Equal'); await page.keyboard.up('Control'); }
      await sleep(100);
      expect((await view()).k).toBeCloseTo(32, 3);
      expect(await page.$('.stage.pixels')).not.toBeNull();
      // Shift+2: the layer framed in the middle of the view
      await page.evaluate(() => (window as any).__tramme.select(['a']));
      await page.keyboard.down('Shift'); await page.keyboard.press('Digit2'); await page.keyboard.up('Shift');
      await sleep(100);
      const v3 = await view(), host = await page.$eval('.viewport', (x) => { const r = x.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
      expect(Math.abs(v3.x + 1000 * v3.k - host.x)).toBeLessThan(40);
      expect(v3.k).toBeGreaterThan(2);
      // Shift+1: fitted again
      await page.keyboard.down('Shift'); await page.keyboard.press('Digit1'); await page.keyboard.up('Shift');
      await sleep(100);
      expect((await view()).k).toBeCloseTo(v0.k, 3);
      // Space held and dragged moves the view and does not play; Space pressed alone plays
      await page.evaluate(() => (window as any).__tramme.select([]));
      const before = await view();
      await page.mouse.move(before.x + 50, before.y + 50);
      await page.keyboard.down('Space');
      await sleep(50);
      await page.mouse.down(); await page.mouse.move(before.x + 150, before.y + 90, { steps: 5 }); await page.mouse.up();
      await page.keyboard.up('Space');
      await sleep(100);
      const after = await view();
      expect(Math.round(after.x - before.x)).toBe(100);
      expect(await page.evaluate(() => (window as any).__tramme.S.playing.peek())).toBe(false);
      await page.keyboard.press('Space');
      expect(await page.evaluate(() => (window as any).__tramme.S.playing.peek())).toBe(true);
      await page.keyboard.press('Space');
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
