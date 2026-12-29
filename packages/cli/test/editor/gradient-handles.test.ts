// A gradient edited in the picture (plan J9.4): its points shown from the inspector, its end and a stop dragged, and
// one of the ready gradients laid over the layer, in French. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('a gradient in the picture', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('drags its points and lays a ready one', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/sq`, value: { type: 'shape.rect', name: 'Carré', transform: { position: [640, 360] }, props: { size: [400, 200], fill: { type: 'linear', from: [-200, 0], to: [200, 0], stops: [[0, '#000000'], [0.25, '#ff0000'], [1, '#ffffff']] } } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'sq' },
        ]);
        T.select(['sq']);
      });
      await sleep(500);
      const fill = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.sq.props.fill; });
      const row = await page.waitForSelector('[data-link-address="sq.fill"]');
      await row!.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await (await row!.$('[data-paint-edit]'))!.click();
      await page.waitForSelector('.paint-handle[data-paint-handle="to"]');
      expect(await page.$$eval('.paint-handle', (els) => els.length)).toBe(3);
      const k = await page.$eval('.viewport canvas', (cv) => cv.getBoundingClientRect().width / 1280);
      const drag = async (key: string, dx: number, dy: number) => {
        const b = (await (await page.$(`.paint-handle[data-paint-handle="${key}"]`))!.boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height / 2;
        await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx * k, y + dy * k, { steps: 5 }); await page.mouse.up(); await sleep(300);
      };
      // the end moved down 100 px
      await drag('to', 0, 100);
      let f = await fill();
      expect(f.to.map(Math.round)).toEqual([200, 100]);
      // the red stop slid along the line, to half way (from a quarter: 100 px along, 25 down)
      await drag('stop:1', 100, 25);
      f = await fill();
      expect(f.stops[1][0]).toBeGreaterThan(0.4);
      expect(f.stops[1][0]).toBeLessThan(0.6);
      // a ready one: the ocean, across the layer's box
      await (await row!.$('button[title="Type de remplissage"]'))!.click();
      await page.waitForSelector('.menu .menu-item');
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((x) => x.textContent?.trim() === 'Dégradés prêts…')!.click());
      await sleep(200);
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((x) => x.textContent?.trim() === 'Océan')!.click());
      await sleep(300);
      f = await fill();
      expect(f).toMatchObject({ type: 'linear', stops: [[0, '#2E3192'], [1, '#1BFFFF']], space: 'oklab' });
    } finally { await p.close(); }
  }, 120_000);
});
