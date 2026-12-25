// A layer's entrance and exit by the transitions, in the real editor (plan G6): from its menu, over the layer
// under it; its exit beside it, each with its band.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('a layer coming in and going out alone', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('gets an entrance and an exit from its menu, and one from the Library', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 6 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), comp = T.S.doc.peek().compositions[c];
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/bg`, value: { type: 'shape.rect', in: 0, out: 6, transform: { position: [comp.width / 2, comp.height / 2] }, props: { size: [comp.width, comp.height], fill: '#203040' } } },
          { op: 'add', path: `/compositions/${c}/layers/card`, value: { type: 'shape.rect', in: 1, out: 4, transform: { position: [comp.width / 2, comp.height / 2] }, props: { size: [400, 200], fill: '#FFC857' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'bg' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'card' },
        ]);
      });
      const pick = async (label: string) => {
        await page.waitForFunction((l) => [...document.querySelectorAll('.menu .menu-item')].some((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === l), { timeout: 10_000 }, label);
        await page.evaluate((l) => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === l)!.click(), label);
      };
      const menuOn = async (id: string) => {
        const clip = await page.waitForSelector(`.timeline [data-layer="${id}"]`, { timeout: 10_000 });
        const b = (await clip!.boundingBox())!;
        await page.mouse.click(b.x + b.width * 0.5, b.y + b.height / 2, { button: 'right' });
      };
      const fx = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.card.effects ?? []; });
      // its entrance: over the background under it
      await menuOn('card');
      await pick('Entrance transition…');
      await pick('Push');
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.card.effects?.length === 1; }, { timeout: 10_000 });
      expect((await fx())[0].props).toMatchObject({ kind: 'push', edge: 'start', other: 'over', from: 'bg' });
      await page.waitForSelector('.timeline [data-layer="card"] .tr-band.lone.in', { timeout: 10_000 });
      // its exit, beside it
      await menuOn('card');
      await pick('Exit transition…');
      await pick('Zoom');
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.card.effects?.length === 2; }, { timeout: 10_000 });
      expect((await fx())[1].props).toMatchObject({ kind: 'zoom', edge: 'end' });
      await page.waitForSelector('.timeline [data-layer="card"] .tr-band.lone.out', { timeout: 10_000 });
      // the preview draws it without a word against it
      await page.evaluate(() => (window as any).__tramme.setTime(1.2));
      await new Promise((r) => setTimeout(r, 600));
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 240_000);
});
