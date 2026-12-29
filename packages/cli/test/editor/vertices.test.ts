// Vertices (plan J7.2): several chosen with Shift and moved together, lined up from their menu, a corner turned
// smooth by a double-click, and the chosen vertex's coordinates set in the inspector. Contributors without Chrome
// skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('vertices', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('chooses several, moves, lines up, smooths and places them', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/sh`, value: { type: 'shape.path', name: 'Forme', transform: { position: [640, 360] }, props: { path: { v: [[-200, -100], [200, -80], [180, 120], [-200, 100]], closed: true }, fill: '#ffffff' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'sh' },
        ]);
        T.select(['sh']);
      });
      await sleep(500);
      const path = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.sh.props.path; });
      const handle = async (i: number) => { const h = await page.waitForSelector(`.path-handle[data-vertex="${i}"]`); const b = (await h!.boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
      // vertex 0, then vertex 1 with Shift: both chosen
      let h = await handle(0); await page.mouse.click(h.x, h.y);
      h = await handle(1);
      await page.keyboard.down('Shift'); await page.mouse.click(h.x, h.y); await page.keyboard.up('Shift');
      await sleep(200);
      expect(await page.$$eval('.path-handle.on', (els) => els.length)).toBe(2);
      // the second's menu: lined up at the top
      await page.mouse.click(h.x, h.y, { button: 'right' });
      await page.waitForSelector('.menu .menu-item');
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((x) => x.textContent?.includes('Aligner en haut'))!.click());
      await sleep(300);
      let pv = await path();
      expect(pv.v[0][1]).toBe(-100);
      expect(pv.v[1][1]).toBe(-100);
      // dragged together by 20 px down (in the picture's pixels: the view's scale)
      const k = await page.$eval('.viewport canvas', (cv) => cv.getBoundingClientRect().width / 1280);
      h = await handle(1);
      await page.mouse.move(h.x, h.y); await page.mouse.down(); await page.mouse.move(h.x, h.y + 20 * k, { steps: 4 }); await page.mouse.up();
      await sleep(300);
      pv = await path();
      expect(Math.round(pv.v[0][1])).toBe(-80);
      expect(Math.round(pv.v[1][1])).toBe(-80);
      // the inspector shows the last one pressed; its x set to 150
      const x = await page.waitForSelector('[data-row="vertex-x"] input');
      await x!.click({ count: 3 }); await x!.type('150'); await page.keyboard.press('Enter');
      await sleep(300);
      pv = await path();
      expect(pv.v[1][0]).toBe(150);
      // a double-click: the corner made smooth
      h = await handle(2);
      await page.mouse.click(h.x, h.y, { count: 2 });
      await sleep(300);
      pv = await path();
      expect(pv.o?.[2]?.some((q: number) => q !== 0)).toBe(true);
      // Alt from a corner: its tangents pulled out, mirrored
      h = await handle(3);
      await page.keyboard.down('Alt'); await page.mouse.move(h.x, h.y); await page.mouse.down(); await page.mouse.move(h.x + 40 * k, h.y, { steps: 4 }); await page.mouse.up(); await page.keyboard.up('Alt');
      await sleep(300);
      pv = await path();
      expect(Math.round(pv.o[3][0])).toBe(40);
      expect(Math.round(pv.i[3][0])).toBe(-40);
    } finally { await p.close(); }
  }, 120_000);
});
