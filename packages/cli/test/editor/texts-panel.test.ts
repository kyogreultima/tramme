// The Texts panel (plan I15): every text of the film listed; a name replaced in a title, a chart and a component's
// parameter in one gesture, undone in one. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the Texts panel', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('replaces a name everywhere in one gesture, and undoes it in one', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        const ok = T.commit('setup', [
          { op: 'add', path: '/compositions/card', value: { name: 'card', width: 400, height: 200, fps: 30, duration: 2, order: ['n'], layers: { n: { type: 'text', props: { text: 'Kofi', size: 40 } } }, params: { who: { type: 'string', targets: ['n.text'], default: 'Kofi' } } } },
          { op: 'add', path: `/compositions/${c}/layers/title`, value: { type: 'text', name: 'Title', transform: { position: [200, 300] }, props: { text: 'Meet Kofi', size: 64 } } },
          { op: 'add', path: `/compositions/${c}/layers/card`, value: { type: 'comp', name: 'Card', in: 1, transform: { position: [640, 500] }, props: { comp: 'card' }, params: { who: 'Kofi Mensah' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'title' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'card' },
        ]);
        if (!ok) throw new Error('setup refused');
      });
      // the panel's tab
      await page.waitForSelector('.left-head [role="tablist"]', { timeout: 15_000 });
      await page.evaluate(() => ([...document.querySelectorAll('.left-head [role="tablist"] button, .left-head [role="tablist"] [role="tab"]')].find((b) => (b.getAttribute('title') ?? b.textContent ?? '').includes('Texts')) as HTMLElement).click());
      await page.waitForSelector('.texts-panel .text-row', { timeout: 15_000 });
      const texts = () => page.evaluate(() => [...document.querySelectorAll('.texts-panel .text-edit')].map((x) => (x as HTMLTextAreaElement).value));
      expect(await texts()).toEqual(expect.arrayContaining(['Kofi', 'Meet Kofi', 'Kofi Mensah']));
      await page.type('.texts-panel .texts-find:nth-of-type(1) .texts-input', 'Kofi');
      await page.type('.texts-panel .texts-find:nth-of-type(2) .texts-input', 'Kwame');
      await page.evaluate(() => ([...document.querySelectorAll('.texts-panel button')].find((b) => b.textContent?.includes('Replace all')) as HTMLElement).click());
      const doc = () => page.evaluate(() => { const T = (window as any).__tramme, d = T.S.doc.peek(), c = d.compositions[T.S.compId.peek()]; return [c.layers.title.props.text, c.layers.card.params.who, d.compositions.card.params.who.default, d.compositions.card.layers.n.props.text]; });
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.title.props.text === 'Meet Kwame'; }, { timeout: 10_000 });
      expect(await doc()).toEqual(['Meet Kwame', 'Kwame Mensah', 'Kwame', 'Kwame']);
      await page.evaluate(() => (window as any).__tramme.undo());
      expect(await doc()).toEqual(['Meet Kofi', 'Kofi Mensah', 'Kofi', 'Kofi']);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
