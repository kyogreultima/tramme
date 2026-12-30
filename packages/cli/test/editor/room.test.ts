// Little room left (plan S13.4): a file that will not fit is said before it is sent, with what the project can let go
// of; once something is let go and the file fits, it goes; given up, it never goes. The room is set here as the
// browser's quota would give it. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('little room left', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('asks before a file that will not fit, and frees room with one press', async () => {
    const p = await openProject(editor.url);
    try {
      const { page } = p;
      const url = editor.url, headers = { origin: url };
      // an export kept in the project, 8 MB
      const put = await fetch(`${url}/api/projects/${p.id}/files/renders/old.webm`, { method: 'PUT', headers, body: new Uint8Array(8 * 1024 * 1024) });
      expect(put.ok).toBe(true);
      await page.evaluate(() => (window as any).__tramme.setPrefs({ language: 'en' }));
      await p.open();
      // the room as the browser's quota would say it: 52 MB, 70 once the export is gone
      await page.evaluate((id) => {
        const T = (window as any).__tramme;
        T.setRoomSource(async () => ((await T.api.info(id)).files.some((f: { path: string }) => f.path === 'renders/old.webm') ? 52e6 : 70e6));
      }, p.id);
      // a 5 MB file: with the 50 MB kept free it does not fit in 52
      await page.evaluate(() => { (window as any).__write = (window as any).__tramme.api.writeAny((window as any).__tramme.S.project.peek().id, 'assets/big.wav', new Blob([new Uint8Array(5 * 1024 * 1024)])).then(() => 'written', (e: Error) => e.message); });
      await page.waitForSelector('[data-room] [data-free="renders"] button');
      expect(await page.$eval('[data-room-go]', (b) => (b as HTMLButtonElement).disabled)).toBe(true);
      expect(await page.$$eval('[data-room] [data-free]', (rows) => rows.map((r) => r.getAttribute('data-free')))).toEqual(['renders', 'trash']);
      await page.click('[data-room] [data-free="renders"] button');
      await page.waitForFunction(() => !(document.querySelector('[data-room-go]') as HTMLButtonElement)?.disabled, { timeout: 10_000 });
      await page.click('[data-room-go]');
      expect(await page.evaluate(() => (window as any).__write)).toBe('written');
      const files = (await (await fetch(`${url}/api/projects/${p.id}`)).json() as { files: { path: string }[] }).files.map((f) => f.path);
      expect(files).toContain('assets/big.wav');
      expect(files).not.toContain('renders/old.webm');

      // no room at all: given up, nothing sent
      await page.evaluate(() => (window as any).__tramme.setRoomSource(async () => 0));
      await page.evaluate(() => { (window as any).__write = (window as any).__tramme.api.writeAny((window as any).__tramme.S.project.peek().id, 'assets/bigger.wav', new Blob([new Uint8Array(5 * 1024 * 1024)])).then(() => 'written', (e: Error) => e.message); });
      await page.waitForSelector('[data-room]');
      await page.evaluate(() => [...document.querySelectorAll<HTMLButtonElement>('[data-room] .modal-foot button')].find((b) => b.textContent?.includes('Give the file up'))!.click());
      expect(await page.evaluate(() => (window as any).__write)).toContain('was not added');
      const after = (await (await fetch(`${url}/api/projects/${p.id}`)).json() as { files: { path: string }[] }).files.map((f) => f.path);
      expect(after).not.toContain('assets/bigger.wav');
    } finally {
      await p.close();
    }
  }, 180_000);
});
