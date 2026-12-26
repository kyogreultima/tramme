// Snapping in the picture (plan K2), played with the mouse: a layer dragged near the frame's middle lands on it and a
// line shows; with Ctrl held, or the magnet off, it stays where it is let go. Contributors without Chrome skip it.

import type { KeyInput } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('snapping in the picture', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('lands a dragged layer on the frame\'s middle, unless Ctrl is held or the magnet is off', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      const setup = () => page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), l = T.S.doc.peek().compositions[c].layers;
        T.commit('setup', l.a ? [{ op: 'replace', path: `/compositions/${c}/layers/a/transform/position`, value: [300, 200] }] : [
          { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', transform: { position: [300, 200] }, props: { size: [120, 80], fill: '#2EC4B6' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' }]);
        T.select(['a']);
      });
      await setup();
      await sleep(500);
      const pos = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.transform.position; });
      // where a point of the composition is on the page
      const onPage = (x: number, y: number) => page.evaluate((x, y) => { const r = document.querySelector('.stage svg.overlay')!.getBoundingClientRect(), T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return { x: r.x + (x / c.width) * r.width, y: r.y + (y / c.height) * r.height }; }, x, y);
      const drag = async (mods: KeyInput[] = [], check?: () => Promise<void>) => {
        // taken away from its anchor (whose handle moves the anchor): the middle lands at (637, 357), 3 px off (640, 360)
        const from = await onPage(330, 220), to = await onPage(330 + 337, 220 + 157);
        for (const m of mods) await page.keyboard.down(m);
        await page.mouse.move(from.x, from.y); await page.mouse.down();
        await page.mouse.move(to.x, to.y, { steps: 8 });
        await check?.();
        await page.mouse.up();
        for (const m of mods) await page.keyboard.up(m);
        await sleep(300);
      };
      await drag([], async () => { expect(await page.$$eval('.snap-line', (x) => x.length)).toBeGreaterThan(0); });
      expect(await pos()).toEqual([640, 360]);
      await setup(); await sleep(300);
      await drag(['Control']);
      const free = await pos();
      expect(Math.abs(free[0] - 637)).toBeLessThan(2);
      expect(free[0]).not.toBe(640);
      // the magnet off
      await setup(); await sleep(300);
      await page.click('.toolbar .magnet');
      await drag();
      expect((await pos())[0]).not.toBe(640);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
