// Animated marks from the gallery (plan F7): searched by name in the Layers tab, laid at the playhead in the
// project's accent, drawn in; one undo takes them back. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the marks in the gallery', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('lays a hand-drawn arrow at the playhead', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 8 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => (window as any).__tramme.setTime(2));
      await page.evaluate(() => { document.querySelector<HTMLElement>('[data-tour="left-tab-library"]')?.click(); });
      await page.waitForSelector('.shelf-pick', { timeout: 20_000 });
      await page.type('.shelf-head input', 'Hand-drawn arrow');
      await page.waitForFunction(() => [...document.querySelectorAll('.shelf-name')].some((x) => x.textContent === 'Hand-drawn arrow'), { timeout: 20_000 });
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.shelf-pick')].find((x) => x.querySelector('.shelf-name')?.textContent === 'Hand-drawn arrow')!.click());
      // applied at once, or proposed first: accepted
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.proposal.peek()?.status === 'pending' || Object.keys(T.S.doc.peek().compositions[T.S.compId.peek()].layers).some((k) => k.startsWith('mark-')); }, { timeout: 30_000 });
      if (await page.evaluate(() => (window as any).__tramme.S.proposal.peek()?.status === 'pending')) await page.click('.banner.ai .btn.primary');
      await page.waitForFunction(() => { const T = (window as any).__tramme; return Object.keys(T.S.doc.peek().compositions[T.S.compId.peek()].layers).some((k) => k.startsWith('mark-')); }, { timeout: 10_000 });
      const mark = await page.evaluate(() => { const T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; const k = Object.keys(c.layers).find((x) => x.startsWith('mark-'))!; const l = c.layers[k]; return { type: l.type, in: l.in, out: l.out, stroke: l.props.stroke, drawn: JSON.stringify(l).includes('"draw"') }; });
      expect(mark).toMatchObject({ type: 'shape.path', in: 2, out: 5, stroke: '@accent', drawn: true });
      await page.evaluate(() => (window as any).__tramme.undo());
      expect(await page.evaluate(() => { const T = (window as any).__tramme; return Object.keys(T.S.doc.peek().compositions[T.S.compId.peek()].layers).some((k) => k.startsWith('mark-')); })).toBe(false);
    } finally { await p.close(); }
  }, 240_000);
});
