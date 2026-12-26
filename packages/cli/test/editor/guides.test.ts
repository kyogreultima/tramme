// Rulers, guides and the layout grid in the editor (plan K3), played with the mouse: a guide pulled from a ruler, moved,
// placed exactly, locked, taken off by dragging it away; a layer snaps to it; the layout grid set in the composition's
// settings and drawn. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('rulers, guides and the layout grid', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('pulls, moves, places, locks and removes a guide; a layer snaps to it; the grid is drawn', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      const guides = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].guides ?? null; });
      const onPage = (x: number, y: number) => page.evaluate((x, y) => { const r = document.querySelector('.stage svg.overlay')!.getBoundingClientRect(), T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return { x: r.x + (x / c.width) * r.width, y: r.y + (y / c.height) * r.height }; }, x, y);
      await page.click('.toolbar .rulers');
      await page.waitForSelector('.ruler-x', { timeout: 10_000 });
      // pulled from the top ruler onto the picture at y = 300
      const ruler = await page.evaluate(() => { const r = document.querySelector('.ruler-x')!.getBoundingClientRect(); return { y: r.y + r.height / 2 }; });
      const at300 = await onPage(640, 300);
      await page.mouse.move(at300.x, ruler.y); await page.mouse.down();
      await page.mouse.move(at300.x, at300.y, { steps: 8 }); await page.mouse.up();
      await sleep(300);
      const g1 = await guides();
      expect(g1.y).toHaveLength(1);
      expect(Math.abs(g1.y[0] - 300)).toBeLessThan(2);
      // moved to 400
      const from = await onPage(200, g1.y[0]), to = await onPage(200, 400);
      await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 6 }); await page.mouse.up();
      await sleep(300);
      expect(Math.abs((await guides()).y[0] - 400)).toBeLessThan(2);
      // placed exactly with a double click
      const now = await onPage(200, (await guides()).y[0]);
      await page.mouse.click(now.x, now.y);
      await page.mouse.click(now.x, now.y, { count: 2 });
      await page.waitForSelector('.guide-place input', { timeout: 10_000 });
      await page.evaluate(() => { const i = document.querySelector('.guide-place input') as HTMLInputElement; i.focus(); i.select(); });
      await page.keyboard.type('250'); await page.keyboard.press('Enter');
      await sleep(300);
      expect((await guides()).y).toEqual([250]);
      // a layer dragged near it lands on it
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [{ op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', transform: { position: [900, 500] }, props: { size: [100, 100], fill: '#2EC4B6' } } }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' }]);
        T.select(['a']);
      });
      await sleep(400);
      const a0 = await onPage(920, 520), a1 = await onPage(920, 520 - 246); // its top edge from 450 to 204: 4 px under the guide's... its middle at 254
      await page.mouse.move(a0.x, a0.y); await page.mouse.down(); await page.mouse.move(a1.x, a1.y, { steps: 8 }); await page.mouse.up();
      await sleep(300);
      const pos = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.transform.position; });
      expect(pos[1]).toBe(250);
      // locked from the rulers' menu: it no longer moves
      await page.evaluate(() => (window as any).__tramme.select([]));
      const rx = await page.evaluate(() => { const r = document.querySelector('.ruler-x')!.getBoundingClientRect(); return { x: r.x + 300, y: r.y + r.height / 2 }; });
      await page.mouse.click(rx.x, rx.y, { button: 'right' });
      await page.waitForFunction(() => [...document.querySelectorAll('.menu-item')].some((b) => b.textContent?.includes('Lock the guides')), { timeout: 10_000 });
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.includes('Lock the guides'))!).click());
      await sleep(300);
      expect((await guides()).locked).toBe(true);
      const g = await onPage(100, 250), off = await onPage(100, 600);
      await page.mouse.move(g.x, g.y); await page.mouse.down(); await page.mouse.move(off.x, off.y, { steps: 4 }); await page.mouse.up();
      await sleep(300);
      expect((await guides()).y).toEqual([250]);
      // unlocked, dragged off the picture: gone
      await page.evaluate(() => { const T = (window as any).__tramme, c = T.S.compId.peek(); T.commit('unlock', [{ op: 'remove', path: `/compositions/${c}/guides/locked` }]); });
      await sleep(300);
      const top = await page.evaluate(() => document.querySelector('.stage svg.overlay')!.getBoundingClientRect().y);
      await page.mouse.move(g.x, g.y); await page.mouse.down(); await page.mouse.move(g.x, top - 40, { steps: 6 }); await page.mouse.up();
      await sleep(300);
      expect(await guides()).toBeNull();
      // the layout grid from the composition's settings, drawn with the grid button
      await page.waitForSelector('[data-grid="columns"] input', { timeout: 10_000 });
      await page.evaluate(() => { const i = document.querySelector('[data-grid="columns"] input') as HTMLInputElement; i.focus(); i.select(); });
      await page.keyboard.type('6'); await page.keyboard.press('Enter');
      await sleep(300);
      expect(await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layoutGrid; })).toEqual({ columns: 6 });
      await page.evaluate(() => { (window as any).__tramme.S.grid.value = true; });
      await page.waitForFunction(() => document.querySelectorAll('.grid-column').length === 6, { timeout: 10_000 });
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
