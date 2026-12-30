// The home screen orders and files the projects (plan S3.2): the order chosen, favourites first; a project starred from
// its card; several picked with Ctrl and moved to a folder, tagged, then filtered by folder and by tag; the room each
// takes; several deleted together. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the order of the home screen', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('sorts, stars, files, filters and deletes projects', async () => {
    const make = async (name: string, duration: number) => {
      const r = await fetch(`${editor.url}/api/projects`, { method: 'POST', headers: { 'content-type': 'application/json', origin: editor.url }, body: JSON.stringify({ name, fps: 30, duration, width: 640, height: 360 }) });
      return ((await r.json()) as any).id as string;
    };
    const ids = [await make('S32 Alpha', 2), await make('S32 Bravo', 9), await make('S32 Charlie', 5)];
    const p = await openProject(editor.url, { width: 640, height: 360, duration: 3 });
    const info = async (id: string) => ((await (await fetch(`${editor.url}/api/projects/${id}`)).json()) as any).manifest;
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), language: 'en' })); });
      await page.setViewport({ width: 360, height: 780 });
      await page.goto(`${editor.url}/`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      await page.waitForSelector('[data-home-order]', { timeout: 60_000 });
      const order = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.cards .card .card-name')].map((x) => x.textContent!).filter((x) => x.startsWith('S32')));
      const card = (id: string) => `[data-card="${id}"]`;
      /** the n-th list of the order bar opened and one of its entries picked */
      const pick = async (n: number, label: string) => {
        const boxes = await page.$$('[data-home-order] [role=combobox]');
        await boxes[n].click();
        await page.waitForSelector('.menu-item');
        await page.evaluate((l) => [...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.trim() === l)!.click(), label);
        await page.waitForFunction(() => !document.querySelector('.menu-item'));
      };

      // the room a project takes, once read
      await page.waitForFunction((sel) => /\d+(\.\d+)? (B|kB|MB)/.test(document.querySelector(sel)?.querySelector('.card-sub')?.textContent ?? ''), { timeout: 20_000 }, card(ids[0]));

      // ordered by length, the longest first; kept for the next visit
      await pick(0, 'Length');
      expect(await order()).toEqual(['S32 Bravo', 'S32 Charlie', 'S32 Alpha']);
      expect(await page.evaluate(() => localStorage.getItem('tramme.home.sort'))).toBe('length');

      // starred from its card: first, and kept
      await page.$eval(`${card(ids[0])} [data-star]`, (b) => (b as HTMLElement).click());
      await page.waitForFunction(() => document.querySelector('.cards .card .card-name')?.textContent === 'S32 Alpha', { timeout: 20_000 });
      expect((await info(ids[0])).favorite).toBe(true);
      expect(await order()).toEqual(['S32 Alpha', 'S32 Bravo', 'S32 Charlie']);

      // two picked with Ctrl, moved to a new folder, tagged
      await page.keyboard.down('Control');
      await page.click(card(ids[1]));
      await page.click(card(ids[2]));
      await page.keyboard.up('Control');
      expect(await page.$eval('[data-home-picked] > span', (x) => x.textContent)).toBe('2 selected');
      expect(await page.evaluate(() => /\/p\//.test(location.pathname))).toBe(false);
      await page.click('[data-picked-folder]');
      await page.waitForSelector('[data-folder-dialog] input');
      await page.type('[data-folder-dialog] input', 'Clients');
      await page.click('[data-folder-dialog] button[type=submit]');
      await page.waitForFunction(() => !document.querySelector('[data-home-picked]'), { timeout: 20_000 });
      expect((await info(ids[1])).folder).toBe('Clients');
      expect((await info(ids[2])).folder).toBe('Clients');
      expect((await info(ids[0])).folder).toBeUndefined();

      // one tagged from its menu
      await page.click(card(ids[1]), { button: 'right' });
      await page.waitForSelector('[role=menuitem]');
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].find((b) => b.textContent?.trim() === 'Tags')!.click());
      await page.waitForSelector('[data-tags-dialog] input');
      await page.type('[data-tags-dialog] input', 'promo, 2027');
      await page.click('[data-tags-dialog] button[type=submit]');
      await page.waitForFunction(() => document.querySelector('.home-tags'), { timeout: 20_000 });
      expect((await info(ids[1])).tags).toEqual(['promo', '2027']);

      // filtered by folder, then by tag
      await page.waitForFunction(() => document.querySelectorAll('[data-home-order] [role=combobox]').length === 2, { timeout: 20_000 });
      await pick(1, 'Clients');
      expect(await order()).toEqual(['S32 Bravo', 'S32 Charlie']);
      await pick(1, 'All folders');
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.home-tags .chip')].find((c) => c.textContent === '#promo')!.click());
      expect(await order()).toEqual(['S32 Bravo']);
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.home-tags .chip')].find((c) => c.textContent === '#promo')!.click());

      // the screen stays within a phone's width
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

      // two deleted together, once confirmed
      await page.keyboard.down('Control');
      await page.click(card(ids[1]));
      await page.click(card(ids[2]));
      await page.keyboard.up('Control');
      await page.click('[data-picked-delete]');
      await page.waitForSelector('[data-remove-many] .btn.danger');
      await page.click('[data-remove-many] .btn.danger');
      await page.waitForFunction(() => ![...document.querySelectorAll('.card-name')].some((x) => x.textContent === 'S32 Bravo'), { timeout: 20_000 });
      expect((await fetch(`${editor.url}/api/projects/${ids[1]}`)).status).toBe(404);
      expect((await fetch(`${editor.url}/api/projects/${ids[2]}`)).status).toBe(404);
      expect(await order()).toEqual(['S32 Alpha']);
      expect(p.errors).toEqual([]);
    } finally {
      for (const id of ids) await fetch(`${editor.url}/api/projects/${id}`, { method: 'DELETE', headers: { origin: editor.url } }).catch(() => {});
      await p.close();
    }
  }, 240_000);
});
