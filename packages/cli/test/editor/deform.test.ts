// Deforming in the picture (plan K16), with the mouse: a picture resized in proportion, a shape from its middle with
// Alt, a turn from just outside a corner, flipped from the menu, a corner pin's corner dragged, and the slant drawn.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('deforming in the picture', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('resizes, turns, flips, pins and slants', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        const src = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="#c8642d"/></svg>');
        T.commit('setup', [
          { op: 'add', path: '/assets/pic', value: { type: 'image', src } },
          { op: 'add', path: `/compositions/${c}/layers/i`, value: { type: 'image', name: 'Pic', transform: { position: [300, 300] }, props: { image: 'pic', size: [200, 100], fit: 'fill' } } },
          { op: 'add', path: `/compositions/${c}/layers/r`, value: { type: 'shape.rect', name: 'Box', transform: { position: [900, 300], anchor: [-100, -50] }, props: { size: [200, 100], fill: '#2EC4B6' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'i' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'r' }]);
      });
      await sleep(600);
      const layer = (id: string) => page.evaluate((id) => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers[id]; }, id);
      const onPage = (x: number, y: number) => page.evaluate((x, y) => { const r = document.querySelector('.stage svg.overlay')!.getBoundingClientRect(), T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return { x: r.x + (x / c.width) * r.width, y: r.y + (y / c.height) * r.height }; }, x, y);
      const drag = async (from: [number, number], to: [number, number], key?: string) => { const a = await onPage(...from), b = await onPage(...to); await page.mouse.move(a.x, a.y); if (key) await page.keyboard.down(key as never); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.up(); if (key) await page.keyboard.up(key as never); await sleep(200); };
      // the picture's corner dragged further right than down: it grows in proportion
      await page.evaluate(() => (window as any).__tramme.select(['i']));
      await sleep(200);
      await drag([400, 350], [500, 360]);
      let l = await layer('i');
      expect(l.transform.scale[0]).toBeCloseTo(l.transform.scale[1], 2);
      expect(l.transform.scale[0]).toBeGreaterThan(1.8);
      // the box from its middle with Alt (its anchor at its top left): its middle stays where it was
      await page.evaluate(() => (window as any).__tramme.select(['r']));
      await sleep(200);
      // the box covers 900..1100 × 300..400, its middle at 1000, 350
      await drag([1100, 400], [1200, 450], 'Alt');
      l = await layer('r');
      expect(l.transform.scale.map((x: number) => Math.round(x * 10) / 10)).toEqual([2, 2]);
      const mid = [l.transform.position[0] + l.transform.scale[0] * 100, l.transform.position[1] + l.transform.scale[1] * 50];
      expect(mid.map((x: number) => Math.round(x))).toEqual([1000, 350]);
      await page.evaluate(() => (window as any).__tramme.undo());
      // just outside the box's top right corner (1100, 300): a turn
      await drag([1112, 290], [1112, 420]);
      l = await layer('r');
      expect(Math.abs(l.transform.rotation ?? 0)).toBeGreaterThan(10);
      await page.evaluate(() => (window as any).__tramme.undo());
      // flipped from the menu
      const at = await onPage(1000, 350);
      await page.mouse.click(at.x, at.y, { button: 'right' });
      await page.waitForFunction(() => [...document.querySelectorAll('.menu-item')].some((b) => b.textContent?.includes('Flip horizontally')), { timeout: 5_000 });
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.includes('Flip horizontally'))!).click());
      await sleep(150);
      expect((await layer('r')).transform.scale).toEqual([-1, 1]);
      await page.evaluate(() => (window as any).__tramme.undo());
      // a corner pin's corner dragged, in the composition's pixels
      await page.evaluate(() => { const T = (window as any).__tramme, c = T.S.compId.peek(); T.commit('pin', [{ op: 'add', path: `/compositions/${c}/layers/r/effects`, value: [{ id: 'pin', type: 'fx.pin', props: { tl: [900, 300], tr: [1100, 300], br: [1100, 400], bl: [900, 400] } }] }]); T.select(['r']); });
      await page.waitForSelector('.effect-handle', { timeout: 5_000 });
      const h = await page.$$eval('.effect-handle', (els) => els.map((x) => { const r = x.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
      expect(h.length).toBe(4);
      const to = await onPage(1150, 450);
      await page.mouse.move(h[2].x, h[2].y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 5 }); await page.mouse.up();
      await sleep(150);
      const br = (await layer('r')).effects[0].props.br;
      expect(Math.abs(br[0] - 1150) + Math.abs(br[1] - 450)).toBeLessThan(4);
      // the slant: set in the inspector's terms, the outline leans
      await page.evaluate(() => { const T = (window as any).__tramme, c = T.S.compId.peek(); T.commit('slant', [{ op: 'remove', path: `/compositions/${c}/layers/r/effects` }, { op: 'add', path: `/compositions/${c}/layers/r/transform/skewX`, value: 30 }]); });
      await sleep(300);
      const pts = await page.$eval('.gizmo-box', (x) => (x as SVGPolygonElement).getAttribute('points'));
      const xs = pts!.trim().split(/\s+/).map((q) => Number(q.split(',')[0]));
      // the bottom corners further right than the top ones
      expect(xs[2] - xs[1]).toBeGreaterThan(30);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
