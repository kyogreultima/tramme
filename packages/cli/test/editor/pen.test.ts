// The pen (plan J7.1): Shift lays a point at 45° from the one before, Alt breaks a dragged point's handle, and the
// pen draws a mask of the chosen layer from its button. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('the pen', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('snaps, breaks handles and draws a mask', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.waitForSelector('.draw-bar [data-tool="pen"]');
      const comp = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()]; });
      const onPage = async (x: number, y: number) => page.evaluate((x, y) => { const r = document.querySelector('.stage svg.overlay')!.getBoundingClientRect(), T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return { x: r.x + (x / c.width) * r.width, y: r.y + (y / c.height) * r.height }; }, x, y);
      const press = async (x: number, y: number, to?: [number, number]) => {
        const a = await onPage(x, y); await page.mouse.move(a.x, a.y); await page.mouse.down();
        if (to) { const b = await onPage(...to); await page.mouse.move(b.x, b.y, { steps: 4 }); }
        await page.mouse.up(); await sleep(120);
      };
      const before = (await comp()).order.length;
      await page.keyboard.press('p');
      await press(200, 200);
      // Shift: a point at 45° from the first, wherever it was pressed near it
      await page.keyboard.down('Shift'); await press(400, 215); await page.keyboard.up('Shift');
      // Alt while dragging: the handle goes out alone
      await page.keyboard.down('Alt'); await press(400, 400, [460, 400]); await page.keyboard.up('Alt');
      await press(200, 400);
      await page.keyboard.press('Enter');
      await sleep(300);
      let c = await comp();
      expect(c.order.length).toBe(before + 1);
      const drawn = c.layers[c.order[c.order.length - 1]], path = drawn.props.path, pos = drawn.transform.position;
      const abs = path.v.map((v: number[]) => [Math.round(v[0] + pos[0]), Math.round(v[1] + pos[1])]);
      expect(abs[1][1]).toBe(abs[0][1]);
      expect(path.i[2]).toEqual([0, 0]);
      expect(Math.round(path.o[2][0])).toBeGreaterThan(40);
      // a mask of a rectangle, drawn with the pen from its button
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/card`, value: { type: 'shape.rect', name: 'Carte', transform: { position: [900, 400] }, props: { size: [400, 300], fill: '#ffffff' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'card' },
        ]);
        T.select(['card']);
      });
      await sleep(300);
      await page.keyboard.press('p');
      await page.waitForSelector('.draw-bar [data-pen-mask]');
      expect(await page.$eval('.draw-bar [data-pen-mask]', (b) => b.getAttribute('title'))).toBe('Dessiner un masque sur « Carte »');
      await page.click('.draw-bar [data-pen-mask]');
      await press(800, 300); await press(1000, 300); await press(900, 500);
      await press(800, 300);
      await sleep(300);
      c = await comp();
      expect(c.order.length).toBe(before + 2);
      const mask = c.layers.card.masks?.[0];
      expect(mask?.props.path.closed).toBe(true);
      expect(mask.props.path.v.map((v: number[]) => v.map(Math.round))).toEqual([[-100, -100], [100, -100], [0, 100]]);
    } finally { await p.close(); }
  }, 120_000);
});
