// An effect's points on the picture (plan H8.4): a mesh's grid points dragged in the viewport, a push made by
// Alt+drag on a liquified layer. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the handles of a warp', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('drags a mesh point and pushes a liquify on the picture', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', transform: { position: [640, 360] }, props: { size: [640, 360], fill: '#FF4F79' }, effects: [{ id: 'm', type: 'fx.mesh', props: { cols: 2, rows: 2 } }] } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' },
        ]);
        T.select(['a']);
      });
      // the nine points of a 2 × 2 grid on the picture
      await page.waitForFunction(() => document.querySelectorAll('.effect-handle').length === 9, { timeout: 10_000 });
      // the middle one dragged 80 px of the screen to the right
      const mid = await page.evaluate(() => { const r = document.querySelectorAll('.effect-handle')[4].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
      await page.mouse.move(mid[0], mid[1]); await page.mouse.down(); await page.mouse.move(mid[0] + 40, mid[1], { steps: 4 }); await page.mouse.move(mid[0] + 80, mid[1], { steps: 4 }); await page.mouse.up();
      await page.waitForFunction(() => { const T = (window as any).__tramme; return Array.isArray(T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.effects[0].props.points); }, { timeout: 10_000 });
      const pts = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.effects[0].props.points as number[][]; });
      // the middle point moved right; the others filled in where they stood
      expect(pts[4][0]).toBeGreaterThan(0.55); expect(Math.abs(pts[4][1] - 0.5)).toBeLessThan(0.02);
      expect(pts[0]).toEqual([0, 0]); expect(pts[8]).toEqual([1, 1]);
      // a liquify instead: Alt+drag on the picture makes a push
      await page.evaluate(() => { const T = (window as any).__tramme, c = T.S.compId.peek(); T.commit('liquify', [{ op: 'replace', path: `/compositions/${c}/layers/a/effects`, value: [{ id: 'l', type: 'fx.liquify', props: {} }] }]); });
      // away from the anchor in the middle
      const stage = await page.evaluate(() => { const r = document.querySelector('.stage')!.getBoundingClientRect(); return [r.x + r.width * 0.35, r.y + r.height * 0.6]; });
      await page.keyboard.down('Alt');
      await page.mouse.move(stage[0], stage[1]); await page.mouse.down(); await page.mouse.move(stage[0] + 30, stage[1] - 10, { steps: 4 }); await page.mouse.move(stage[0] + 60, stage[1] - 20, { steps: 4 }); await page.mouse.up();
      await page.keyboard.up('Alt');
      await page.waitForFunction(() => { const T = (window as any).__tramme; return (T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.effects[0].props.points ?? []).length === 2; }, { timeout: 10_000 });
      const push = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.effects[0].props.points as number[][]; });
      expect(Math.abs(push[0][0] - 0.2)).toBeLessThan(0.03); expect(Math.abs(push[0][1] - 0.7)).toBeLessThan(0.03);
      expect(push[1][0]).toBeGreaterThan(push[0][0] + 0.05); expect(push[1][1]).toBeLessThan(push[0][1]);
      // its end is a handle now, and the layer did not move
      await page.waitForFunction(() => document.querySelectorAll('.effect-handle').length === 1, { timeout: 10_000 });
      const pos = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.transform.position; });
      expect(pos).toEqual([640, 360]);
    } finally { await p.close(); }
  }, 180_000);
});
