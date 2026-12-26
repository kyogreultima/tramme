// A point's two axes on their own curves (plan L13.2): separated from the property's row in the timeline, shown as two
// rows, joined again from either one. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('separate X and Y', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('separates and joins a position from its row', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      const original = { $k: [{ t: 0, v: [200, 360] }, { t: 2, v: [1000, 200] }] };
      await page.evaluate((position) => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', transform: { position }, props: { size: [100, 100], fill: '#2EC4B6' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' },
        ]);
        T.select(['a']);
      }, original);
      await sleep(300);
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.twist')].find((b) => b.title === 'Animated properties')!).click());
      await page.waitForSelector('[data-prop-row="a|transform.position"]');
      const pick = async (row: string, label: string) => { await page.click(`[data-prop-row="${row}"]`, { button: 'right' }); await page.waitForSelector('.menu-item'); await page.evaluate((l) => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.trim() === l)!).click(), label); await sleep(300); };
      const position = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.transform.position; });
      await pick('a|transform.position', 'Separate X and Y');
      expect(await position()).toEqual({ $xy: [{ $k: [{ t: 0, v: 200 }, { t: 2, v: 1000 }] }, { $k: [{ t: 0, v: 360 }, { t: 2, v: 200 }] }] });
      await page.waitForSelector('[data-prop-row="a|transform.position:y"]');
      const labels = await page.$$eval('[data-prop-row^="a|"] .name', (xs) => xs.map((x) => x.textContent));
      expect(labels).toEqual(['Position X', 'Position Y']);
      expect(await page.$$eval('.tl-row.sub .kf:not(.ghost)', (xs) => xs.length)).toBe(4);
      await pick('a|transform.position:y', 'Join X and Y');
      expect(await position()).toEqual(original);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
