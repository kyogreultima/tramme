// A table edited in the grid (plan P2): a table of the project's data opened from its menu, a cell typed over with
// the keyboard, the rows sorted, the change undone, cells pasted at the cursor, its file written again each time.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('the grid of a table', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('edits a table of the project with the keyboard, and writes its file', async () => {
    const p = await openProject(editor.url, { width: 320, height: 180, duration: 2 });
    try {
      const { page } = p;
      const file = { format: 'tramme/table', columns: [{ key: 'Ville', type: 'string' }, { key: 'Habitants', type: 'number' }], rows: [{ Ville: 'Parakou', Habitants: 255478 }, { Ville: 'Cotonou', Habitants: 679012 }], source: 'assets/data/villes.csv' };
      expect((await fetch(`${editor.url}/api/projects/${p.id}/files/assets/data/villes.json`, { method: 'PUT', body: JSON.stringify(file), headers: { origin: editor.url } })).ok).toBe(true);
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => { (window as any).__tramme.commit('data', [{ op: 'add', path: '/assets/villes', value: { type: 'json', src: 'assets/data/villes.json', name: 'villes' } }]); });
      const saved = async () => (await (await fetch(`${editor.url}/api/projects/${p.id}/files/assets/data/villes.json`)).json());
      const cells = () => page.$$eval('[data-table-grid] tbody tr:not(.table-grid-new) td', (xs) => xs.map((x) => x.textContent));

      await page.click('[data-tour="left-tab-assets"]');
      await page.waitForFunction(() => [...document.querySelectorAll('.list-row .name')].some((x) => x.textContent === 'villes'));
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.list-row')].find((x) => x.querySelector('.name')?.textContent === 'villes')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 100, clientY: 200 })));
      await page.waitForFunction(() => [...document.querySelectorAll('.menu .menu-item')].some((x) => x.textContent?.includes('Edit as a table')));
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((x) => x.textContent?.includes('Edit as a table'))!.click());
      await page.waitForSelector('[data-table-grid]');
      expect(await cells()).toEqual(['Parakou', '255478', 'Cotonou', '679012']);

      // the second number typed over, from the keyboard
      await page.focus('[data-table-grid]');
      await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowRight');
      await page.keyboard.type('700 000');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => [...document.querySelectorAll('[data-table-grid] tbody tr:not(.table-grid-new) td')].some((x) => x.textContent === '700000'));
      // sorted down by the numbers, then that sort undone
      await page.click('[data-grid-sort="1"]'); await page.click('[data-grid-sort="1"]');
      expect(await cells()).toEqual(['Cotonou', '700000', 'Parakou', '255478']);
      expect(await page.$eval('[data-grid-stats="1"]', (x) => x.textContent)).toContain('955478');
      await page.focus('[data-table-grid]');
      const key = async (k: 'z' | 'y') => { await page.keyboard.down('Control'); await page.keyboard.press(k); await page.keyboard.up('Control'); };
      const order = (s: string) => page.waitForFunction((s) => [...document.querySelectorAll('[data-table-grid] tbody tr:not(.table-grid-new) td')].map((x) => x.textContent).join('|') === s, { timeout: 5000 }, s);
      // undone step by step: the sort down, the sort up, the number typed; then the number typed again
      await key('z'); await order('Parakou|255478|Cotonou|700000');
      await key('z'); await key('z'); await order('Parakou|255478|Cotonou|679012');
      await key('y'); await order('Parakou|255478|Cotonou|700000');
      // two rows pasted from the blank line under the last row
      await page.focus('[data-table-grid]');
      await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Home');
      await page.evaluate(() => {
        const dt = new DataTransfer(); dt.setData('text/plain', 'Djougou\t267 812\nBohicon\t171 781\n');
        document.querySelector('[data-table-grid]')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
      });
      expect(await cells()).toEqual(['Parakou', '255478', 'Cotonou', '700000', 'Djougou', '267812', 'Bohicon', '171781']);
      await sleep(900);
      const out = await saved();
      expect(out).toMatchObject({ format: 'tramme/table', source: 'assets/data/villes.csv' });
      expect(out.columns).toEqual([{ key: 'Ville', type: 'string' }, { key: 'Habitants', type: 'number' }]);
      expect(out.rows).toEqual([{ Ville: 'Parakou', Habitants: 255478 }, { Ville: 'Cotonou', Habitants: 700000 }, { Ville: 'Djougou', Habitants: 267812 }, { Ville: 'Bohicon', Habitants: 171781 }]);
    } finally { await p.close(); }
  }, 240_000);
});
