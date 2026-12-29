// The sound library (plan M12), in the real editor: the sounds by family, the sounds like one, the user's own,
// and a sound proposed for each thing that appears in the film, ticked or not, the ticked ones laid down at
// their moments. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('the sound library', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('shows the families, finds sounds alike and proposes a sound for each appearance', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      // three panels appear one after another
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), ops: any[] = [];
        for (let i = 0; i < 3; i++) {
          ops.push({ op: 'add', path: `/compositions/${c}/layers/p${i}`, value: { type: 'shape.rect', name: `Panel ${i + 1}`, in: 0.5 + i, transform: { position: [640, 360] }, props: { size: [900, 500], fill: '#fff' } } });
          ops.push({ op: 'add', path: `/compositions/${c}/order/-`, value: `p${i}` });
        }
        T.commit('panels', ops);
      });
      await page.evaluate(() => { document.querySelector<HTMLElement>('[data-tour="left-tab-library"]')?.click(); });
      await page.waitForSelector('.shelf-pick', { timeout: 20_000 });
      await page.waitForFunction(() => [...document.querySelectorAll<HTMLElement>('.shelf-tabs [role=tab]')].some((x) => x.textContent?.trim() === 'Sounds'), { timeout: 30_000 });
      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.shelf-tabs [role=tab]')].find((x) => x.textContent?.trim() === 'Sounds')?.click(); });
      // by family
      await page.waitForFunction(() => ['Whoosh', 'Impact'].every((f) => [...document.querySelectorAll('.shelf-folder')].some((x) => x.textContent?.trim() === f)), { timeout: 30_000 });

      // sounds like a whoosh: whooshes first
      const firstWhoosh = await page.evaluate(() => {
        const folders = [...document.querySelectorAll('.shelf-folder')], i = folders.findIndex((x) => x.textContent?.trim() === 'Whoosh');
        let el = folders[i].nextElementSibling;
        while (el && !el.classList.contains('shelf-tile')) el = el.nextElementSibling;
        (el!.querySelector('[data-similar]') as HTMLElement).click();
        return el!.querySelector('.shelf-name')!.textContent;
      });
      await page.waitForSelector('[data-sounds-like]');
      const alike = await page.$$eval('.shelf-tile', (tiles) => tiles.slice(0, 4).map((x) => x.querySelector('.shelf-sub')?.textContent));
      expect(alike[0]).toBe('Whoosh');
      expect(await page.$$eval('.shelf-name', (n, w) => n.some((x) => x.textContent === w), firstWhoosh)).toBe(false);
      await page.click('.shelf-sound-bar .icon-btn');
      // only mine: none kept yet
      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.shelf-sound-bar .seg button, .shelf-sound-bar [role=radio]')].find((x) => x.textContent?.trim() === 'Mine')?.click(); });
      await page.waitForFunction(() => !document.querySelector('.shelf-tile') && !!document.querySelector('.shelf-grid .empty'), { timeout: 5000 });
      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.shelf-sound-bar .seg button, .shelf-sound-bar [role=radio]')].find((x) => x.textContent?.trim() === 'All')?.click(); });

      // proposed for the moves: one per panel appearing; one unticked, the rest laid down
      await page.click('[data-foley-open]');
      await page.waitForFunction(() => document.querySelectorAll('[data-foley-row]').length >= 3, { timeout: 60_000 });
      const rows = await page.$$eval('[data-foley-row]', (r) => r.map((x) => Number(x.getAttribute('data-foley-row'))));
      for (const t of [0.5, 1.5, 2.5]) expect(rows.some((x) => Math.abs(x - t) < 0.05)).toBe(true);
      await page.evaluate(() => { const r = [...document.querySelectorAll<HTMLElement>('[data-foley-row]')].find((x) => Math.abs(Number(x.dataset.foleyRow) - 1.5) < 0.05)!; const box = r.querySelector('input')!; if (box.checked) box.click(); });
      const ticked = await page.$$eval('[data-foley-row] input', (b) => b.filter((x) => (x as HTMLInputElement).checked).length);
      await page.click('[data-foley-place]');
      await page.waitForFunction((n) => { const T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return Object.values(c.layers).filter((l: any) => l.type === 'audio').length >= n; }, { timeout: 60_000 }, ticked);
      await sleep(300);
      const laid = await page.evaluate(() => { const T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return Object.values(c.layers).filter((l: any) => l.type === 'audio').map((l: any) => l.in as number); });
      expect(laid.length).toBe(ticked);
      // nothing at the unticked panel (a sound's hit lands on its moment, its start a little before)
      expect(laid.some((x) => x > 1.1 && x <= 1.5)).toBe(false);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 300_000);
});
