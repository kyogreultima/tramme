// One table of commands (plan K18.1): the layer's menu reads the same from the picture, the layer list and the
// timeline, with the table's keys, and a command run from it does what it says. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('the same commands everywhere', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('shows one menu in the picture, the list and the timeline', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [{ op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', transform: { position: [640, 360] }, props: { size: [300, 200], fill: '#2EC4B6' } } }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' }]);
      });
      await sleep(400);
      // what the open menu offers: its items with their keys
      const menu = () => page.$$eval('.menu-item', (xs) => xs.map((x) => x.textContent?.trim() ?? ''));
      const close = async () => { await page.keyboard.press('Escape'); await sleep(100); };
      const onPage = (x: number, y: number) => page.evaluate((x, y) => { const r = document.querySelector('.stage svg.overlay')!.getBoundingClientRect(), T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return { x: r.x + (x / c.width) * r.width, y: r.y + (y / c.height) * r.height }; }, x, y);
      const at = await onPage(640, 360);
      await page.mouse.click(at.x, at.y, { button: 'right' });
      await page.waitForSelector('.menu-item');
      const fromPicture = await menu();
      await close();
      const row = await page.$('[data-layer="a"]');
      const rb = (await row!.boundingBox())!;
      await page.mouse.click(rb.x + 40, rb.y + rb.height / 2, { button: 'right' });
      await page.waitForSelector('.menu-item');
      const fromList = await menu();
      await close();
      const clip = await page.$('.timeline [data-clip="a"], .timeline [data-layer="a"]');
      const cb = (await clip!.boundingBox())!;
      await page.mouse.click(cb.x + cb.width / 2, cb.y + cb.height / 2, { button: 'right' });
      await page.waitForSelector('.menu-item');
      const fromTimeline = await menu();
      await close();
      // the table's commands, with their keys, in all three
      for (const m of [fromPicture, fromList, fromTimeline]) {
        expect(m.some((x) => x.startsWith('Paste in place') && x.includes('Ctrl+Shift+V'))).toBe(true);
        expect(m.some((x) => x.startsWith('Lock') && x.includes('Ctrl+Shift+K'))).toBe(true);
        expect(m.some((x) => x.startsWith('Flip horizontally'))).toBe(true);
      }
      const common = (m: string[]) => m.filter((x) => /Ctrl\+|Shift\+/.test(x));
      expect(common(fromPicture)).toEqual(common(fromTimeline));
      // a command from the menu does what it says
      await page.mouse.click(at.x, at.y, { button: 'right' });
      await page.waitForSelector('.menu-item');
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.startsWith('Flip vertically'))!).click());
      await sleep(150);
      expect(await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.transform.scale; })).toEqual([1, -1]);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
