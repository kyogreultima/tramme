// The onion skin of any animated layer (plan L11): ghosts of its outline before and after the playhead, their number
// set from the button's menu. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('onion skin of animated layers', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('shows the outline before and after the playhead', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', transform: { position: { $k: [{ t: 0, v: [200, 360] }, { t: 4, v: [1080, 360] }] } }, props: { size: [100, 100], fill: '#2EC4B6' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' },
        ]);
        T.select(['a']); T.setTime(2);
      });
      await sleep(400);
      expect(await page.$('.onion-ghost')).toBeNull();
      await page.click('[data-onion]');
      await page.waitForSelector('.onion-ghost');
      expect(await page.$$eval('.onion-ghost.before', (xs) => xs.length)).toBe(2);
      expect(await page.$$eval('.onion-ghost.after', (xs) => xs.length)).toBe(2);
      expect(await page.$('.onion-trace')).not.toBeNull();
      // the ghosts before sit left of the layer, those after right of it
      const xs = await page.$$eval('.onion-ghost', (gs) => gs.map((g) => { const r = g.getBoundingClientRect(); return { before: g.classList.contains('before'), x: r.left + r.width / 2 }; }));
      expect(Math.max(...xs.filter((g) => g.before).map((g) => g.x))).toBeLessThan(Math.min(...xs.filter((g) => !g.before).map((g) => g.x)));
      // three frames after, from the button's menu
      await page.click('[data-onion]', { button: 'right' });
      await page.waitForSelector('.menu-item');
      await page.evaluate(() => { const items = [...document.querySelectorAll<HTMLElement>('.menu-item, .menu-label')]; const i = items.findIndex((x) => x.textContent?.trim() === 'Frames after'); items.slice(i).find((x) => x.textContent?.trim() === '3')!.click(); });
      await sleep(300);
      expect(await page.$$eval('.onion-ghost.after', (xs) => xs.length)).toBe(3);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
