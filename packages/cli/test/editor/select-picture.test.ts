// Choosing layers in the picture (plan K5), with the mouse: a rectangle over the empty picture chooses what it holds
// (left to right) or touches (right to left), Shift adds; a click chooses a group, a double click enters it, Escape
// leaves it; the right click lists the layers under the pointer; similar layers chosen from the menu. Contributors
// without Chrome skip it.

import type { KeyInput } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('choosing in the picture', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('chooses by a rectangle, by group level, by the list under the pointer and by likeness', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), add = (id: string, v: unknown) => ({ op: 'add', path: `/compositions/${c}/layers/${id}`, value: v });
        const rect = (x: number, y: number, fill = '#2EC4B6') => ({ type: 'shape.rect', transform: { position: [x, y] }, props: { size: [100, 100], fill } });
        T.commit('setup', [
          add('a', { name: 'A', ...rect(200, 200) }), add('b', { name: 'B', ...rect(400, 200, '#FF4F79') }),
          add('g', { type: 'group', name: 'G', transform: { position: [0, 0] }, children: ['in1', 'in2'], props: {} }),
          add('in1', { name: 'In 1', ...rect(800, 400) }), add('in2', { name: 'In 2', ...rect(850, 450, '#FF4F79') }),
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'b' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'g' },
        ]);
        T.select([]);
      });
      await sleep(500);
      const sel = () => page.evaluate(() => (window as any).__tramme.S.selection.peek() as string[]);
      const onPage = (x: number, y: number) => page.evaluate((x, y) => { const r = document.querySelector('.stage svg.overlay')!.getBoundingClientRect(), T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return { x: r.x + (x / c.width) * r.width, y: r.y + (y / c.height) * r.height }; }, x, y);
      const drag = async (from: [number, number], to: [number, number], mods: KeyInput[] = []) => {
        const a = await onPage(...from), b = await onPage(...to);
        for (const m of mods) await page.keyboard.down(m);
        await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up();
        for (const m of mods) await page.keyboard.up(m);
        await sleep(250);
      };
      // left to right around A and halfway over B: A alone
      await drag([120, 120], [420, 280]);
      expect(await sel()).toEqual(['a']);
      // right to left over the same: A and B
      await drag([420, 280], [120, 120]);
      expect(await sel()).toEqual(['a', 'b']);
      // Shift adds the group, touched
      await drag([1000, 600], [820, 420], ['Shift']);
      expect(await sel()).toEqual(['a', 'b', 'g']);
      // a click on a layer of the group chooses the group; a double click enters it and chooses the layer
      const in1 = await onPage(790, 390);
      await page.keyboard.press('Escape'); await sleep(150);
      await page.mouse.click(in1.x, in1.y); await sleep(250);
      expect(await sel()).toEqual(['g']);
      await page.mouse.click(in1.x, in1.y, { count: 2 }); await sleep(300);
      expect(await sel()).toEqual(['in1']);
      expect(await page.evaluate(() => (window as any).__tramme.S.entered.peek())).toBe('g');
      // Escape: out of it, the group chosen
      await page.keyboard.press('Escape'); await sleep(200);
      expect(await sel()).toEqual(['g']);
      expect(await page.evaluate(() => (window as any).__tramme.S.entered.peek())).toBeNull();
      // the right click where the two layers of the group overlap: both listed, the lower one chosen from the list
      const both = await onPage(830, 430);
      await page.mouse.click(both.x, both.y, { button: 'right' });
      await page.waitForFunction(() => [...document.querySelectorAll('.menu-item')].some((b) => b.textContent?.trim() === 'In 1'), { timeout: 10_000 });
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.trim() === 'In 1')!).click());
      await sleep(200);
      expect(await sel()).toEqual(['in1']);
      // the layers of the same colour as A, from its menu
      const aAt = await onPage(220, 220);
      await page.keyboard.press('Escape');
      await page.mouse.click(aAt.x, aAt.y, { button: 'right' });
      await page.waitForFunction(() => [...document.querySelectorAll('.menu-item')].some((b) => b.textContent?.includes('same colour')), { timeout: 10_000 });
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.includes('same colour'))!).click());
      await sleep(200);
      expect((await sel()).sort()).toEqual(['a', 'in1']);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
