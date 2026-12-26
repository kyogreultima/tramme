// « Décaler en cascade… » in the editor (plan L3): from the layer menu, seen while it is set, written as times left to
// right, or laid live; cancelling leaves nothing. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('the cascade', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('cascades layers left to right, previewed, then live', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), fade = () => ({ $k: [{ t: 0, v: 0 }, { t: 0.5, v: 1 }] });
        const ops: unknown[] = [];
        for (const [id, x] of [['a', 900], ['b', 200], ['c', 550]] as const) ops.push({ op: 'add', path: `/compositions/${c}/layers/${id}`, value: { type: 'shape.rect', name: id.toUpperCase(), transform: { position: [x, 360], opacity: fade() }, props: { size: [100, 100], fill: '#2EC4B6' } } }, { op: 'add', path: `/compositions/${c}/order/-`, value: id });
        T.commit('setup', ops);
        T.select(['a', 'b', 'c']);
      });
      await sleep(400);
      const layers = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers; });
      const firstKey = async (id: string) => (await layers())[id].transform.opacity.$k?.[0]?.t;
      // from the layer menu in the list
      const row = await page.$('[data-layer="a"]');
      const rb = (await row!.boundingBox())!;
      await page.mouse.click(rb.x + 40, rb.y + rb.height / 2, { button: 'right' });
      await page.waitForSelector('.menu-item');
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.startsWith('Cascade'))!).click());
      await page.waitForSelector('.cascade-form');
      // left to right, 6 frames: seen at once (drafted), B first, then C, then A
      await page.select('.cascade-form [data-field="order"]', 'leftToRight');
      const gap = await page.$('.cascade-form .field-row input');
      await gap!.click({ count: 3 }); await page.keyboard.type('6'); await page.keyboard.press('Enter');
      await sleep(250);
      // seen while it is set: the cascade is drafted over the document
      expect(await page.evaluate(() => !!(window as any).__tramme.S.draft.peek())).toBe(true);
      // cancel: nothing moved
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.cascade-form .btn')].find((b) => b.textContent === 'Cancel')!).click());
      await sleep(200);
      expect([await firstKey('a'), await firstKey('b'), await firstKey('c')]).toEqual([0, 0, 0]);
      // again, applied
      await page.mouse.click(rb.x + 40, rb.y + rb.height / 2, { button: 'right' });
      await page.waitForSelector('.menu-item');
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.startsWith('Cascade'))!).click());
      await page.waitForSelector('.cascade-form');
      await page.select('.cascade-form [data-field="order"]', 'leftToRight');
      const gap2 = await page.$('.cascade-form .field-row input');
      await gap2!.click({ count: 3 }); await page.keyboard.type('6'); await page.keyboard.press('Enter');
      await sleep(200);
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.cascade-form .btn')].find((b) => b.textContent === 'Cascade')!).click());
      await sleep(250);
      expect([await firstKey('b'), await firstKey('c'), await firstKey('a')]).toEqual([0, 0.2, 0.4]);
      expect((await layers()).a.in).toBe(0.4);

      // live: the times stay, a time field on each layer's fade
      await page.evaluate(() => { (window as any).__tramme.undo(); });
      await sleep(150);
      await page.mouse.click(rb.x + 40, rb.y + rb.height / 2, { button: 'right' });
      await page.waitForSelector('.menu-item');
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.startsWith('Cascade'))!).click());
      await page.waitForSelector('.cascade-form');
      await page.click('.cascade-form [data-field="live"]');
      await sleep(150);
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.cascade-form .btn')].find((b) => b.textContent === 'Cascade')!).click());
      await sleep(250);
      const a = (await layers()).a.transform.opacity;
      expect(a.$mod?.[0]).toMatchObject({ type: 'timeField', mode: 'rank' });
      expect(a.$k[0].t).toBe(0);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
