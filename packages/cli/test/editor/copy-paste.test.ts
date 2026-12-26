// Copying, cutting and grouping layers (plan K13.1), with the keys and the mouse: a group copied with what it holds
// and pasted, Paste in place, Paste here from the picture's menu, Ctrl+X, Ctrl+G and Ctrl+Shift+G. Contributors without
// Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('copy, cut and group', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('copies a group, pastes it in place and here, cuts and groups', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/g`, value: { type: 'group', name: 'Pair', children: ['a', 'b'] } },
          { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', transform: { position: [300, 300] }, props: { size: [100, 100], fill: '#2EC4B6' } } },
          { op: 'add', path: `/compositions/${c}/layers/b`, value: { type: 'shape.rect', name: 'B', transform: { position: [500, 300] }, props: { size: [100, 100], fill: '#FF4F79' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'g' }]);
        T.select(['g']);
      });
      await sleep(300);
      const comp = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()]; });
      const keys = async (...k: string[]) => { for (const x of k.slice(0, -1)) await page.keyboard.down(x as never); await page.keyboard.press(k[k.length - 1] as never); for (const x of k.slice(0, -1).reverse()) await page.keyboard.up(x as never); await sleep(150); };
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      // Ctrl+C then Ctrl+Shift+V: the group again, with its two children, at the same place
      await keys('Control', 'KeyC');
      await keys('Control', 'Shift', 'KeyV');
      let c = await comp();
      const copy = c.order[c.order.length - 1];
      expect(copy).not.toBe('g');
      expect(c.layers[copy].type).toBe('group');
      expect(c.layers[copy].children.length).toBe(2);
      expect(c.layers[c.layers[copy].children[0]].transform.position).toEqual([300, 300]);
      expect(await page.evaluate(() => (window as any).__tramme.S.selection.peek())).toEqual([copy]);
      // Paste here, from the picture's menu on its background: the group's middle at the pointer
      const at = await page.evaluate(() => { const r = document.querySelector('.stage svg.overlay')!.getBoundingClientRect(), T = (window as any).__tramme, cc = T.S.doc.peek().compositions[T.S.compId.peek()]; return { x: r.x + (1000 / cc.width) * r.width, y: r.y + (600 / cc.height) * r.height }; });
      await page.mouse.click(at.x, at.y, { button: 'right' });
      await page.waitForFunction(() => [...document.querySelectorAll('.menu-item')].some((b) => b.textContent?.includes('Paste here')), { timeout: 5_000 });
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.includes('Paste here'))!).click());
      await sleep(200);
      c = await comp();
      const here = c.order[c.order.length - 1];
      expect(c.layers[here].children.length).toBe(2);
      // a group with no transform: the children keep their places in it, so the group itself moved its middle (400, 300) there
      const pos = c.layers[here].transform?.position ?? [0, 0];
      // the pointer lands on a screen pixel: within a few picture pixels
      expect(Math.abs(pos[0] - 600) + Math.abs(pos[1] - 300)).toBeLessThan(4);
      // Ctrl+X: copied and gone; Ctrl+V: back
      await page.evaluate((id) => (window as any).__tramme.select([id]), here);
      await keys('Control', 'KeyX');
      c = await comp();
      expect(c.layers[here]).toBeUndefined();
      await keys('Control', 'KeyV');
      c = await comp();
      expect(c.layers[c.order[c.order.length - 1]].children.length).toBe(2);
      // Ctrl+G on two layers, Ctrl+Shift+G takes the group apart
      await page.evaluate(() => { const T = (window as any).__tramme; T.select(['a', 'b']); });
      await page.evaluate(() => (window as any).__tramme.select(['g']));
      await keys('Control', 'Shift', 'KeyG');
      c = await comp();
      expect(c.layers.g).toBeUndefined();
      expect(c.order).toContain('a');
      await page.evaluate(() => (window as any).__tramme.select(['a', 'b']));
      await keys('Control', 'KeyG');
      c = await comp();
      const g2 = c.order.find((id: string) => c.layers[id].type === 'group' && c.layers[id].children?.includes('a'));
      expect(c.layers[g2].children.sort()).toEqual(['a', 'b']);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
