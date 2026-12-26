// Measuring and inspecting in the picture (plan K19): Alt held shows the gaps to the layer under the pointer or to the
// frame, the pointer's place is shown, the pipette copies a colour (Shift gives it to the chosen layer) with its loupe, and
// a position copied from one layer is pasted on another. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('measuring in the picture', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('measures, shows the pointer, picks a colour and pastes a position', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), path = `/compositions/${c}`;
        T.commit('setup', [
          { op: 'add', path: `${path}/layers/a`, value: { type: 'shape.rect', name: 'A', transform: { position: [300, 360] }, props: { size: [200, 200], fill: '#FF0000' } } },
          { op: 'add', path: `${path}/layers/b`, value: { type: 'shape.rect', name: 'B', transform: { position: [800, 360] }, props: { size: [200, 200], fill: '#0000FF' } } },
          { op: 'add', path: `${path}/order/-`, value: 'a' }, { op: 'add', path: `${path}/order/-`, value: 'b' },
        ]);
        T.select(['a']);
      });
      await sleep(500);
      const onPage = (x: number, y: number) => page.evaluate((x, y) => { const r = document.querySelector('.stage svg.overlay')!.getBoundingClientRect(), T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return { x: r.x + (x / c.width) * r.width, y: r.y + (y / c.height) * r.height }; }, x, y);
      const labels = () => page.$$eval('.measure-label', (xs) => xs.map((x) => x.textContent));
      const layer = (id: string) => page.evaluate((id) => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers[id]; }, id);

      // the pointer's place in the composition
      const overB = await onPage(800, 360);
      await page.mouse.move(overB.x, overB.y);
      await sleep(150);
      expect(await page.$eval('.pointer-coords', (x) => x.textContent)).toMatch(/X 8\d\d · Y 3\d\d/);

      // Alt held over B: the gap from A to B (A ends at 400, B starts at 700)
      await page.keyboard.down('Alt');
      await page.mouse.move(overB.x + 1, overB.y);
      await sleep(200);
      expect(await labels()).toEqual(['300']);
      // over the empty frame: A's gaps to the frame's four edges
      const empty = await onPage(600, 650);
      await page.mouse.move(empty.x, empty.y);
      await sleep(200);
      expect(await labels()).toEqual(['200', '880', '260', '260']);
      await page.keyboard.up('Alt');
      await sleep(150);
      expect(await labels()).toEqual([]);

      // the pipette: its loupe follows the pointer; a click copies the colour, Shift gives it to the chosen layer
      await page.keyboard.press('d');
      await sleep(100);
      expect(await page.evaluate(() => (window as any).__tramme.S.tool.peek())).toBe('dropper');
      await page.mouse.move(overB.x, overB.y);
      await sleep(300);
      expect(await page.$('.loupe canvas')).not.toBeNull();
      await page.keyboard.down('Shift');
      await page.mouse.click(overB.x, overB.y);
      await page.keyboard.up('Shift');
      await sleep(300);
      expect(String((await layer('a')).props.fill).toUpperCase()).toBe('#0000FF');
      await page.keyboard.press('v');

      // a position copied from B, pasted on A, from the layer menu
      const pick = async (name: string) => page.evaluate((name) => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.startsWith(name))!).click(), name);
      await page.evaluate(() => (window as any).__tramme.select(['b']));
      await page.mouse.click(overB.x, overB.y, { button: 'right' });
      await page.waitForSelector('.menu-item');
      await pick('Copy the position');
      await sleep(150);
      await page.evaluate(() => (window as any).__tramme.select(['a']));
      const overA = await onPage(300, 360);
      await page.mouse.click(overA.x, overA.y, { button: 'right' });
      await page.waitForSelector('.menu-item');
      await pick('Paste the position');
      await sleep(200);
      expect((await layer('a')).transform.position).toEqual([800, 360]);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
