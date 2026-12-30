// A proposal seen before it is accepted (plan R3): its changes layer by layer with pictures before and after, one
// kept and one left, the curtain over the picture, the passage played in a loop. In French.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('a proposal part by part', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('keeps one change, leaves the other, shows the curtain and loops the passage', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 8 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, id = T.S.compId.peek(), at = `/compositions/${id}`;
        T.commit('setup', [
          { op: 'add', path: `${at}/layers/a`, value: { type: 'text', name: 'Titre', in: 1, out: 4, transform: { position: [640, 300] }, props: { text: 'Bonjour', size: 80, color: '#ffffff', align: 'center' } } },
          { op: 'add', path: `${at}/order/-`, value: 'a' },
        ]);
        T.S.proposal.value = { id: 'p1', label: 'Deux changements', status: 'pending', ops: [
          { op: 'replace', path: `${at}/layers/a/props/text`, value: 'Salut' },
          { op: 'add', path: `${at}/layers/b`, value: { type: 'text', name: 'Sous-titre', in: 2, out: 5, transform: { position: [640, 420] }, props: { text: 'Le nouveau', size: 48, color: '#ffffff', align: 'center' } } },
          { op: 'add', path: `${at}/order/-`, value: 'b' },
        ] };
        T.S.showProposal.value = true;
      });
      await page.waitForSelector('[data-proposal-details]', { timeout: 20_000 });
      expect(await page.$eval('[data-proposal-details]', (x) => x.textContent)).toBe('2 changements');
      // the passage touched, in a loop: from the first change's start to the last one's end
      await page.click('[data-proposal-loop]');
      expect(await page.evaluate(() => { const T = (window as any).__tramme; return { range: T.S.loopRange.peek(), playing: T.S.playing.peek() }; })).toEqual({ range: [1, 5], playing: true });
      await page.click('[data-proposal-loop]');
      expect(await page.evaluate(() => (window as any).__tramme.S.loopRange.peek())).toBe(null);
      // the curtain over the picture
      await page.click('[data-proposal-curtain]');
      await page.waitForSelector('[data-proposal-curtain-view] img', { timeout: 30_000 });
      expect(await page.$$eval('[data-proposal-curtain-view] .curtain-tag', (xs) => xs.map((x) => x.textContent))).toEqual(['Maintenant', 'Proposé']);
      // the changes, each with its pictures
      await page.click('[data-proposal-details]');
      await page.waitForSelector('[data-proposal-parts] .part', { timeout: 10_000 });
      expect(await page.$$eval('[data-proposal-parts] .part', (xs) => xs.map((x) => `${x.getAttribute('data-part')}:${x.querySelector('.part-name')!.textContent}`))).toEqual(['a:Titre modifié', 'b:Sous-titre ajouté']);
      await page.waitForFunction(() => document.querySelectorAll('[data-proposal-parts] .part-pics img').length === 4, { timeout: 30_000 });
      // the new subtitle kept on its own: one step, the proposal still open for the title
      await page.evaluate(() => document.querySelector<HTMLElement>('[data-part="b"] [data-part-take]')!.click());
      const mid = await page.evaluate(() => { const T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return { b: !!c.layers.b, a: c.layers.a.props.text, status: T.S.proposal.peek().status }; });
      expect(mid).toEqual({ b: true, a: 'Bonjour', status: 'pending' });
      await page.waitForFunction(() => document.querySelector('[data-proposal-details]')?.textContent === '1 changement', { timeout: 10_000 });
      // the title left: nothing open, the proposal counted accepted (a part was kept)
      await page.evaluate(() => document.querySelector<HTMLElement>('[data-part="a"] [data-part-leave]')!.click());
      const end = await page.evaluate(() => { const T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return { a: c.layers.a.props.text, status: T.S.proposal.peek().status }; });
      expect(end).toEqual({ a: 'Bonjour', status: 'accepted' });
      expect(await page.$('[data-proposal-curtain-view]')).toBe(null);
      // one undo takes the subtitle back
      await page.evaluate(() => (window as any).__tramme.undo());
      expect(await page.evaluate(() => { const T = (window as any).__tramme; return !!T.S.doc.peek().compositions[T.S.compId.peek()].layers.b; })).toBe(false);
    } finally { await p.close(); }
  }, 240_000);
});
