// Plain commands in the real editor (plan R12): typed in the box with no assistant connected, "fond bleu nuit" and
// "titre au centre" are done at once, each one step of undo, a line saying so; a request the rules do not read
// waits for an assistant as before. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('plain commands without a model', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('does what the rules read at once, from the box', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 800 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ view: 'atelier', language: 'fr' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [{ op: 'add', path: `/compositions/${c}/layers/title`, value: { type: 'text', name: 'Titre', transform: { position: [200, 600] }, props: { text: 'Mon film', size: 64, color: '#ffffff' } } }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'title' }]);
      });
      expect(await page.evaluate(() => (window as any).__tramme.aiRoute.peek())).toBe(null);
      const say = async (text: string) => {
        await page.click('.composer textarea');
        await page.keyboard.type(text);
        await page.keyboard.press('Enter');
        await sleep(400);
      };
      const comp = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()]; });
      await page.waitForSelector('.composer textarea', { timeout: 20_000 });
      await say('fond bleu nuit');
      expect((await comp()).background).toBe('#0b1a3a');
      await say('titre au centre');
      expect((await comp()).layers.title.transform.position).toEqual([640, 400]);
      const lines = await page.evaluate(() => (window as any).__tramme.chat.peek().map((it: any) => `${it.role}: ${it.text}`));
      expect(lines.slice(-4)).toEqual(['user: fond bleu nuit', 'assistant: C’est fait tout de suite, sans l’assistant. Ctrl+Z l’annule.', 'user: titre au centre', 'assistant: C’est fait tout de suite, sans l’assistant. Ctrl+Z l’annule.']);
      // one step of undo each
      await page.evaluate(() => (window as any).__tramme.undo());
      expect((await comp()).layers.title.transform.position).toEqual([200, 600]);
      expect((await comp()).background).toBe('#0b1a3a');
      // what the rules do not read stays in the box, waiting for an assistant
      await say('fais une pub de quinze secondes');
      expect(await page.$eval('.composer textarea', (x) => (x as HTMLTextAreaElement).value)).toBe('fais une pub de quinze secondes');
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 300_000);
});
