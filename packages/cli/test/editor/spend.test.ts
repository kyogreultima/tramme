// What a message and a paid generation usually take, said before (plan R5.1): from the project's own journal,
// in French. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the spending said before', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('says what a message and a sound usually take in this project', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 6 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr', confirmPaid: true })); });
      await p.open();
      await page.evaluate(() => {
        const id = (window as any).__tramme.S.project.peek().id, at = Date.now();
        const list = [
          ...[[20_000, 40_000], [30_000, 60_000], [40_000, 90_000]].map(([tokens, ms]) => ({ at, kind: 'turn', provider: 'claude', tokens, ms })),
          ...[6_000, 9_000, 12_000].map((ms) => ({ at, kind: 'sfx', provider: 'elevenlabs', count: 1, ms })),
        ];
        localStorage.setItem(`tramme.spend.${id}`, JSON.stringify(list));
      });
      await page.waitForSelector('.composer textarea', { timeout: 20_000 });
      await page.type('.composer textarea', 'Rends le titre plus lisible');
      await page.waitForSelector('[data-turn-estimate]', { timeout: 10_000 });
      expect(await page.$eval('[data-turn-estimate]', (x) => x.textContent)).toBe('Un message prend en général 30 k à 40 k jetons · 1 min à 2 min ici');
      // a command of the / menu runs no turn: no estimate
      await page.evaluate(() => { const el = document.querySelector<HTMLTextAreaElement>('.composer textarea')!; el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); });
      await page.type('.composer textarea', '/title');
      expect(await page.$('[data-turn-estimate]')).toBe(null);
      // a paid sound: the question says what the earlier ones took
      const asked = page.evaluate(async () => { const T = (window as any).__tramme, said: string[] = []; for await (const x of T.runTool('generate-sound', { kind: 'sfx', prompt: 'un whoosh court' })) if (x.type === 'error') said.push(x.message); return said; });
      await page.waitForFunction(() => /Les précédentes de ce projet ont pris/.test(document.body.innerText), { timeout: 20_000 });
      expect(await page.evaluate(() => document.body.innerText.includes('Les précédentes de ce projet ont pris 9 s à 12 s (3 faites).'))).toBe(true);
      await page.evaluate(() => { const b = [...document.querySelectorAll<HTMLElement>('button')].find((x) => /^(Annuler|Non|Plus tard)$/.test(x.textContent?.trim() ?? '')); b?.click(); });
      await asked;
    } finally { await p.close(); }
  }, 240_000);
});
