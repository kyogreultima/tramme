// Drawing tools (plan K12), with the keys and the mouse: a rectangle dragged, an ellipse clicked, a line and an arrow,
// a stroke by the pencil, a shape by the pen, a text clicked and written in, the hand moving the view; each drawing one
// change, the selection back after it. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('drawing tools', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('draws each kind of layer', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.waitForSelector('.draw-bar [data-tool="rect"]');
      const layers = () => page.evaluate(() => { const T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return c.order.map((id: string) => ({ id, ...c.layers[id] })); });
      const tool = () => page.evaluate(() => (window as any).__tramme.S.tool.peek());
      const onPage = async (x: number, y: number) => page.evaluate((x, y) => { const r = document.querySelector('.stage svg.overlay')!.getBoundingClientRect(), T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return { x: r.x + (x / c.width) * r.width, y: r.y + (y / c.height) * r.height }; }, x, y);
      const dragIn = async (pts: [number, number][]) => { const a = await onPage(...pts[0]); await page.mouse.move(a.x, a.y); await page.mouse.down(); for (const q of pts.slice(1)) { const b = await onPage(...q); await page.mouse.move(b.x, b.y, { steps: 3 }); } await page.mouse.up(); await sleep(150); };
      const n0 = (await layers()).length;
      // R and a drag: a rectangle at the size dragged, the selection back
      await page.keyboard.press('r');
      expect(await tool()).toBe('rect');
      await dragIn([[200, 200], [400, 300]]);
      let all = await layers(), last = all[all.length - 1];
      expect(all.length).toBe(n0 + 1);
      expect(last.type).toBe('shape.rect');
      expect(last.props.size.map((x: number) => Math.round(x / 2) * 2)).toEqual([200, 100]);
      expect(last.transform.position.map((x: number) => Math.round(x / 2) * 2)).toEqual([300, 250]);
      expect(await tool()).toBe('select');
      expect(await page.evaluate(() => (window as any).__tramme.S.selection.peek())).toEqual([last.id]);
      // one change: undone, it is gone
      await page.evaluate(() => (window as any).__tramme.undo());
      expect((await layers()).length).toBe(n0);
      // E and a click: an ellipse at its own size there
      await page.keyboard.press('e');
      const c1 = await onPage(640, 360); await page.mouse.click(c1.x, c1.y); await sleep(150);
      all = await layers(); last = all[all.length - 1];
      expect(last.type).toBe('shape.ellipse');
      expect(last.props.size[0]).toBeGreaterThan(50);
      // Shift+L: a line; again: the arrow
      await page.keyboard.down('Shift'); await page.keyboard.press('KeyL'); await page.keyboard.up('Shift');
      expect(await tool()).toBe('line');
      await dragIn([[100, 500], [300, 500]]);
      all = await layers(); last = all[all.length - 1];
      expect(last.type).toBe('shape.path');
      expect(last.props.path.v.length).toBe(2);
      expect(last.props.fill).toBeNull();
      await page.keyboard.down('Shift'); await page.keyboard.press('KeyL'); await page.keyboard.press('KeyL'); await page.keyboard.up('Shift');
      expect(await tool()).toBe('arrow');
      await dragIn([[100, 600], [300, 600]]);
      all = await layers(); last = all[all.length - 1];
      expect(last.props.path.v.length).toBe(5);
      // N: a loop drawn by hand, closed and filled
      await page.keyboard.press('n');
      const loop: [number, number][] = Array.from({ length: 24 }, (_, i) => [900 + 80 * Math.cos((i / 23) * Math.PI * 2), 300 + 80 * Math.sin((i / 23) * Math.PI * 2)]);
      await dragIn(loop);
      all = await layers(); last = all[all.length - 1];
      expect(last.type).toBe('shape.path');
      expect(last.props.path.closed).toBe(true);
      // P: three points, then the first again: a closed shape
      await page.keyboard.press('p');
      for (const q of [[1000, 500], [1150, 500], [1100, 650], [1000, 500]] as [number, number][]) { const at = await onPage(...q); await page.mouse.click(at.x, at.y); await sleep(80); }
      await sleep(150);
      all = await layers(); last = all[all.length - 1];
      expect(last.props.path.v.length).toBe(3);
      expect(last.props.path.closed).toBe(true);
      expect(await tool()).toBe('select');
      // T and a click: a text there, written in at once
      await page.keyboard.press('t');
      const c2 = await onPage(640, 120); await page.mouse.click(c2.x, c2.y);
      await page.waitForSelector('.text-in-picture', { timeout: 5_000 });
      await page.keyboard.type('Hello');
      await page.keyboard.press('Escape');
      await sleep(200);
      all = await layers(); last = all[all.length - 1];
      expect(last.type).toBe('text');
      expect(last.props.text).toBe('Hello');
      // H: the view moves, nothing is drawn
      const n1 = (await layers()).length, r0 = await page.$eval('.stage svg.overlay', (x) => x.getBoundingClientRect().x);
      await page.keyboard.press('h');
      await dragIn([[640, 360], [740, 360]]);
      expect((await layers()).length).toBe(n1);
      expect(await page.$eval('.stage svg.overlay', (x) => x.getBoundingClientRect().x)).toBeGreaterThan(r0 + 20);
      // Escape: back to the selection
      await page.keyboard.press('Escape');
      expect(await tool()).toBe('select');
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
