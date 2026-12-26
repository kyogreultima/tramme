// The command search (Ctrl+K, plan K18.2): a command found in French with its key and run from the list, an effect
// added to the chosen layer, a setting brought into view, the last choice first next time. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('the command search', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('finds and runs commands, effects and settings', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [{ op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'Carré', transform: { position: [640, 360] }, props: { size: [300, 200], fill: '#2EC4B6' } } }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' }]);
        T.select(['a']);
      });
      await sleep(300);
      const doc = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a; });
      const open = async () => { await page.keyboard.down('Control'); await page.keyboard.press('k'); await page.keyboard.up('Control'); await page.waitForSelector('.command-search input'); };
      const rows = () => page.$$eval('.command-row', (xs) => xs.map((x) => ({ id: (x as HTMLElement).dataset.found, text: x.textContent ?? '' })));

      // a command in French, with its key, run with Enter
      await open();
      await page.type('.command-search input', 'retourner vert');
      await sleep(150);
      const flip = (await rows())[0];
      expect(flip.id).toBe('command:flipV');
      await page.keyboard.press('Enter');
      await sleep(200);
      expect(await page.$('.command-search')).toBeNull();
      expect((await doc()).transform.scale).toEqual([1, -1]);

      // the key shown beside a command
      await open();
      await page.type('.command-search input', 'verrouiller');
      await sleep(150);
      expect((await rows()).find((r) => r.id === 'command:lock')?.text).toContain('Ctrl+Maj+K'); // the keys as a French keyboard names them (plan K20)
      await page.keyboard.press('Escape');
      await sleep(150);

      // an effect, found in English while the interface is in French, goes on the chosen layer
      await open();
      await page.type('.command-search input', 'blur');
      await sleep(150);
      const fx = (await rows()).find((r) => r.id?.startsWith('effect:fx.blur'));
      expect(fx).toBeTruthy();
      await page.click(`[data-found="${fx!.id}"]`);
      await sleep(400);
      expect(((await doc()).effects ?? []).map((e: { type: string }) => e.type)).toContain(fx!.id!.slice('effect:'.length));

      // a setting of the chosen layer brought into view in the inspector
      await open();
      await page.type('.command-search input', 'opacité');
      await sleep(150);
      expect((await rows())[0].id).toBe('setting:transform.opacity');
      await page.keyboard.press('Enter');
      await sleep(600);
      expect(await page.evaluate(() => { const el = document.activeElement as HTMLElement | null; return !!el?.closest('.prop'); })).toBe(true);

      // the last choice first when the search opens empty
      await open();
      expect((await rows())[0].id).toBe('setting:transform.opacity');
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
