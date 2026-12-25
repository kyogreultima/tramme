// A text set in a column, on the picture (plan I1): its side handle sets its width, a corner its type size, and a
// text without a width keeps its corners scaling it. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the handles of a column text', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('sets the width by a side and the size by a corner', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/t`, value: { type: 'text', name: 'T', transform: { position: [200, 200] }, props: { text: 'A headline that breaks over a few lines', size: 48, width: 400 } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 't' },
        ]);
        T.select(['t']);
      });
      const props = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.t.props; });
      const drag = async (sel: string, i: number, dx: number, dy: number) => {
        const at = await page.evaluate((s, n) => { const r = document.querySelectorAll(s)[n].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, sel, i);
        await page.mouse.move(at[0], at[1]); await page.mouse.down();
        await page.mouse.move(at[0] + dx / 2, at[1] + dy / 2, { steps: 4 }); await page.mouse.move(at[0] + dx, at[1] + dy, { steps: 4 }); await page.mouse.up();
      };
      // one side handle, for the width
      await page.waitForFunction(() => document.querySelectorAll('.node-handle').length === 1, { timeout: 10_000 });
      // one side handle, for the width
      const px = await page.evaluate(() => { const r = document.querySelector('.stage canvas, .stage')!.getBoundingClientRect(); const T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return r.width / c.width; });
      await drag('.node-handle', 0, 100 * px, 0);
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.t.props.width !== 400; }, { timeout: 10_000 });
      const w = (await props()).width;
      expect(Math.abs(w - 500)).toBeLessThan(12);
      expect((await props()).size).toBe(48);
      // a corner: the type grows, the width and the layer's scale stay
      await drag('.gizmo-handle[style*="resize"]', 2, 60 * px, 40 * px);
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.t.props.size !== 48; }, { timeout: 10_000 });
      const after = await props();
      expect(after.size).toBeGreaterThan(48);
      expect(after.width).toBe(w);
      const scale = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.t.transform.scale; });
      expect(scale ?? [1, 1]).toEqual([1, 1]);
    } finally { await p.close(); }
  }, 180_000);
});
