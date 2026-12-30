// A table brought into the editor (plan P1): an .xlsx picked, cells pasted from a spreadsheet, a CSV read from a
// link, each shown in a preview first where its reading can be changed, then kept as its original and one JSON
// file of typed columns. Contributors without Chrome skip it.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const FIXTURES = path.resolve(import.meta.dirname, '../../../project/test/fixtures/tables');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('a table brought into the editor', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('previews, then brings in a spreadsheet, pasted cells and a linked CSV', async () => {
    const p = await openProject(editor.url, { width: 320, height: 180, duration: 2 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      const assets = () => page.evaluate(() => (window as any).__tramme.S.doc.peek().assets as Record<string, { type: string; src: string; name: string }>);
      const json = async (src: string) => (await fetch(`${editor.url}/api/projects/${p.id}/files/${src}`)).json();
      const types = () => page.$$eval('[data-table-preview] th small', (xs) => xs.map((x) => (x as HTMLElement).dataset.type));

      // an .xlsx picked: the preview names its columns with their types
      // the media panel's import (the assistant's attachment input comes first in the page)
      await page.click('[data-tour="left-tab-assets"]');
      const input = await page.waitForSelector('input[type=file][accept*=".xlsx"]', { timeout: 10_000 });
      await input!.uploadFile(path.join(FIXTURES, 'lo-fr.xlsx'));
      await page.waitForSelector('[data-table-import]', { timeout: 20_000 });
      expect(await types()).toEqual(['string', 'number', 'number', 'date', 'bool', 'number', 'string']);
      await page.click('[data-table-import-go]');
      await page.waitForFunction(() => Object.values((window as any).__tramme.S.doc.peek().assets).some((a: any) => a.src === 'assets/data/lo-fr.json'), { timeout: 20_000 });
      const xlsx = await json('assets/data/lo-fr.json');
      expect(xlsx.source).toBe('assets/data/lo-fr.xlsx');
      expect(xlsx.rows[1]).toEqual({ Région: 'Provence-Alpes-Côte d’Azur', Ventes: 98765.4, Part: 8.7, Date: '2024-03-15', 'Objectif atteint': false, Prix: 7.5, Note: 'Hausse "nette"' });
      expect((await fetch(`${editor.url}/api/projects/${p.id}/files/assets/data/lo-fr.xlsx`)).ok).toBe(true);

      // cells pasted from a spreadsheet: the preview, its first row unticked, then brought in as numbers only
      await page.waitForFunction(() => !document.querySelector('[data-table-import]'));
      await page.evaluate(() => {
        const dt = new DataTransfer();
        dt.setData('text/plain', '1\t2,5\n3\t4,25\n');
        document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
      });
      await page.waitForSelector('[data-table-import]', { timeout: 10_000 });
      expect(await page.$$eval('[data-table-preview] tbody td', (xs) => xs.map((x) => x.textContent))).toEqual(['1', '2.5', '3', '4.25']);
      await page.click('[data-table-import-go]');
      await page.waitForFunction(() => Object.values((window as any).__tramme.S.doc.peek().assets).some((a: any) => /pasted-cells\.json$/.test(a.src)), { timeout: 20_000 });

      // a CSV read from a link (here a file of the project, served by the editor)
      const csv = readFileSync(path.join(FIXTURES, 'excel-fr.csv'));
      expect((await fetch(`${editor.url}/api/projects/${p.id}/files/assets/ventes.csv`, { method: 'PUT', body: csv, headers: { origin: editor.url } })).ok).toBe(true);
      await page.waitForFunction(() => !document.querySelector('[data-table-import]'));
      await page.click('[data-table-from-link]');
      await page.type('[data-table-link]', `${editor.url}/api/projects/${p.id}/files/assets/ventes.csv`);
      await page.click('[data-table-link-go]');
      await page.waitForSelector('[data-table-import]', { timeout: 10_000 });
      expect(await types()).toEqual(['string', 'number', 'number', 'number', 'date', 'bool']);
      // the reading changed in the preview: decimals read with a point, the prices are no numbers any more
      const decimal = async (label: string) => {
        await page.click('[data-table-import] button[role=combobox][title="Decimal mark"]');
        await page.waitForSelector('[role=listbox] [role=option]');
        await page.evaluate((l) => [...document.querySelectorAll<HTMLElement>('[role=listbox] [role=option]')].find((o) => o.textContent?.startsWith(l))!.click(), label);
        await sleep(200);
      };
      await decimal('Point');
      expect((await types())[2]).toBe('string');
      await decimal('Comma');
      await page.click('[data-table-import-go]');
      await page.waitForFunction(() => Object.values((window as any).__tramme.S.doc.peek().assets).some((a: any) => a.src === 'assets/data/ventes.json'), { timeout: 20_000 });
      const linked = await json('assets/data/ventes.json');
      expect(linked.rows.map((r: Record<string, unknown>) => r['Prix unitaire'])).toEqual([4.5, 12.9, 1.05, 23]);
      expect(Object.values(await assets()).filter((a) => a.type === 'json')).toHaveLength(3);
    } finally { await p.close(); }
  }, 240_000);
});
