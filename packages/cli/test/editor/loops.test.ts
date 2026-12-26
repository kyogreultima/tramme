// Keys in a loop from the timeline (plan L6): the property's loop button, its menu of how and where, the turns drawn
// after and before the keys. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('loops in the timeline', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('loops a property from its row and draws its turns', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 8 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [{ op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', transform: { position: [400, 360], rotation: { $k: [{ t: 2, v: 0 }, { t: 4, v: 90 }] } }, props: { size: [100, 100], fill: '#2EC4B6' } } }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' }]);
        T.select(['a']);
      });
      await sleep(300);
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.twist')].find((b) => b.title === 'Animated properties')!).click());
      await page.waitForSelector('[data-loop="a|transform.rotation"]');
      const pick = async (label: string) => { await page.click('[data-loop="a|transform.rotation"]'); await page.waitForSelector('.menu-item'); await page.evaluate((l) => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.trim() === l)!).click(), label); await sleep(200); };
      await pick('There and back');
      await pick('Before and after');
      const rotation = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.transform.rotation; });
      expect((await rotation()).$mod).toEqual([{ type: 'loop', mode: 'pingpong', where: 'both' }]);
      expect(await page.$('[data-loop="a|transform.rotation"].on')).not.toBeNull();
      // the turns drawn faint: 0 s before, then 6 s and 8 s after (there and back lands on the same times)
      expect(await page.$$eval('.kf.ghost', (xs) => xs.length)).toBe(3);
      await pick('No loop');
      expect((await rotation()).$mod).toBeUndefined();
      expect(await page.$$eval('.kf.ghost', (xs) => xs.length)).toBe(0);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
