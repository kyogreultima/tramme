// Caption styles in the inspector (plan F8): a style picked on a captions layer goes on that layer only, or on every
// captions layer of the film, in one change. Fonts from outside are refused here: the layers keep theirs. Contributors
// without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('caption styles in the inspector', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('lays a style on the chosen captions layer, then on all the film\'s', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      const home = new URL(editor.url).origin;
      await page.setRequestInterception(true);
      page.on('request', (r) => { if (r.url().startsWith(home) || r.url().startsWith('data:') || r.url().startsWith('blob:')) void r.continue(); else void r.abort(); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        const words = `data:application/json,${encodeURIComponent(JSON.stringify({ words: [{ w: 'Hello', s: 0.2, e: 0.6 }, { w: 'there', s: 0.6, e: 1.2 }] }))}`;
        T.commit('setup', [
          { op: 'add', path: '/assets/words', value: { type: 'json', name: 'Words', src: words } },
          { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'captions', name: 'A', transform: { position: [640, 500] }, props: { transcript: 'words', size: 60 } } },
          { op: 'add', path: `/compositions/${c}/layers/b`, value: { type: 'captions', name: 'B', transform: { position: [640, 200] }, props: { transcript: 'words', size: 40 } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'b' },
        ]);
        T.select(['a']);
      });
      const apply = async () => {
        await page.waitForFunction(() => (window as any).__tramme.S.proposal.peek()?.status === 'pending', { timeout: 30_000 });
        await page.waitForSelector('.banner.ai .btn.primary', { timeout: 10_000 });
        await page.click('.banner.ai .btn.primary');
        await page.waitForFunction(() => (window as any).__tramme.S.proposal.peek()?.status !== 'pending', { timeout: 10_000 });
      };
      const highlight = () => page.evaluate(() => { const T = (window as any).__tramme, l = T.S.doc.peek().compositions[T.S.compId.peek()].layers; return [l.a.props.highlight ?? null, l.b.props.highlight ?? null]; });
      await page.waitForSelector('.caption-style-layer', { timeout: 15_000 });
      // the first style (the spoken word in colour) on this layer only
      await page.click('.caption-style-layer');
      await apply();
      expect(await highlight()).toEqual(['color', null]);
      // another style, on every captions layer of the film
      await page.evaluate(() => { const T = (window as any).__tramme; T.select(['a']); });
      await page.waitForSelector('.caption-style-film', { timeout: 15_000 });
      const field = await page.$('#caption-style .field select, [data-section="caption-style"] select');
      if (field) await page.select('#caption-style .field select, [data-section="caption-style"] select', 'boxed-word');
      else {
        // the custom list: opened, the boxed word picked
        await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.caption-style-actions')].at(0)!.previousElementSibling!.querySelector('button') as HTMLElement).click());
        await page.waitForFunction(() => [...document.querySelectorAll('.menu-item')].some((b) => b.textContent?.trim() === 'Boxed word'), { timeout: 10_000 });
        await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.trim() === 'Boxed word')!).click());
      }
      await page.click('.caption-style-film');
      await apply();
      expect(await highlight()).toEqual(['box', 'box']);
      expect(p.errors.filter((e) => !/Failed to load resource|ERR_FAILED|net::/.test(e))).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
