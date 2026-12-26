// The blade on the timeline (plan L17.1): C over the timeline takes it (the picture's camera tool is left alone), a
// click cuts the clip there, Shift every track; and a clip chosen with everything after it moves as one block.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('the blade', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('cuts where it is clicked, every track with Shift, and moves a block', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 10 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', in: 0, out: 8, props: { size: [100, 100] } } },
          { op: 'add', path: `/compositions/${c}/layers/b`, value: { type: 'shape.rect', name: 'B', in: 1, out: 9, props: { size: [100, 100] } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'b' },
        ]);
      });
      await sleep(400);
      const L = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers as Record<string, { in?: number; out?: number }>; });
      const box = async (id: string) => (await page.$(`.clip[data-layer="${id}"]`))!.boundingBox();
      const a = (await box('a'))!;
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await page.keyboard.press('c');
      await sleep(150);
      expect(await page.$eval('.timeline', (e) => e.getAttribute('data-tl-tool'))).toBe('blade');
      // the picture's tool did not change
      expect(await page.evaluate(() => (window as any).__tramme.S.tool.peek())).toBe('select');
      // the line shows where it cuts, then a click cuts there
      await page.mouse.move(a.x + a.width / 4, a.y + a.height / 2);
      await page.waitForSelector('.tl-blade-line');
      const at = Number(await page.$eval('.tl-blade-line', (e) => e.getAttribute('data-blade-at')));
      await page.mouse.click(a.x + a.width / 4, a.y + a.height / 2);
      await sleep(300);
      let layers = await L();
      expect(layers.a.out).toBeCloseTo(at, 3);
      expect(Object.keys(layers).length).toBe(3);
      expect(layers.b.out).toBe(9);
      // Shift: every clip under that time
      const b = (await box('b'))!;
      await page.keyboard.down('Shift');
      await page.mouse.click(b.x + b.width * 0.75, b.y + b.height / 2);
      await page.keyboard.up('Shift');
      await sleep(300);
      layers = await L();
      expect(Object.keys(layers).length).toBe(5);
      // Escape puts the blade down
      await page.keyboard.press('Escape');
      await sleep(100);
      expect(await page.$eval('.timeline', (e) => e.getAttribute('data-tl-tool'))).toBe('select');

      // B chosen with everything after it from its menu, then moved: the block keeps its spacing
      const b2 = (await box('b'))!;
      await page.mouse.click(b2.x + 10, b2.y + b2.height / 2, { button: 'right' });
      await page.waitForSelector('.menu .menu-item');
      for (const it of await page.$$('.menu .menu-item')) if ((await it.evaluate((e) => e.textContent ?? '')) === 'Choose it and everything after') { await it.click(); break; }
      await sleep(200);
      const chosen = await page.evaluate(() => (window as any).__tramme.S.selection.peek() as string[]);
      const before = await L();
      expect(chosen.length).toBeGreaterThanOrEqual(3);
      const starts = chosen.map((id) => before[id].in ?? 0);
      const b3 = (await box('b'))!;
      await page.mouse.move(b3.x + 10, b3.y + b3.height / 2);
      await page.mouse.down();
      await page.mouse.move(b3.x + 90, b3.y + b3.height / 2, { steps: 8 });
      await page.mouse.up();
      await sleep(300);
      const after = await L();
      const moved = chosen.map((id, i) => +((after[id].in ?? 0) - starts[i]).toFixed(3));
      expect(new Set(moved).size).toBe(1);
      expect(moved[0]).toBeGreaterThan(0);
    } finally { await p.close(); }
  }, 120_000);
});
