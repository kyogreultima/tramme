// The transition packs in the real editor (plan G2.2): nothing of them is read when a project opens; the
// Library's Transitions tab reads the chosen ones, its button the others; the cut's menu sends there.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the transition packs', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('are read when the Library asks for them, not when a project opens', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      const read: string[] = [];
      page.on('request', (r) => { if (/\/plugins\/transitions[\w-]*\.js/.test(r.url())) read.push(r.url().replace(/^.*\/plugins\//, '').replace(/\?.*$/, '')); });
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), comp = T.S.doc.peek().compositions[c];
        const rect = (fill: string, t0: number, t1: number) => ({ type: 'shape.rect', in: t0, out: t1, transform: { position: [comp.width / 2, comp.height / 2] }, props: { size: [comp.width, comp.height], fill } });
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/one`, value: rect('#2EC4B6', 0, 2) }, { op: 'add', path: `/compositions/${c}/layers/two`, value: rect('#FF4F79', 2, 4) },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'one' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'two' },
        ]);
      });
      await new Promise((r) => setTimeout(r, 2500));
      expect(read).toEqual([]);
      // the cut's menu sends to the Library's Transitions tab, which reads the chosen ones
      const clip = await page.waitForSelector('.timeline [data-layer="two"]', { timeout: 10_000 });
      const b = (await clip!.boundingBox())!;
      await page.mouse.click(b.x + b.width * 0.6, b.y + b.height / 2, { button: 'right' });
      const pick = async (label: string) => {
        await page.waitForFunction((l) => [...document.querySelectorAll('.menu .menu-item')].some((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === l), { timeout: 10_000 }, label);
        await page.evaluate((l) => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === l)!.click(), label);
      };
      await pick('Transition from the shot before…');
      await pick('More transitions in the Library…');
      await page.waitForFunction(() => [...document.querySelectorAll('.shelf-name')].some((x) => x.textContent === 'Cube'), { timeout: 30_000 });
      // its code read for its card, then by the sandbox that runs it: the one pack, nothing else
      expect([...new Set(read)]).toEqual(['transitions.js']);
      expect(await page.evaluate(() => (window as any).__tramme.S.selection.peek())).toEqual(['two']);
      // the others, by the tab's button
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.shelf-mine-bar .btn')].find((x) => /More transitions/.test(x.textContent ?? ''))!.click());
      await page.waitForFunction(() => (window as any).__tramme.S.registry.peek().hasEffect('glt.Bounce'), { timeout: 30_000 });
      expect([...new Set(read)].sort()).toEqual(['transitions-all-1.js', 'transitions-all-2.js', 'transitions.js']);
      // the Cube tile puts the cube on the chosen clip
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.shelf-pick')].find((x) => x.querySelector('.shelf-name')?.textContent === 'Cube')!.click());
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.two.effects?.[0]?.type === 'glt.Cube'; }, { timeout: 10_000 });
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 240_000);
});
