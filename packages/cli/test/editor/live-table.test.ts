// A table read from a web address kept live (plan P12): imported from its link with the address and the time it was
// read, then read again from the media panel's menu on the person's word (asked first), never while an export runs;
// renders keep using the copy in the project. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('a table read from an address', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('keeps its address and its time, and is read again only when the person says so (plan P12)', async () => {
    const p = await openProject(editor.url, { width: 320, height: 180, duration: 2 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      const put = (body: string) => fetch(`${editor.url}/api/projects/${p.id}/files/assets/live.csv`, { method: 'PUT', body, headers: { origin: editor.url } });
      const asset = () => page.evaluate(() => Object.entries((window as any).__tramme.S.doc.peek().assets).find(([, a]: any) => a.live) as [string, any] | undefined);
      const rows = async (src: string) => (await (await fetch(`${editor.url}/api/projects/${p.id}/files/${src}`)).json()).rows;
      const address = `${editor.url}/api/projects/${p.id}/files/assets/live.csv`;

      // brought in from its link: the address and the time it was read kept with the data asset
      expect((await put('city,visits\nCotonou,120\nLyon,80\n')).ok).toBe(true);
      await page.click('[data-tour="left-tab-assets"]');
      await page.click('[data-table-from-link]');
      await page.type('[data-table-link]', address);
      await page.click('[data-table-link-go]');
      await page.waitForSelector('[data-table-import]', { timeout: 10_000 });
      await page.click('[data-table-import-go]');
      await page.waitForFunction(() => Object.values((window as any).__tramme.S.doc.peek().assets).some((a: any) => a.live), { timeout: 20_000 });
      const [id, first] = (await asset())!;
      expect(first.live.url).toBe(address);
      expect(Date.now() - Date.parse(first.live.at)).toBeLessThan(60_000);
      expect((await rows(first.src)).map((r: any) => r.visits)).toEqual([120, 80]);

      // the source changes: nothing in the project moves until the person reads it again
      expect((await put('city,visits\nCotonou,150\nLyon,90\nKyoto,40\n')).ok).toBe(true);
      await sleep(500);
      expect((await asset())![1].src).toBe(first.src);

      // the menu's item, then the question: declined, nothing read
      const openMenu = async () => {
        const row = await page.evaluateHandle((s) => [...document.querySelectorAll<HTMLElement>('.list-row')].find((r) => r.title === s), first.src);
        await (row as any).click({ button: 'right' });
        await page.waitForSelector('[role=menuitem]');
        await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].find((b) => b.textContent?.startsWith('Refresh from'))!.click());
        await page.waitForSelector('.modal-foot .btn.primary', { timeout: 10_000 });
      };
      await openMenu();
      expect(await page.$eval('.modal-body p', (x) => x.textContent)).toContain(address);
      await page.click('.modal-foot .btn.ghost');
      await sleep(400);
      expect((await asset())![1].src).toBe(first.src);

      // said yes: read again, the new rows in a new file, the time moved on; one undo puts the old reading back
      await openMenu();
      await page.click('.modal-foot .btn.primary');
      await page.waitForFunction((src) => Object.values((window as any).__tramme.S.doc.peek().assets).some((a: any) => a.live && a.src !== src), { timeout: 20_000 }, first.src);
      const [, second] = (await asset())!;
      expect((await rows(second.src)).map((r: any) => r.visits)).toEqual([150, 90, 40]);
      expect(Date.parse(second.live.at)).toBeGreaterThanOrEqual(Date.parse(first.live.at));
      expect((await rows(first.src)).map((r: any) => r.visits)).toEqual([120, 80]);
      await page.evaluate(() => (window as any).__tramme.undo());
      expect(await page.evaluate((k) => (window as any).__tramme.S.doc.peek().assets[k], id)).toMatchObject({ src: first.src, live: { at: first.live.at } });

      // while an export waits or runs, the table is not read again: nothing asked, nothing changed
      await page.evaluate(() => { (window as any).__tramme.exportQueue.jobs.push({ id: 'held', status: 'waiting' }); });
      const row = await page.evaluateHandle((s) => [...document.querySelectorAll<HTMLElement>('.list-row')].find((r) => r.title === s), first.src);
      await (row as any).click({ button: 'right' });
      await page.waitForSelector('[role=menuitem]');
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].find((b) => b.textContent?.startsWith('Refresh from'))!.click());
      await sleep(600);
      expect(await page.$('.modal-foot .btn.primary')).toBeNull();
      expect((await asset())![1].src).toBe(first.src);
      await page.evaluate(() => { const q = (window as any).__tramme.exportQueue; q.jobs = q.jobs.filter((j: any) => j.id !== 'held'); });
    } finally { await p.close(); }
  }, 240_000);
});
