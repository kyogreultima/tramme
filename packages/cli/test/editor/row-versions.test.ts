// A video per row in the editor (plan P8): a table chosen for the versions in the composition's inspector, the
// preview stepping through its rows, each row's values in the texts that read them. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('a video per row', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('previews each row of the versions table in the texts', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      const table = { format: 'tramme/table', columns: [{ key: 'name', type: 'string' }, { key: 'city', type: 'string' }], rows: [{ name: 'Ben', city: 'Lyon' }, { name: 'Chloé', city: 'Dakar' }, { name: 'Dan', city: 'Oslo' }] };
      expect((await fetch(`${editor.url}/api/projects/${p.id}/files/assets/data/clients.json`, { method: 'PUT', body: JSON.stringify(table), headers: { origin: editor.url } })).ok).toBe(true);
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/t`, value: { type: 'text', name: 'T', transform: { position: [300, 300] }, props: { text: 'Hello {{name}} from {{city}}', size: 48 } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 't' },
          { op: 'add', path: '/assets/clients', value: { type: 'json', src: 'assets/data/clients.json', name: 'Clients' } },
          { op: 'add', path: '/meta/variables', value: { name: { sample: 'Ada' }, city: { sample: 'Paris' } } },
        ]);
        T.select([]);
      });
      // the table chosen in the inspector's select
      await page.waitForSelector('[data-versions]', { timeout: 15_000 });
      await page.evaluate(() => { const T = (window as any).__tramme; T.commit('versions', [{ op: 'add', path: '/meta/versions', value: { data: 'clients' } }]); });
      await page.waitForSelector('[data-versions-step]', { timeout: 10_000 });
      const shown = () => page.evaluate(() => { const T = (window as any).__tramme, d = T.screenDoc.peek(); const v = d.meta.variables; return `${v.name?.value ?? v.name?.sample ?? v.name}/${v.city?.value ?? v.city?.sample ?? v.city}`; });
      expect(await shown()).toBe('Ada/Paris');
      await page.waitForFunction(() => document.querySelector('.versions .hint')?.textContent?.includes('3 rows'), { timeout: 10_000 });
      await page.click('[data-versions-step] button[title="Next row"]');
      await page.waitForFunction(() => document.querySelector('[data-versions-film]')?.textContent?.includes('Row 1 of 3: Ben'), { timeout: 10_000 });
      expect(await shown()).toBe('Ben/Lyon');
      await page.click('[data-versions-step] button[title="Previous row"]');
      await page.click('[data-versions-step] button[title="Previous row"]');
      await page.waitForFunction(() => document.querySelector('[data-versions-film]')?.textContent?.includes('Row 2 of 3: Chloé'), { timeout: 10_000 });
      expect(await shown()).toBe('Chloé/Dakar');
      // the film edited keeps its samples
      expect(await page.evaluate(() => (window as any).__tramme.S.doc.peek().meta.variables.name)).toEqual({ sample: 'Ada' });
      await page.click('[data-versions-film]');
      expect(await shown()).toBe('Ada/Paris');
      // every row checked: a row whose text runs out of the safe area named, and shown when picked (plan P8.2)
      const long = { ...table, rows: [...table.rows, { name: 'Bartholomew-Maximilian Featherstonehaugh the Third', city: 'Westminster-upon-Thames' }] };
      expect((await fetch(`${editor.url}/api/projects/${p.id}/files/assets/data/clients.json`, { method: 'PUT', body: JSON.stringify(long), headers: { origin: editor.url } })).ok).toBe(true);
      await page.evaluate(() => { const T = (window as any).__tramme, c = T.S.compId.peek(); T.commit('move', [{ op: 'replace', path: `/compositions/${c}/layers/t/transform/position`, value: [200, 300] }]); });
      await page.waitForFunction(() => document.querySelector('.versions .hint:last-child')?.textContent?.includes('4 rows'), { timeout: 10_000 });
      await page.click('[data-versions-check]');
      await page.waitForSelector('[data-versions-issues] li', { timeout: 30_000 });
      const listed = await page.$$eval('[data-versions-issues] li', (xs) => xs.map((x) => x.textContent ?? ''));
      expect(listed).toHaveLength(1);
      expect(listed[0]).toContain('Row 4 of 4: Bartholomew');
      await page.click('[data-versions-issues] li button');
      expect(await page.evaluate(() => (window as any).__tramme.screenDoc.peek().meta.variables.city.value)).toBe('Westminster-upon-Thames');
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);

  it('exports a file per row, named with its columns (plan P8.3)', async () => {
    const p = await openProject(editor.url, { width: 320, height: 180, duration: 1 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      const table = { format: 'tramme/table', columns: [{ key: 'name', type: 'string' }], rows: [{ name: 'Ben' }, { name: 'Chloé' }] };
      expect((await fetch(`${editor.url}/api/projects/${p.id}/files/assets/data/clients.json`, { method: 'PUT', body: JSON.stringify(table), headers: { origin: editor.url } })).ok).toBe(true);
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/t`, value: { type: 'text', name: 'T', transform: { position: [60, 90] }, props: { text: 'Hi {{name}}', size: 24 } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 't' },
          { op: 'add', path: '/assets/clients', value: { type: 'json', src: 'assets/data/clients.json', name: 'Clients' } },
          { op: 'add', path: '/meta/variables', value: { name: { sample: 'Ada' } } },
          { op: 'add', path: '/meta/versions', value: { data: 'clients' } },
        ]);
      });
      await page.waitForSelector('[data-versions-step]', { timeout: 15_000 });
      await page.waitForFunction(() => document.querySelector('.versions .hint:last-child')?.textContent?.includes('2 rows'), { timeout: 10_000 });
      // the export panel, a file per row, a pattern with the column
      await page.evaluate(() => { const b = [...document.querySelectorAll<HTMLElement>('button')].find((x) => (x.getAttribute('title') ?? x.textContent ?? '').trim() === 'Export' || x.textContent?.trim() === 'Export'); b?.click(); });
      await page.waitForSelector('.export-batch .field.select', { timeout: 15_000 });
      await page.click('.export-batch .field.select');
      await page.waitForFunction(() => [...document.querySelectorAll('[role=option]')].some((o) => o.textContent?.includes('Row of the versions table (2)')), { timeout: 10_000 });
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('[role=option]')].find((o) => o.textContent?.includes('Row of the versions table (2)'))!).click());
      await page.waitForSelector('.export-batch input.input', { timeout: 10_000 });
      await page.evaluate(() => { const i = document.querySelector<HTMLInputElement>('.export-batch input.input')!; i.focus(); i.select(); });
      await page.keyboard.type('offer-{name}');
      await page.keyboard.press('Tab');
      await page.waitForFunction(() => [...document.querySelectorAll('.export-batch-names li')].map((x) => x.textContent).join(',').includes('offer-Chloé'), { timeout: 10_000 });
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.export-batch .btn')].at(-1)!).click());
      await page.waitForFunction(() => (window as any).__tramme.exportQueue.jobs.filter((j: any) => j.status === 'done' || j.status === 'error').length >= 2, { timeout: 180_000 });
      const jobs = await page.evaluate(() => (window as any).__tramme.exportQueue.jobs.map((j: any) => ({ label: j.label, status: j.status, error: j.error ?? '', name: j.doc?.meta?.variables?.name?.value ?? null })));
      expect(jobs.map((j: any) => [j.label, j.name, j.status, j.error])).toEqual([['offer-Ben', 'Ben', 'done', ''], ['offer-Chloé', 'Chloé', 'done', '']]);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 300_000);
});
