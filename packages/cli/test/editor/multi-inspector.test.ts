// Setting several layers at once (plan K14), in the inspector: their shared settings shown, one value or « Mixed »,
// a value typed for all, +10 and *2 changing each layer's own, a colour for all, each one change. Contributors without
// Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('several layers in the inspector', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('shows what they share and writes all of them', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', transform: { position: [100, 100], rotation: 10 }, props: { size: [100, 100], fill: '#2EC4B6' } } },
          { op: 'add', path: `/compositions/${c}/layers/b`, value: { type: 'shape.ellipse', name: 'B', transform: { position: [300, 100], rotation: 10 }, props: { size: [50, 80], fill: '#FF4F79' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'b' }]);
        T.select(['a', 'b']);
      });
      await page.waitForSelector('.inspector .multi-head');
      const layers = () => page.evaluate(() => { const T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return [c.layers.a, c.layers.b]; });
      const inputOf = (name: string) => page.$(`.inspector [data-multi="${name}"] input`);
      const typeIn = async (name: string, text: string) => {
        // brought into view first: the transform's rows (skew since plan K16) push the later ones down
        await (await inputOf(name))?.evaluate((el) => el.scrollIntoView({ block: 'center' }));
        const box = await (await inputOf(name))?.boundingBox();
        if (!box) throw new Error(`no field ${name}`);
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
        await page.keyboard.type(text);
        await page.keyboard.press('Enter');
        await sleep(150);
      };
      // one value shown, mixed ones said so
      expect(await page.$eval('.inspector [data-multi="transform.rotation"] input', (x) => (x as HTMLInputElement).value)).toBe('10');
      expect(await page.$eval('.inspector [data-multi="transform.position"] input', (x) => (x as HTMLInputElement).placeholder)).toBe('Mixed');
      // the settings both kinds have: their size, their fill
      expect(await page.$('.inspector [data-multi="size"]')).not.toBeNull();
      // a value for all
      await typeIn('transform.rotation', '45');
      let [a, b] = await layers();
      expect([a.transform.rotation, b.transform.rotation]).toEqual([45, 45]);
      // +10 to each one's own x
      await typeIn('transform.position', '+10');
      [a, b] = await layers();
      expect([a.transform.position, b.transform.position]).toEqual([[110, 100], [310, 100]]);
      // each one's own width doubled, in one change
      await typeIn('size', '*2');
      [a, b] = await layers();
      expect([a.props.size, b.props.size]).toEqual([[200, 100], [100, 80]]);
      await page.evaluate(() => (window as any).__tramme.undo());
      [a, b] = await layers();
      expect([a.props.size, b.props.size]).toEqual([[100, 100], [50, 80]]);
      // a fill for both from the mixed button
      await page.evaluate(() => document.querySelector<HTMLElement>('.inspector [data-multi="fill"] .mixed-colour')?.click());
      await sleep(150);
      [a, b] = await layers();
      expect(a.props.fill).toBe(b.props.fill);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
