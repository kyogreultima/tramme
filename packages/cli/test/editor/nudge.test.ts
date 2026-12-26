// Nudging with the keyboard (plan K7): Alt and the arrows move the chosen layers by 1 px, with Shift by 10; a key held
// (its repeats) is one change; the bare arrows still step through the frames. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('nudging with the keyboard', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('moves by 1 and 10 px, a held key in one undo, the bare arrows on the frames', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [{ op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', transform: { position: [300, 200] }, props: { size: [80, 80] } } }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' }]);
        T.select(['a']);
        (document.activeElement as HTMLElement | null)?.blur();
      });
      await sleep(400);
      const pos = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.transform.position; });
      await page.keyboard.down('Alt');
      // held: five repeats, then let go
      for (let i = 0; i < 5; i++) { await page.keyboard.down('ArrowRight'); await sleep(20); }
      await page.keyboard.up('ArrowRight');
      await page.keyboard.down('Shift'); await page.keyboard.press('ArrowDown'); await page.keyboard.up('Shift');
      await page.keyboard.up('Alt');
      await sleep(300);
      expect(await pos()).toEqual([305, 210]);
      await page.evaluate(() => (window as any).__tramme.undo());
      expect(await pos()).toEqual([305, 200]);
      await page.evaluate(() => (window as any).__tramme.undo());
      expect(await pos()).toEqual([300, 200]);
      // the bare arrow: a frame on
      const t0 = await page.evaluate(() => (window as any).__tramme.S.time.peek());
      await page.keyboard.press('ArrowRight'); await sleep(200);
      expect(await page.evaluate(() => (window as any).__tramme.S.time.peek())).toBeCloseTo(t0 + 1 / 30, 3);
      expect(await pos()).toEqual([300, 200]);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
