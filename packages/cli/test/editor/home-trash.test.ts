// The trash of the home screen (plan S4): a project deleted from its card goes to the trash and "Undo" brings it back
// within 10 s; from the trash it is restored, erased for good, or the trash emptied, the room freed said each time.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the trash of the home screen', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('deletes into the trash, undoes, restores, erases and empties', async () => {
    const make = async (name: string) => {
      const r = await fetch(`${editor.url}/api/projects`, { method: 'POST', headers: { 'content-type': 'application/json', origin: editor.url }, body: JSON.stringify({ name, fps: 30, duration: 2, width: 640, height: 360 }) });
      return ((await r.json()) as any).id as string;
    };
    const ids = [await make('S4 One'), await make('S4 Two'), await make('S4 Three')];
    const p = await openProject(editor.url, { width: 640, height: 360, duration: 3 });
    const status = async (id: string) => (await fetch(`${editor.url}/api/projects/${id}`)).status;
    const trashed = async (id: string) => ((await (await fetch(`${editor.url}/api/projects/${id}`)).json()) as any).manifest?.trashed;
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), language: 'en' })); });
      await page.setViewport({ width: 360, height: 780 });
      await page.goto(`${editor.url}/`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      await page.waitForSelector(`[data-card="${ids[0]}"]`, { timeout: 60_000 });
      expect(await page.$('[data-trash-open]')).toBeNull();
      const shown = (id: string) => page.evaluate((x) => !!document.querySelector(`[data-card="${x}"]`), id);
      const remove = async (id: string) => {
        await page.click(`[data-card="${id}"]`, { button: 'right' });
        await page.waitForSelector('[role=menuitem]');
        await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].find((b) => b.textContent?.trim() === 'Delete')!.click());
        await page.waitForFunction((x) => !document.querySelector(`[data-card="${x}"]`), { timeout: 20_000 }, id);
      };
      const undo = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.toast button')].find((b) => b.textContent === 'Undo')?.click());

      // deleted, then taken back with Undo
      await remove(ids[0]);
      expect(await trashed(ids[0])).toBeTruthy();
      await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some((x) => x.textContent?.includes('is in the trash')), { timeout: 10_000 });
      await undo();
      await page.waitForFunction((x) => !!document.querySelector(`[data-card="${x}"]`), { timeout: 20_000 }, ids[0]);
      expect(await trashed(ids[0])).toBeUndefined();

      // three deleted: the trash's button counts them
      for (const id of ids) await remove(id);
      await page.waitForFunction(() => document.querySelector('[data-trash-open] .faint')?.textContent === '3', { timeout: 20_000 });
      await page.click('[data-trash-open]');
      await page.waitForSelector('[data-trash] [data-trashed]');
      expect(await page.$$eval('[data-trash] [data-trashed]', (l) => l.map((x) => (x as HTMLElement).dataset.trashed))).toEqual([ids[2], ids[1], ids[0]]);
      expect(await page.$eval(`[data-trashed="${ids[0]}"] .faint`, (x) => x.textContent)).toMatch(/erased in 30 days/);

      // one restored: back with the films
      await page.click(`[data-trashed="${ids[1]}"] [data-restore]`);
      await page.waitForFunction((x) => !document.querySelector(`[data-trashed="${x}"]`), { timeout: 20_000 }, ids[1]);
      expect(await trashed(ids[1])).toBeUndefined();

      // one erased for good, once confirmed
      await page.click(`[data-trashed="${ids[0]}"] [data-erase]`);
      await page.waitForSelector('[data-trash-confirm] .btn.danger');
      await page.click('[data-trash-confirm] .btn.danger');
      await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some((x) => /is erased: \d+(\.\d+)? (B|kB)/.test(x.textContent ?? '')), { timeout: 20_000 });
      expect(await status(ids[0])).toBe(404);

      // the rest emptied, the room freed said
      await page.waitForSelector(`[data-trash] [data-trashed="${ids[2]}"]`);
      await page.click('[data-empty-trash]');
      await page.waitForSelector('[data-trash-confirm] .btn.danger');
      await page.click('[data-trash-confirm] .btn.danger');
      await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some((x) => /1 projects erased, \d+/.test(x.textContent ?? '')), { timeout: 20_000 });
      await page.waitForSelector('[data-trash-empty]');
      expect(await status(ids[2])).toBe(404);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('[data-trash-open]'), { timeout: 20_000 });
      expect(await shown(ids[1])).toBe(true);
      expect(p.errors).toEqual([]);
    } finally {
      for (const id of ids) await fetch(`${editor.url}/api/projects/${id}?forever=1`, { method: 'DELETE', headers: { origin: editor.url } }).catch(() => {});
      await p.close();
    }
  }, 240_000);
});
