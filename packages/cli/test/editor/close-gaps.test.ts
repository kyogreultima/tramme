// The gaps closed from the timeline's menus (plan L17.3): a track's own, then the whole film's. Contributors without
// Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('closing the gaps', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('closes a track\'s gaps, then the film\'s', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 20 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/tracks`, value: [{ id: 'v1', kind: 'video' }, { id: 'v2', kind: 'video' }] },
          { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', track: 'v1', in: 0, out: 2, props: { size: [100, 100] } } },
          { op: 'add', path: `/compositions/${c}/layers/b`, value: { type: 'shape.rect', name: 'B', track: 'v1', in: 4, out: 6, props: { size: [100, 100] } } },
          { op: 'add', path: `/compositions/${c}/layers/x`, value: { type: 'shape.rect', name: 'X', track: 'v2', in: 9, out: 10, props: { size: [100, 100] } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'b' },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'x' },
        ]);
      });
      await sleep(400);
      const at = () => page.evaluate(() => { const T = (window as any).__tramme; const L = T.S.doc.peek().compositions[T.S.compId.peek()].layers; return Object.fromEntries(Object.entries(L).map(([id, l]: [string, any]) => [id, [l.in, l.out]])); });
      const pick = async (label: string) => {
        await page.waitForSelector('.menu .menu-item');
        for (const it of await page.$$('.menu .menu-item')) if ((await it.evaluate((e) => e.textContent ?? '')).includes(label)) { await it.click(); return; }
        throw new Error(`${label}: not in the menu`);
      };
      // the first track's own gaps
      await page.click('[data-track-name="v1"]', { button: 'right' });
      await pick('Close the gaps of this track');
      await sleep(300);
      expect(await at()).toEqual({ a: [0, 2], b: [2, 4], x: [9, 10] });
      // then the film's: the time where nothing plays (4..9) taken out
      const ruler = (await page.$('.tl-ruler'))!;
      await ruler.click({ button: 'right', offset: { x: 30, y: 20 } });
      await pick('Close all gaps');
      await sleep(300);
      expect(await at()).toEqual({ a: [0, 2], b: [2, 4], x: [4, 5] });
    } finally { await p.close(); }
  }, 120_000);
});
