// The history panel (plan L15): the gestures of the session listed, the assistant's grouped, going back to one,
// comparing it with now and keeping it as a version. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('the history panel', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('lists the gestures, goes back to one, compares and keeps it', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('Add a square', [
          { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', in: 0, out: 4, props: { size: [300, 300], fill: '#2EC4B6' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' },
        ]);
        T.commit('Paint it red', [{ op: 'replace', path: `/compositions/${c}/layers/a/props/fill`, value: '#E71D36' }], 'ai:msg1');
        T.commit('Make it bigger', [{ op: 'replace', path: `/compositions/${c}/layers/a/props/size`, value: [500, 500] }], 'ai:msg1');
      });
      await sleep(300);
      await page.click('[data-history]');
      await page.waitForSelector('.history-pop');
      const rows = await page.$$eval('.history-rows > *', (els) => els.map((e) => e.classList.contains('history-group') ? '#group' : (e.querySelector('.history-go span')?.textContent ?? '')));
      expect(rows).toEqual(['Opened', 'Add a square', '#group', 'Paint it red', 'Make it bigger']);
      expect(await page.$eval('.history-row.here', (e) => e.getAttribute('data-history-row'))).toBe('3');

      // back to the first gesture: the later two are undone, still listed
      await page.click('[data-history-row="1"] .history-go');
      await sleep(200);
      expect(await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.props.fill; })).toBe('#2EC4B6');
      expect(await page.$$eval('.history-row.undone', (els) => els.length)).toBe(2);

      // compared with now
      await page.click('[data-history-row="3"] [data-compare]');
      await page.waitForSelector('[data-history-compare] img', { timeout: 20_000 });
      expect(await page.$$eval('[data-history-compare] img', (els) => els.length)).toBe(2);

      // kept as a version: the version file is the document as it was then
      await page.click('[data-history-row="3"] [data-keep]');
      let index: { versions: { file: string; label: string }[] } | null = null;
      for (let i = 0; i < 40 && !index; i++) {
        await sleep(150);
        const r = await fetch(`${editor.url}/api/projects/${p.id}/files/versions/index.json`, { headers: { origin: editor.url } });
        if (r.ok) index = await r.json() as typeof index;
      }
      expect(index!.versions[0].label).toContain('Make it bigger');
      const kept = await (await fetch(`${editor.url}/api/projects/${p.id}/files/${index!.versions[0].file}`, { headers: { origin: editor.url } })).json() as { root: string; compositions: Record<string, { layers: Record<string, { props: { size: number[] } }> }> };
      expect(Object.values(kept.compositions).some((c) => c.layers.a?.props.size[0] === 500)).toBe(true);

      // forward again to the end
      await page.click('[data-history-row="3"] .history-go');
      await sleep(200);
      expect(await page.$$eval('.history-row.undone', (els) => els.length)).toBe(0);
    } finally { await p.close(); }
  }, 120_000);
});
