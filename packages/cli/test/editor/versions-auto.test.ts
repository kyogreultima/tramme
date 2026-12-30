// The versions with their pictures, and the ones the editor keeps on its own (plan S8.1): before several layers are
// taken out, and before going back to a version (in place of asking), each a document one can come back to, the
// named ones drawn in the list. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
interface Index { versions: { file: string; label: string; auto?: boolean; thumb?: string }[] }

describe.skipIf(!CHROME)('versions kept on their own', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('keeps the film before a big change and before going back, and draws each version', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    const file = (path: string) => fetch(`${editor.url}/api/projects/${p.id}/files/${path}`, { headers: { origin: editor.url } });
    const until = async <T,>(read: () => Promise<T | null>, what: string): Promise<T> => {
      for (let i = 0; i < 80; i++) { const v = await read(); if (v) return v; await sleep(250); }
      throw new Error(`never: ${what}`);
    };
    const index = () => file('versions/index.json').then((r) => (r.ok ? r.json() as Promise<Index> : null));
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      // three squares, then the project's own picture (made after the first save)
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('Add squares', ['a', 'b', 'c'].flatMap((id, k) => [
          { op: 'add', path: `/compositions/${c}/layers/${id}`, value: { type: 'shape.rect', name: id, in: 0, out: 4, transform: { position: [300 + 300 * k, 360] }, props: { size: [200, 200], fill: '#2EC4B6' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: id },
        ]));
      });
      await until(() => file('thumbnail.webp').then((r) => r.ok || null), 'the project picture');

      // the three taken out at once: the film before it kept on its own, with the picture of the last save
      const deleted = await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        return T.commit('Delete', [...['a', 'b', 'c'].map((id) => ({ op: 'remove', path: `/compositions/${c}/layers/${id}` })), ...[2, 1, 0].map((k) => ({ op: 'remove', path: `/compositions/${c}/order/${k}` }))]);
      });
      expect(deleted).toBe(true);
      const before = await until(async () => (await index())?.versions.find((v) => v.auto) ?? null, 'the version before the change');
      expect(before.label).toContain('Before layers were taken out');
      expect(before.thumb).toBeTruthy();
      expect((await file(before.thumb!)).ok).toBe(true);
      const kept = await (await file(before.file)).json() as { root: string; compositions: Record<string, { layers: Record<string, unknown> }> };
      expect(Object.keys(kept.compositions[kept.root].layers)).toEqual(expect.arrayContaining(['a', 'b', 'c']));

      // a version named now: drawn in the list
      await page.click('[data-tour="versions"]');
      await page.waitForSelector('.versions-pop');
      await page.click('.versions-pop > .btn');
      await until(async () => (await index())?.versions.find((v) => !v.auto) ?? null, 'the named version');
      await page.waitForFunction(() => [...document.querySelectorAll('.versions-row:not([data-version-auto]) img.version-thumb')].some((i) => (i as HTMLImageElement).naturalWidth > 0), { timeout: 20_000 });
      expect(await page.$$eval('.versions-row[data-version-auto]', (els) => els.length)).toBe(1);
      await page.keyboard.press('Escape');

      // a change, then back to the named version: no question, what was on screen kept first
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('Add a red one', [
          { op: 'add', path: `/compositions/${c}/layers/red`, value: { type: 'shape.rect', name: 'Red', in: 0, out: 4, props: { size: [200, 200], fill: '#E71D36' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'red' },
        ]);
      });
      await page.click('[data-tour="versions"]');
      await page.waitForSelector('.versions-row:not([data-version-auto]) .btn');
      await Promise.all([page.waitForNavigation({ timeout: 30_000 }), page.click('.versions-row:not([data-version-auto]) .btn')]);
      await page.waitForFunction(() => !!(window as any).__tramme?.S.ready.peek(), { timeout: 30_000 });
      expect(await page.evaluate(() => { const T = (window as any).__tramme, d = T.S.doc.peek(); return 'red' in d.compositions[d.root].layers; })).toBe(false);
      const back = (await index())!.versions.find((v) => v.auto && v.label.includes('Before going back'));
      expect(back).toBeTruthy();
      const saved = await (await file(back!.file)).json() as { root: string; compositions: Record<string, { layers: Record<string, unknown> }> };
      expect('red' in saved.compositions[saved.root].layers).toBe(true);
    } finally {
      await p.close();
    }
  }, 240_000);
});
