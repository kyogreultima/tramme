// A change of kit from the gallery (plan F15.4), in the real editor: the kit is shown on the film before it is
// applied (the document untouched), applying it changes the film in one step, and one undo takes it back.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('a change of kit, previewed', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('shows the kit before it is applied, then applies it in one undo step', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      const accent = () => page.evaluate(() => (window as any).__tramme.S.doc.peek().tokens?.accent?.value ?? null);
      const before = await accent();
      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.left-head [role=tab]')].at(-1)?.click(); });
      await page.waitForSelector('.shelf-pick', { timeout: 20_000 });
      await page.type('.shelf-head input', 'Luxury');
      await page.waitForFunction(() => [...document.querySelectorAll('.shelf-name')].some((x) => x.textContent === 'Luxury'), { timeout: 20_000 });
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.shelf-pick')].find((x) => x.querySelector('.shelf-name')?.textContent === 'Luxury')!.click());
      // the preview: proposed, shown, the document as it was
      await page.waitForFunction(() => (window as any).__tramme.S.proposal.peek()?.status === 'pending', { timeout: 30_000 });
      expect(await accent()).toBe(before);
      await page.waitForSelector('.banner.ai .btn.primary', { timeout: 10_000 });
      // applied: the film takes the kit, one undo takes it back
      await page.click('.banner.ai .btn.primary');
      await page.waitForFunction(() => (window as any).__tramme.S.doc.peek().tokens?.accent?.value === '#C9A961', { timeout: 10_000 });
      await page.evaluate(() => (window as any).__tramme.undo());
      await page.waitForFunction((b) => ((window as any).__tramme.S.doc.peek().tokens?.accent?.value ?? null) === b, { timeout: 5000 }, before);
    } finally { await p.close(); }
  }, 240_000);
});
