// Three variants of a layer, in the real editor (plan R6.2): the assistant's proposal of `<id>~v1..3` shows them side
// by side over the picture, and one press keeps one in the layer's place, the others left, one step of undo.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('three variants of a layer', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('shows them side by side and keeps one in the layer\'s place', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 6 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ view: 'atelier', language: 'fr' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, at = `/compositions/${T.S.compId.peek()}`;
        const text = (color: string, name: string) => ({ type: 'text', name, in: 0, out: 6, transform: { position: [640, 360] }, props: { text: 'Bonjour', size: 96, color, align: 'center' } });
        T.commit('setup', [{ op: 'add', path: `${at}/layers/title`, value: text('#ffffff', 'Titre') }, { op: 'add', path: `${at}/order/-`, value: 'title' }]);
        T.setTime(1);
        T.S.proposal.value = { id: 'pv', label: 'Trois variantes', status: 'pending', ops: [
          ...['#ffd166', '#06d6a0', '#ef476f'].flatMap((c, i) => [{ op: 'add', path: `${at}/layers/title~v${i + 1}`, value: text(c, `Titre ${i + 1}`) }, { op: 'add', path: `${at}/order/-`, value: `title~v${i + 1}` }]),
        ] };
        T.S.showProposal.value = true;
      });
      await page.waitForSelector('[data-variants] [data-variant]', { timeout: 20_000 });
      expect(await page.$$eval('[data-variants] [data-variant]', (els) => els.map((e) => e.getAttribute('data-variant')))).toEqual(['title~v1', 'title~v2', 'title~v3']);
      // side by side: three pictures in a row, each drawn
      await page.waitForFunction(() => document.querySelectorAll('[data-variants] .variant-pic img').length === 3, { timeout: 60_000 });
      const boxes = await page.$$eval('[data-variants] .variant-pic', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; }));
      expect(boxes[0][0]).toBeLessThan(boxes[1][0]); expect(boxes[1][0]).toBeLessThan(boxes[2][0]); expect(boxes[0][1]).toBe(boxes[2][1]);
      // the second kept: in the title's place, under its id and name; the others never enter the film
      await page.click('[data-keep-variant="title~v2"]');
      await sleep(300);
      const after = await page.evaluate(() => { const T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return { ids: Object.keys(c.layers), title: c.layers.title, status: T.S.proposal.peek()?.status }; });
      expect(after.ids).toEqual(['title']);
      expect(after.title).toMatchObject({ name: 'Titre', props: { color: '#06d6a0' } });
      expect(after.status).toBe('accepted');
      expect(await page.$('[data-variants]')).toBe(null);
      // one step of undo gives the title back
      await page.evaluate(() => (window as any).__tramme.undo());
      expect(await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.title.props.color; })).toBe('#ffffff');
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 300_000);
});
