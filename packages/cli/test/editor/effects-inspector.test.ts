// The inspector's effects (plan H1): an effect added from its menu shows at once (a corner pin on the layer's own
// corners), one that needs a layer asks for it, an effect copied and pasted on another layer, dragged to another
// place in the stack, the picture without the effects while a button is held, and the stack turned down.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the inspector\'s effects', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('adds, asks, copies, pastes, reorders, compares and turns down', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', transform: { position: [400, 300] }, props: { size: [400, 200], fill: '#FF4F79' } } },
          { op: 'add', path: `/compositions/${c}/layers/b`, value: { type: 'shape.rect', name: 'B', transform: { position: [900, 400] }, props: { size: [200, 200], fill: '#2EC4B6' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'b' },
        ]);
        T.select(['a']);
      });
      const layer = (id: string) => page.evaluate((x) => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers[x]; }, id);
      const addEffect = async (title: string) => {
        await page.click('button[title="Add an effect"]');
        await page.waitForFunction((l) => [...document.querySelectorAll('.menu .menu-item .menu-text > span')].some((x) => x.textContent?.trim() === l), { timeout: 10_000 }, title);
        await page.evaluate((l) => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === l)!.click(), title);
      };
      // a corner pin: on the layer's own corners, tipped a little
      await addEffect('Corner pin');
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.effects?.length === 1; }, { timeout: 10_000 });
      const pin = (await layer('a')).effects[0].props;
      expect(pin.br).toEqual([600, 400]);
      expect(pin.tl[0]).toBeGreaterThan(200);
      expect(pin.tl[0]).toBeLessThan(240);
      // a track matte asks for its layer
      await addEffect('Track matte');
      await page.waitForFunction(() => [...document.querySelectorAll('.fx-needs')].some((x) => x.textContent?.includes('Matte layer')), { timeout: 10_000 });
      // the stack in another order, by dragging the matte's head onto the pin
      await page.evaluate(() => {
        const heads = [...document.querySelectorAll<HTMLElement>('.fx-head')], data = new DataTransfer();
        heads[1].dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: data }));
        const target = heads[0].closest('.fx')!;
        target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: data }));
        target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
      });
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.effects[0].type === 'fx.matte'; }, { timeout: 10_000 });
      // the pin copied, and pasted on the other layer
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.fx')].find((x) => x.textContent?.includes('Corner pin'))!.querySelector<HTMLElement>('button[title="Copy the effect"]')!.click());
      await page.evaluate(() => (window as any).__tramme.select(['b']));
      await page.waitForSelector('button[title^="Paste the effect"]', { timeout: 10_000 });
      await page.click('button[title^="Paste the effect"]');
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.b.effects?.[0]?.type === 'fx.pin'; }, { timeout: 10_000 });
      // held: the picture without its effects, a draft only
      await page.waitForSelector('.fx-compare', { timeout: 10_000 });
      const box = (await (await page.$('.fx-compare'))!.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      expect(await page.evaluate(() => (window as any).__tramme.S.draft.peek()?.compositions[(window as any).__tramme.S.compId.peek()].layers.b.effects[0].enabled)).toBe(false);
      await page.mouse.up();
      expect(await page.evaluate(() => (window as any).__tramme.S.draft.peek())).toBeNull();
      expect((await layer('b')).effects[0].enabled).toBeUndefined();
      // the stack turned down to half
      const field = await page.waitForFunction(() => [...document.querySelectorAll('.prop')].find((x) => x.querySelector('.plabel')?.textContent?.trim() === 'Effects strength')?.querySelector('input'), { timeout: 10_000 });
      await (field.asElement() as any).click({ count: 3 });
      await page.keyboard.type('50');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.b.effectsMix === 0.5; }, { timeout: 10_000 });
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 240_000);
});
