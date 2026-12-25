// A luma wipe along a picture of one's own, in the real editor (plan G10): its pattern chosen in the inspector,
// then a picture brought in from the Wipe picture field, laid as a hidden layer and read by the wipe.
// Contributors without Chrome skip it.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('a wipe along a picture', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('takes a pattern, then a picture of one\'s own brought in from its field', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tramme-wipe-'));
    const png = path.join(dir, 'grey.png');
    await sharp({ create: { width: 64, height: 36, channels: 3, background: '#808080' } }).png().toFile(png);
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        const rect = (fill: string, inT: number, outT: number) => ({ type: 'shape.rect', in: inT, out: outT, transform: { position: [640, 360] }, props: { size: [1280, 720], fill } });
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/one`, value: rect('#E03020', 0, 2.25) },
          { op: 'add', path: `/compositions/${c}/layers/two`, value: { ...rect('#2050E0', 1.75, 4), effects: [{ id: 'w', type: 'fx.transition', props: { from: 'one', kind: 'luma', duration: 0.5 } }] } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'one' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'two' },
        ]);
        T.select(['two']);
      });
      const field = async (label: string) => {
        const h = await page.waitForFunction((l) => [...document.querySelectorAll('.prop')].find((x) => x.querySelector('.plabel')?.textContent?.trim() === l)?.querySelector('.pvalue button.select'), { timeout: 10_000 }, label);
        return h.asElement() as any;
      };
      const choose = async (label: string, option: string) => {
        await (await field(label)).click();
        await page.waitForFunction((o) => [...document.querySelectorAll('.as-menu .menu-item')].some((x) => x.textContent?.trim() === o), { timeout: 10_000 }, option);
        await page.evaluate((o) => [...document.querySelectorAll<HTMLElement>('.as-menu .menu-item')].find((x) => x.textContent?.trim() === o)!.click(), option);
      };
      const wipe = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.two.effects[0].props; });
      // its pattern, among the 24
      await choose('Wipe pattern', 'Honeycomb');
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.two.effects[0].props.pattern === 'honeycomb'; }, { timeout: 10_000 });
      // a picture of one's own, from the field
      const chooser = page.waitForFileChooser({ timeout: 15_000 });
      await choose('Wipe picture', 'Import a picture or a video…');
      await (await chooser).accept([png]);
      await page.waitForFunction(() => { const T = (window as any).__tramme; return !!T.S.doc.peek().compositions[T.S.compId.peek()].layers.two.effects[0].props.map; }, { timeout: 30_000 });
      const map = (await wipe()).map as string;
      const layer = await page.evaluate((id) => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers[id]; }, map);
      expect(layer).toMatchObject({ type: 'image', visible: false });
      // the preview draws it without a word against it
      await page.evaluate(() => (window as any).__tramme.setTime(2));
      await new Promise((r) => setTimeout(r, 800));
      expect(p.errors).toEqual([]);
    } finally { await p.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  }, 240_000);
});
