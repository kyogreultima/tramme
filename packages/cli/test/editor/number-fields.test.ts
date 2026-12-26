// Number fields (plan K15), in the inspector: a sum and a share typed, a unit written, the wheel over the field being
// typed in, the setting's name dragged, a double click on it putting its default back. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('number fields', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('types sums and units, steps with the wheel, drags the name, resets it', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', transform: { position: [100, 100], rotation: 10 }, props: { size: [300, 100], fill: '#2EC4B6' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' }]);
        T.select(['a']);
      });
      await page.waitForSelector('.inspector .prop');
      const layer = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a; });
      // the row of a setting by its label
      const row = (label: string) => page.evaluateHandle((label) => [...document.querySelectorAll('.inspector .prop')].find((r) => r.querySelector('.plabel')?.textContent === label)!, label);
      const typeIn = async (label: string, text: string, k = 0) => {
        const input = await (await row(label)).asElement()!.$$('input').then((x) => x[k]);
        await input.evaluate((x) => x.scrollIntoView({ block: 'center' }));
        const box = await input.boundingBox();
        await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
        await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
        await page.keyboard.type(text);
        await page.keyboard.press('Enter'); await sleep(150);
      };
      // a sum, and a share of the value held
      await typeIn('Rotation', '90/2+5');
      expect((await layer()).transform.rotation).toBe(50);
      await typeIn('Size', '50%', 0);
      expect((await layer()).props.size).toEqual([150, 100]);
      // the unit written after it
      await typeIn('Rotation', '30°');
      expect((await layer()).transform.rotation).toBe(30);
      // the wheel over the field being typed in
      const rot = await (await row('Rotation')).asElement()!.$('input');
      const rb = await rot!.boundingBox();
      await page.mouse.click(rb!.x + rb!.width / 2, rb!.y + rb!.height / 2);
      await page.mouse.wheel({ deltaY: -100 });
      await sleep(150);
      expect((await layer()).transform.rotation).toBe(31);
      await page.keyboard.press('Escape');
      // the name dragged: 20 px right, one step a pixel
      const lb = await (await row('Rotation')).asElement()!.$('.plabel').then((x) => x!.boundingBox());
      await page.mouse.move(lb!.x + 10, lb!.y + lb!.height / 2); await page.mouse.down(); await page.mouse.move(lb!.x + 30, lb!.y + lb!.height / 2, { steps: 5 }); await page.mouse.up();
      await sleep(150);
      expect((await layer()).transform.rotation).toBe(51);
      // a double click on the name: its default
      await page.mouse.click(lb!.x + 10, lb!.y + lb!.height / 2); await page.mouse.click(lb!.x + 10, lb!.y + lb!.height / 2, { count: 2 });
      await sleep(150);
      expect((await layer()).transform.rotation).toBe(0);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
