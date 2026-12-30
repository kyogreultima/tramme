// The formats of a film in the editor (plan S5.3): made from the top bar in one step, each listed with what goes past its
// frame, opened from the list; a text changed in one changes in the others and one undo takes it back everywhere; the
// export offers a file per format. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the formats of a film', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('makes formats, opens one, keeps their texts the same and exports each', async () => {
    const p = await openProject(editor.url, { width: 1920, height: 1080, duration: 3 });
    try {
      const { page } = p;
      await page.evaluate(() => {
        localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), language: 'en' }));
        const T = (window as any).__tramme, root = T.S.doc.peek().root;
        T.commit('a title', [
          { op: 'add', path: `/compositions/${root}/layers/title`, value: { type: 'text', name: 'Title', transform: { position: [960, 480] }, props: { text: 'Hello there', size: 96, align: 'center' } } },
          { op: 'add', path: `/compositions/${root}/order/-`, value: 'title' },
        ]);
      });
      const root = await page.evaluate(() => (window as any).__tramme.S.doc.peek().root as string);

      // two formats made in one step
      await page.click('[data-formats]');
      await page.waitForSelector('[data-format-shape="9:16"]');
      await page.click('[data-format-shape="9:16"]');
      await page.click('[data-format-shape="1:1"]');
      await page.click('[data-make-formats]');
      await page.waitForFunction(() => document.querySelectorAll('[data-format-comp]').length === 3, { timeout: 20_000 });
      const comps = await page.$$eval('[data-format-comp]', (l) => l.map((x) => (x as HTMLElement).dataset.formatComp!));
      expect(comps[0]).toBe(root);
      const doc = await page.evaluate(() => (window as any).__tramme.S.doc.peek());
      expect(comps.slice(1).map((id) => [doc.compositions[id].width, doc.compositions[id].height, doc.compositions[id].linked])).toEqual([[1080, 1920, root], [1080, 1080, root]]);
      // each one says whether anything goes past its frame
      await page.waitForFunction(() => [...document.querySelectorAll('[data-format-issues]')].every((x) => (x as HTMLElement).dataset.formatIssues !== ''), { timeout: 30_000 });
      expect(await page.$$eval('[data-format-comp] .formats-said', (l) => l.map((x) => x.textContent))).toEqual(['Nothing goes past the frame', 'Nothing goes past the frame', 'Nothing goes past the frame']);
      expect(await page.evaluate(() => document.querySelector('[data-make-formats]') && !document.querySelector('[data-format-shape="9:16"]'))).toBe(true);

      // opened from the list
      await page.click(`[data-format-comp="${comps[1]}"]`);
      await page.waitForFunction((id) => (window as any).__tramme.S.compId.value === id, { timeout: 10_000 }, comps[1]);
      await page.keyboard.press('Escape');

      // a text changed in the vertical format: changed in all three, its place the vertical one's alone; one undo takes it back
      const placeBefore = doc.compositions[comps[2]].layers.title.transform.position;
      await page.evaluate((id) => {
        const T = (window as any).__tramme;
        T.commit('text', [
          { op: 'replace', path: `/compositions/${id}/layers/title/props/text`, value: 'Bonjour' },
          { op: 'replace', path: `/compositions/${id}/layers/title/transform/position`, value: [300, 500] },
        ]);
      }, comps[1]);
      const after = await page.evaluate(() => (window as any).__tramme.S.doc.peek());
      expect(comps.map((id) => after.compositions[id].layers.title.props.text)).toEqual(['Bonjour', 'Bonjour', 'Bonjour']);
      expect(after.compositions[comps[1]].layers.title.transform.position).toEqual([300, 500]);
      expect(after.compositions[comps[2]].layers.title.transform.position).toEqual(placeBefore);
      expect(after.compositions[root].layers.title.transform.position).toEqual([960, 480]);
      await page.evaluate(() => (window as any).__tramme.undo());
      const undone = await page.evaluate(() => (window as any).__tramme.S.doc.peek());
      expect(comps.map((id) => undone.compositions[id].layers.title.props.text)).toEqual(['Hello there', 'Hello there', 'Hello there']);

      // the export makes a file per format
      await page.click('[data-tour="export"]');
      await page.waitForSelector('.export-batch [role=combobox]', { timeout: 20_000 });
      await page.click('.export-batch [role=combobox]');
      await page.waitForSelector('.menu-item');
      const offered = await page.$$eval('.menu-item', (l) => l.map((x) => x.textContent?.trim()));
      expect(offered).toContain('Format of the film (3)');
      expect(p.errors).toEqual([]);
    } finally {
      await p.close();
    }
  }, 240_000);
});
