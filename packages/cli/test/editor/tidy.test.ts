// Keeping a project tidy (plan L9.1): a colour label from the layer's menu shown as a band in the list and the timeline,
// a note written on a layer, and the discreet layers hidden at once. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('tidy layers', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('labels, notes and hides discreet layers', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 8 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), L = `/compositions/${c}/layers`;
        T.commit('setup', [
          { op: 'add', path: `${L}/a`, value: { type: 'shape.rect', name: 'A', props: { size: [100, 100], fill: '#2EC4B6' } } },
          { op: 'add', path: `${L}/b`, value: { type: 'shape.rect', name: 'B', transform: { position: [300, 300] }, props: { size: [100, 100], fill: '#F59E0B' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'b' },
        ]);
      });
      await sleep(300);
      const layers = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers; });
      const menuPick = async (label: string) => { await page.waitForSelector('.menu-item'); await page.evaluate((l) => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.trim().startsWith(l))!).click(), label); await sleep(250); };
      // a colour from the list's menu: a band in the list and on the timeline's row
      await page.click('.tree-row[data-layer="a"]', { button: 'right' });
      await menuPick('Colour label');
      await menuPick('Green');
      expect((await layers()).a.color).toBe('#22C55E');
      expect(await page.$('.tree-row.labelled[data-layer="a"]')).not.toBeNull();
      expect(await page.$('.tl-name.labelled[data-row="a"]')).not.toBeNull();
      // a note
      await page.click('.tree-row[data-layer="a"]', { button: 'right' });
      await menuPick('Note');
      await page.waitForSelector('.layer-note textarea');
      await page.type('.layer-note textarea', 'Check the timing');
      await page.keyboard.down('Control'); await page.keyboard.press('Enter'); await page.keyboard.up('Control');
      await sleep(250);
      expect((await layers()).a.note).toBe('Check the timing');
      expect(await page.$('.tree-row[data-layer="a"] .layer-note-mark')).not.toBeNull();
      // B discreet, then the discreet layers hidden from the list and the timeline
      await page.click('.tree-row[data-layer="b"]', { button: 'right' });
      await menuPick('Discreet layer');
      expect((await layers()).b.shy).toBe(true);
      await page.click('.tree .shy-btn');
      await sleep(250);
      expect(await page.$('.tree-row[data-layer="b"]')).toBeNull();
      expect(await page.$('.tl-name[data-row="b"]')).toBeNull();
      expect(await page.$('.tree-row[data-layer="a"]')).not.toBeNull();
      await page.click('.tree .shy-btn');
      await sleep(250);
      expect(await page.$('.tree-row[data-layer="b"]')).not.toBeNull();
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);

  it('filters the list, renames in series and sorts by start (plan L9.2)', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 8 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), L = `/compositions/${c}/layers`;
        T.commit('setup', [
          { op: 'add', path: `${L}/a`, value: { type: 'shape.rect', name: 'A', in: 3, transform: { opacity: { $k: [{ t: 3, v: 0 }, { t: 4, v: 1 }] } }, props: { size: [100, 100], fill: '#2EC4B6' } } },
          { op: 'add', path: `${L}/b`, value: { type: 'text', name: 'B', in: 1, props: { text: 'Hello' } } },
          { op: 'add', path: `${L}/c`, value: { type: 'shape.rect', name: 'C', in: 2, props: { size: [100, 100], fill: '#F59E0B' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'b' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'c' },
        ]);
      });
      await sleep(300);
      const rows = () => page.$$eval('.tree-row', (xs) => xs.map((x) => (x as HTMLElement).dataset.layer));
      const menuPick = async (label: string) => { await page.waitForSelector('.menu-item'); await page.evaluate((l) => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.trim().startsWith(l))!).click(), label); await sleep(250); };
      await page.click('.layer-filter'); await menuPick('Animated');
      expect(await rows()).toEqual(['a']);
      await page.click('.layer-filter'); await menuPick('Texts');
      expect(await rows()).toEqual(['b']);
      await page.click('.layer-filter'); await menuPick('All layers');
      expect(await rows()).toEqual(['c', 'b', 'a']);
      // all three chosen: named in series, in the list's order
      await page.evaluate(() => (window as any).__tramme.select(['a', 'b', 'c']));
      await page.click('.tree-row[data-layer="c"]', { button: 'right' });
      await menuPick('Rename in series');
      await page.waitForSelector('.layer-note input');
      await page.evaluate(() => { const i = document.querySelector<HTMLInputElement>('.layer-note input')!; i.select(); });
      await page.keyboard.type('Shot {n}'); await page.keyboard.press('Enter');
      await sleep(250);
      const names = await page.evaluate(() => { const T = (window as any).__tramme, l = T.S.doc.peek().compositions[T.S.compId.peek()].layers; return [l.c.name, l.b.name, l.a.name]; });
      expect(names).toEqual(['Shot 1', 'Shot 2', 'Shot 3']);
      // sorted by start: B (1 s) on top, then C, then A
      await page.click('.tree-row[data-layer="c"]', { button: 'right' });
      await menuPick('Sort by start time');
      expect(await rows()).toEqual(['b', 'c', 'a']);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);

  it('folds the tracks of a folder (plan L9.3)', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 8 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [{ op: 'add', path: `/compositions/${c}/tracks`, value: [{ id: 'v1', kind: 'video' }, { id: 'v2', kind: 'video' }, { id: 'a1', kind: 'audio' }] }]);
      });
      await page.waitForSelector('[data-track-header="v2"]');
      const menuPick = async (label: string) => { await page.waitForSelector('.menu-item'); await page.evaluate((l) => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.trim().startsWith(l))!).click(), label); await sleep(250); };
      // both picture tracks put in the same folder from their menus
      for (const id of ['v1', 'v2']) {
        await page.click(`[data-track-header="${id}"] .name`, { button: 'right' });
        await menuPick('Put in a folder');
        await page.waitForSelector('.layer-note input');
        await page.evaluate(() => document.querySelector<HTMLInputElement>('.layer-note input')!.select());
        await page.keyboard.type('Titles'); await page.keyboard.press('Enter');
        await sleep(250);
      }
      const tracks = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].tracks.map((x: { folder?: string }) => x.folder ?? null); });
      expect(tracks).toEqual(['Titles', 'Titles', null]);
      await page.waitForSelector('.tl-name.folder[data-folder="Titles"]');
      expect(await page.$$eval('.tl-row.folder', (xs) => xs.length)).toBe(1);
      await page.click('.tl-name.folder[data-folder="Titles"] .twist');
      await sleep(250);
      expect(await page.$('[data-track-header="v1"]')).toBeNull();
      expect(await page.$('[data-track-header="v2"]')).toBeNull();
      expect(await page.$('[data-track-header="a1"]')).not.toBeNull();
      await page.click('.tl-name.folder[data-folder="Titles"] .twist');
      await sleep(250);
      expect(await page.$('[data-track-header="v1"]')).not.toBeNull();
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
