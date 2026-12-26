// A layer's path in the picture (plan K8.2), with the mouse: its keys and frame dots drawn, a key dragged, its path
// bent by pressing it twice, a tangent pulled, a key added by a click on the path, the layer oriented from its menu.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('a path in the picture', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('drags, bends and adds keys on the path, each one undo', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [{ op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', transform: { position: { $k: [{ t: 0, v: [200, 500] }, { t: 1, v: [640, 200] }, { t: 2, v: [1080, 500] }] } }, props: { size: [60, 60], fill: '#2EC4B6' } } }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' }]);
        T.select(['a']); T.setTime(3);
      });
      await page.waitForSelector('.motion-path .path-key', { timeout: 15_000 });
      expect(await page.$$eval('.motion-path .path-key', (x) => x.length)).toBe(3);
      expect(await page.$$eval('.motion-path .path-dot', (x) => x.length)).toBe(61);
      const keys = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.transform.position.$k; });
      const onPage = (x: number, y: number) => page.evaluate((x, y) => { const r = document.querySelector('.stage svg.overlay')!.getBoundingClientRect(), T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return { x: r.x + (x / c.width) * r.width, y: r.y + (y / c.height) * r.height }; }, x, y);
      // the middle key dragged 100 px down
      const k1 = await onPage(640, 200), k1b = await onPage(640, 300);
      await page.mouse.move(k1.x, k1.y); await page.mouse.down(); await page.mouse.move(k1b.x, k1b.y, { steps: 6 }); await page.mouse.up();
      await sleep(300);
      const moved = (await keys())[1].v;
      expect(Math.abs(moved[1] - 300)).toBeLessThan(3);
      await page.evaluate(() => (window as any).__tramme.undo());
      expect((await keys())[1].v).toEqual([640, 200]);
      // pressed twice: its tangents out
      await page.mouse.click(k1.x, k1.y); await page.mouse.click(k1.x, k1.y);
      await sleep(300);
      expect((await keys())[1].bend.out[1]).toBeCloseTo(0, 3);
      await page.waitForSelector('.path-tangent-handle', { timeout: 10_000 });
      // the out handle pulled up: the in handle follows on the other side
      const h = await page.evaluate(() => { const els = [...document.querySelectorAll('.path-tangent-handle')]; const r = els[1].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
      await page.mouse.move(h.x, h.y); await page.mouse.down(); await page.mouse.move(h.x, h.y - 80, { steps: 6 }); await page.mouse.up();
      await sleep(300);
      const bend = (await keys())[1].bend;
      expect(bend.out[1]).toBeLessThan(-20);
      expect(bend.in[1]).toBeGreaterThan(20);
      // a click on the path near the first quarter: a key added there
      const dot = await page.evaluate(() => { const d = document.querySelectorAll('.motion-path .path-dot')[15].getBoundingClientRect(); return { x: d.x + d.width / 2, y: d.y + d.height / 2 }; });
      await page.mouse.click(dot.x, dot.y);
      await sleep(300);
      expect((await keys()).map((k: { t: number }) => k.t)).toEqual([0, 0.5, 1, 2]);
      // oriented from its menu
      await page.mouse.click(dot.x + 400, dot.y + 300, { button: 'left' });
      await page.evaluate(() => (window as any).__tramme.select(['a']));
      const mid = await onPage(1080, 500);
      await page.mouse.click(mid.x - 2, mid.y - 2, { button: 'right' });
      await page.waitForFunction(() => [...document.querySelectorAll('.menu-item')].some((b) => b.textContent?.includes('Orient along its path')), { timeout: 10_000 });
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.includes('Orient along its path'))!).click());
      await sleep(200);
      expect(await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.transform.orient; })).toBe(true);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
