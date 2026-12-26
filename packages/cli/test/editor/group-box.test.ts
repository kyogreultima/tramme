// The common box of several layers in the picture (plan K1), played with the mouse: its corner scales every layer
// from the opposite corner, its handle turns them round their centre, each gesture one step to undo. Contributors
// without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('the common box of several layers', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('scales and turns two layers, one inside a turned group, each in one undo', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), L = (id: string, v: unknown) => ({ op: 'add', path: `/compositions/${c}/layers/${id}`, value: v });
        T.commit('setup', [
          L('a', { type: 'shape.rect', name: 'A', transform: { position: [400, 360] }, props: { size: [200, 200], fill: '#2EC4B6' } }),
          L('g', { type: 'group', name: 'G', transform: { position: [800, 360], rotation: 90 }, children: ['b'], props: {} }),
          L('b', { type: 'shape.rect', name: 'B', transform: { position: [0, 0] }, props: { size: [200, 100], fill: '#FF4F79' } }),
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'g' },
        ]);
        T.select(['a', 'b']);
      });
      await page.waitForSelector('.group-corner', { timeout: 15_000 });
      await sleep(400);
      const layers = () => page.evaluate(() => { const T = (window as any).__tramme, l = T.S.doc.peek().compositions[T.S.compId.peek()].layers; return { a: l.a.transform, b: l.b.transform }; });
      const box = (sel: string, i = 0) => page.evaluate((s, i) => { const r = document.querySelectorAll(s)[i].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel, i);
      // the bottom right corner dragged away from the top left one: the box from (300, 260) to (850, 460) doubles
      const tl = await box('.group-corner', 0), br = await box('.group-corner', 2);
      await page.mouse.move(br.x, br.y); await page.mouse.down();
      await page.mouse.move(br.x + (br.x - tl.x) / 2, br.y + (br.y - tl.y) / 2, { steps: 6 });
      await page.mouse.move(tl.x + (br.x - tl.x) * 2, tl.y + (br.y - tl.y) * 2, { steps: 6 });
      await page.mouse.up();
      await sleep(300);
      let now = await layers();
      expect(now.a.scale[0]).toBeCloseTo(2, 1);
      expect(now.a.position[0]).toBeCloseTo(500, -1);
      // the second, turned a quarter by its group: its own scale doubled too, its anchor moved in the group's space
      expect(now.b.scale[0]).toBeCloseTo(2, 1);
      expect(Math.abs(now.b.position[0]) + Math.abs(now.b.position[1])).toBeGreaterThan(50);
      await page.evaluate(() => (window as any).__tramme.undo());
      now = await layers();
      expect(now.a).toMatchObject({ position: [400, 360] });
      expect(now.b.scale ?? [1, 1]).toEqual([1, 1]);
      // the handle above the box turns both a quarter, round the box's centre, by steps of 15° with Shift
      await sleep(300);
      const rot = await box('.group-rotate'), centre = { x: (tl.x + br.x) / 2, y: (tl.y + br.y) / 2 };
      await page.keyboard.down('Shift');
      await page.mouse.move(rot.x, rot.y); await page.mouse.down();
      const r = rot.y - centre.y;
      await page.mouse.move(centre.x - r * 0.7, centre.y + r * 0.7, { steps: 6 });
      await page.mouse.move(centre.x - r, centre.y, { steps: 6 });
      await page.mouse.up();
      await page.keyboard.up('Shift');
      await sleep(300);
      now = await layers();
      expect(now.a.rotation).toBe(90);
      // inside a group turned 90°, the same quarter turn in the picture
      expect(now.b.rotation).toBe(90);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
