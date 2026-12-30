// The person's taste, in the real editor (plan R9): a proposal kept and one refused are learnt on this device,
// shown in the settings' Taste pane, a word never to write added there, one entry forgotten, all erased.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('the person\'s taste', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('is learnt from proposals, shown, changed and erased in the settings', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 800 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ view: 'atelier', language: 'fr' })); localStorage.removeItem('tramme.taste'); });
      await p.open();
      // a title in a dark ink kept twice, a pink one refused, as the banner's buttons do
      for (const [color, accept] of [['#111111', true], ['#111111', true], ['#ff00ff', false]] as const) {
        await page.evaluate((c) => {
          const T = (window as any).__tramme, at = `/compositions/${T.S.compId.peek()}`, id = `t${Math.random().toString(36).slice(2, 7)}`;
          T.S.proposal.value = { id, label: 'Un titre', status: 'pending', ops: [
            { op: 'add', path: `${at}/layers/${id}`, value: { type: 'text', name: 'Titre', props: { text: 'Bonjour', color: c }, transform: { position: [640, 360] } } },
            { op: 'add', path: `${at}/order/-`, value: id },
          ] };
          T.S.showProposal.value = true;
        }, color);
        await page.waitForSelector('.banner.ai .btn.primary', { timeout: 20_000 });
        await page.click(accept ? '.banner.ai .btn.primary' : '.banner.ai .btn:not(.primary):not(.ghost)');
        await sleep(300);
      }
      const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('tramme.taste')!).person.map((e: any) => `${e.kind} ${e.value} ${e.kept}/${e.refused}`).sort());
      expect(kept).toEqual(['colour #111111 2/0', 'colour #ff00ff 0/1']);
      // the Taste pane
      await page.click('[data-tour="settings"]');
      await page.waitForFunction(() => [...document.querySelectorAll('button, a')].some((x) => x.textContent?.trim() === 'Goût'), { timeout: 20_000 });
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('button, a')].find((x) => x.textContent?.trim() === 'Goût')!.click());
      await page.waitForSelector('[data-taste-of="person"] [data-taste="colour"] .taste-chip', { timeout: 10_000 });
      expect(await page.$$eval('[data-taste-of="person"] [data-taste="colour"] .taste-chip', (xs) => xs.map((x) => `${x.querySelector('span')!.textContent}${x.classList.contains('refused') ? ' refused' : ''}`))).toEqual(['#ff00ff refused', '#111111']);
      // a word never to write, for every project
      await page.type('[data-taste-word="person"]', 'incroyable');
      await page.keyboard.press('Enter');
      await page.waitForSelector('[data-taste-of="person"] [data-taste="word"] .taste-chip', { timeout: 5000 });
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tramme.taste')!).person.some((e: any) => e.kind === 'word' && e.value === 'incroyable'))).toBe(true);
      // one entry forgotten, then everything erased
      await page.click('[data-taste-of="person"] [data-taste="colour"] .taste-chip button');
      await sleep(200);
      expect(await page.$$eval('[data-taste-of="person"] [data-taste="colour"] .taste-chip', (xs) => xs.length)).toBe(1);
      await page.click('[data-taste-erase="person"]');
      await sleep(200);
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tramme.taste')!))).toEqual({ person: [], projects: {} });
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 300_000);
});
