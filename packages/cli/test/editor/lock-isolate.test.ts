// Locking, hiding and drawing alone (plan K9), with the mouse and the keys: the padlock in the layer list, Ctrl+Shift+K,
// a locked layer refusing deletion and its settings with a reason, Ctrl+Shift+H, S drawing the chosen layer alone, and
// everything unlocked from the menu. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('lock, hide, alone', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('locks, refuses, hides and isolates', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'Alpha', transform: { position: [300, 300] }, props: { size: [100, 100], fill: '#2EC4B6' } } },
          { op: 'add', path: `/compositions/${c}/layers/b`, value: { type: 'shape.rect', name: 'Beta', transform: { position: [900, 300] }, props: { size: [100, 100], fill: '#FF4F79' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'b' }]);
      });
      const layer = (id: string) => page.evaluate((id) => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers[id]; }, id);
      // the padlock in the list
      await page.waitForSelector('[data-layer="a"] .row-lock');
      await page.evaluate(() => document.querySelector<HTMLElement>('[data-layer="a"] .row-lock')!.click());
      expect((await layer('a')).locked).toBe(true);
      // chosen, its settings shown without changing, with the reason
      await page.evaluate(() => (window as any).__tramme.select(['a']));
      await page.waitForSelector('.inspector .locked-note');
      expect(await page.$eval('.inspector .locked-note', (x) => x.textContent)).toContain('Alpha is locked');
      expect(await page.$eval('.inspector .locked-fields', (x) => (x as HTMLFieldSetElement).disabled)).toBe(true);
      // deletion refused, with a reason
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.keyboard.press('Delete');
      await page.waitForFunction(() => document.body.textContent?.includes('unlock it first'), { timeout: 5_000 });
      expect(await layer('a')).toBeTruthy();
      // Ctrl+Shift+K unlocks it, Ctrl+Shift+H hides it and shows it again
      await page.keyboard.down('Control'); await page.keyboard.down('Shift'); await page.keyboard.press('KeyK'); await page.keyboard.up('Shift'); await page.keyboard.up('Control');
      expect((await layer('a')).locked ?? false).toBe(false);
      await page.keyboard.down('Control'); await page.keyboard.down('Shift'); await page.keyboard.press('KeyH'); await page.keyboard.up('Shift'); await page.keyboard.up('Control');
      expect((await layer('a')).visible).toBe(false);
      await page.evaluate(() => (window as any).__tramme.undo());
      expect((await layer('a')).visible ?? true).toBe(true);
      // S: Alpha drawn alone, the document untouched, S again: all of them
      await page.keyboard.press('KeyS');
      await page.waitForSelector('.isolated-hint');
      const drawn = () => page.evaluate(() => { const T = (window as any).__tramme, L = T.screenDoc.peek().compositions[T.S.compId.peek()].layers; return [L.a.visible !== false, L.b.visible !== false]; });
      expect(await drawn()).toEqual([true, false]);
      expect((await layer('b')).visible ?? true).toBe(true);
      await page.keyboard.press('KeyS');
      await sleep(100);
      expect(await drawn()).toEqual([true, true]);
      expect(await page.$('.isolated-hint')).toBeNull();
      // both locked, then all unlocked from the layer menu
      await page.evaluate(() => { const T = (window as any).__tramme; T.select(['a', 'b']); });
      await page.keyboard.down('Control'); await page.keyboard.down('Shift'); await page.keyboard.press('KeyK'); await page.keyboard.up('Shift'); await page.keyboard.up('Control');
      expect([(await layer('a')).locked, (await layer('b')).locked]).toEqual([true, true]);
      const row = await page.$('[data-layer="b"]');
      const box = (await row!.boundingBox())!;
      await page.mouse.click(box.x + 40, box.y + box.height / 2, { button: 'right' });
      await page.waitForFunction(() => [...document.querySelectorAll('.menu-item')].some((b) => b.textContent?.includes('Unlock all layers')), { timeout: 5_000 });
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.includes('Unlock all layers'))!).click());
      expect([(await layer('a')).locked ?? false, (await layer('b')).locked ?? false]).toEqual([false, false]);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
