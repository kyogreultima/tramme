// Operations on keys in the timeline (plan L4): J and K move between keys, Alt stretches the chosen keys, the key menu
// reverses them, and a layer's animation is copied onto another. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('operations on keys', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('moves between keys, stretches, reverses and copies an animation', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 6 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', transform: { position: [400, 360], opacity: { $k: [{ t: 1, v: 0 }, { t: 2, v: 0.5 }, { t: 3, v: 1 }] } }, props: { size: [100, 100], fill: '#2EC4B6' } } },
          { op: 'add', path: `/compositions/${c}/layers/b`, value: { type: 'shape.rect', name: 'B', transform: { position: [800, 360] }, props: { size: [100, 100], fill: '#FF0000' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'b' },
        ]);
        T.select(['a']); T.setTime(0);
      });
      await sleep(300);
      const time = () => page.evaluate(() => (window as any).__tramme.S.time.peek());
      const keys = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.transform.opacity.$k; });
      // J and K: next and previous key
      await page.keyboard.press('k'); await sleep(80);
      expect(await time()).toBe(1);
      await page.keyboard.press('k'); await page.keyboard.press('k'); await sleep(80);
      expect(await time()).toBe(3);
      await page.keyboard.press('j'); await sleep(80);
      expect(await time()).toBe(2);

      // the keys shown in the timeline
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.twist')].find((b) => b.title === 'Animated properties')!).click());
      await page.waitForSelector('.kf[data-key="a|transform.opacity|2"]');
      const kb = async (i: number) => (await (await page.$(`.kf[data-key="a|transform.opacity|${i}"]`))!.boundingBox())!;
      const k0 = await kb(0), k2 = await kb(2), pxPerSecond = (k2.x - k0.x) / 2;
      // all three chosen, the last dragged with Alt one second later: stretched from the first
      await page.evaluate(() => { (window as any).__tramme.S.keys.value = ['a|transform.opacity|0', 'a|transform.opacity|1', 'a|transform.opacity|2']; });
      await sleep(100);
      await page.keyboard.down('Alt');
      await page.mouse.move(k2.x + k2.width / 2, k2.y + k2.height / 2); await page.mouse.down();
      await page.mouse.move(k2.x + k2.width / 2 + pxPerSecond, k2.y + k2.height / 2, { steps: 6 }); await page.mouse.up();
      await page.keyboard.up('Alt');
      await sleep(200);
      expect((await keys()).map((k: { t: number }) => k.t)).toEqual([1, 2.5, 4]);

      // reversed from the key menu
      await page.evaluate(() => { (window as any).__tramme.S.keys.value = ['a|transform.opacity|0', 'a|transform.opacity|1', 'a|transform.opacity|2']; });
      await sleep(100);
      const first = await kb(0);
      await page.mouse.click(first.x + first.width / 2, first.y + first.height / 2, { button: 'right' });
      await page.waitForSelector('.menu-item');
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.startsWith('Reverse in time'))!).click());
      await sleep(200);
      expect((await keys()).map((k: { t: number; v: number }) => [k.t, k.v])).toEqual([[1, 1], [2.5, 0.5], [4, 0]]);

      // the animation of A copied onto B, from the playhead
      const menuOf = async (id: string) => { const row = await page.$(`[data-layer="${id}"]`); const b = (await row!.boundingBox())!; await page.mouse.click(b.x + 40, b.y + b.height / 2, { button: 'right' }); await page.waitForSelector('.menu-item'); };
      await menuOf('a');
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.startsWith('Copy the animation'))!).click());
      await page.evaluate(() => { const T = (window as any).__tramme; T.select(['b']); T.setTime(2); });
      await sleep(150);
      await menuOf('b');
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.startsWith('Paste the animation'))!).click());
      await sleep(200);
      const b = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.b.transform.opacity.$k; });
      expect(b.map((k: { t: number }) => k.t)).toEqual([2, 3.5, 5]);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
