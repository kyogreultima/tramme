// Aligning and spacing in the editor (plan K4): the bar above several chosen layers aligns them, spaces them evenly
// and gives them the same width; Alt with a letter aligns; one layer aligns on the frame. Contributors without Chrome
// skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('aligning and spacing', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('aligns, spaces and sizes from the bar and the keyboard, each one undo', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), L = (id: string, x: number, y: number, w: number) => [
          { op: 'add', path: `/compositions/${c}/layers/${id}`, value: { type: 'shape.rect', name: id, transform: { position: [x, y] }, props: { size: [w, 60], fill: '#2EC4B6' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: id }];
        T.commit('setup', [...L('a', 200, 200, 100), ...L('b', 520, 300, 60), ...L('c', 700, 450, 200)]);
        T.select(['a', 'b', 'c']);
      });
      await page.waitForSelector('.align-bar', { timeout: 15_000 });
      const pos = () => page.evaluate(() => { const T = (window as any).__tramme, l = T.S.doc.peek().compositions[T.S.compId.peek()].layers; return ['a', 'b', 'c'].map((id) => l[id].transform.position); });
      const bar = (label: string) => page.evaluate((l) => ([...document.querySelectorAll<HTMLElement>('.align-bar button')].find((b) => b.getAttribute('aria-label') === l)!).click(), label);
      // their left edges on the leftmost (150)
      await bar('Left edges');
      await sleep(300);
      expect((await pos()).map((q) => q[0])).toEqual([200, 180, 250]);
      await page.evaluate(() => (window as any).__tramme.undo());
      // spaced evenly across: 100 + 60 + 200 between 150 and 800, two gaps of 145
      await bar('Space evenly across');
      await sleep(300);
      expect((await pos()).map((q) => q[0])).toEqual([200, 425, 700]);
      await page.evaluate(() => (window as any).__tramme.undo());
      // the same width as the first chosen (100)
      await bar('Same width');
      await sleep(300);
      const scales = await page.evaluate(() => { const T = (window as any).__tramme, l = T.S.doc.peek().compositions[T.S.compId.peek()].layers; return ['a', 'b', 'c'].map((id) => l[id].transform.scale ?? [1, 1]); });
      expect(scales.map((s: number[]) => s[0])).toEqual([1, 1.667, 0.5]);
      await page.evaluate(() => (window as any).__tramme.undo());
      // on the frame, chosen in the bar's menu: the middles on the frame's (360)
      await page.click('.align-bar .align-to');
      await page.waitForFunction(() => [...document.querySelectorAll('.menu-item')].some((b) => b.textContent?.trim() === 'the frame'), { timeout: 10_000 });
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.trim() === 'the frame')!).click());
      await bar('Centres, up and down');
      await sleep(300);
      expect((await pos()).map((q) => q[1])).toEqual([360, 360, 360]);
      // one layer, Alt+H: centred on the frame across
      await page.evaluate(() => { const T = (window as any).__tramme; T.S.alignTo.value = 'selection'; T.select(['a']); });
      await sleep(200);
      await page.keyboard.down('Alt'); await page.keyboard.press('KeyH'); await page.keyboard.up('Alt');
      await sleep(300);
      expect((await pos())[0][0]).toBe(640);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
