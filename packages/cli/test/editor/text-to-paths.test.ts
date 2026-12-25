// "Convert to paths" (plan I7): a text's letters, read from its font, replace it as shapes in a group, and their
// picture covers the text's. Contributors without Chrome skip it.

import fs from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const inter = `data:font/ttf;base64,${fs.readFileSync(new URL('../../../../examples/launch-film/assets/fonts/JetBrainsMono.ttf', import.meta.url)).toString('base64')}`;
const W = 640, H = 360;

describe.skipIf(!CHROME)('a text converted to paths', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('replaces the text by its letters, where the text was', async () => {
    const p = await openProject(editor.url, { width: W, height: H, duration: 2 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate((src) => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: '/assets/inter', value: { type: 'font', src, family: 'JetBrains Mono' } },
          { op: 'add', path: `/compositions/${c}/layers/t`, value: { type: 'text', name: 'Title', transform: { position: [320, 200] }, props: { text: 'Hola mundo', size: 80, weight: 400, color: '#FFFFFF', align: 'center', font: 'inter' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 't' },
        ]);
        T.select(['t']);
      }, inter);
      await new Promise((r) => setTimeout(r, 1500));
      const before = await page.evaluate(() => JSON.stringify((window as any).__tramme.S.doc.peek()));
      const row = await page.waitForSelector('.layer-row[data-layer="t"], [data-layer="t"]');
      await row!.click({ button: 'right' });
      const pick = async (label: string) => {
        await page.waitForFunction((l) => [...document.querySelectorAll('.menu-item')].some((b) => b.textContent?.includes(l)), { timeout: 10_000 }, label);
        await page.evaluate((l) => ([...document.querySelectorAll('.menu-item')].find((b) => b.textContent?.includes(l)) as HTMLElement).click(), label);
      };
      await pick('Convert to paths');
      await pick('One shape per letter');
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.t.type === 'group'; }, { timeout: 15_000 });
      const after = await page.evaluate(() => JSON.stringify((window as any).__tramme.S.doc.peek()));
      const doc = JSON.parse(after), c = doc.compositions[doc.root];
      expect(c.layers.t.children).toHaveLength(9);
      expect(c.layers.t.transform.position).toEqual([320, 200]);
      expect(c.layers[c.layers.t.children[1]].props.path.contours).toHaveLength(1); // the "o" and its hole
      expect(p.errors).toEqual([]);
      // the shapes' picture where the text's was
      const audit = await (await import('../../../../scripts/audit/units.ts')).openAuditPage();
      try {
        const ink = async (d: unknown) => { await audit.call('open', d, { raster: 'cpu' }); const r = await audit.call('still', 0.5); expect(r.errors).toEqual([]); const px = await audit.pixels(r.url, W, H); return Array.from({ length: W * H }, (_, i) => px[i * 3] > 128); };
        const a = await ink(JSON.parse(before)), b = await ink(doc);
        const box = (m: boolean[]) => { let x0 = W, y0 = H, x1 = 0, y1 = 0; m.forEach((v, i) => { if (!v) return; const x = i % W, y = Math.floor(i / W); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }); return [x0, y0, x1, y1]; };
        expect(Math.abs(box(a)[2] - box(b)[2])).toBeLessThan(4);
        let both = 0, either = 0;
        for (let i = 0; i < a.length; i++) { if (a[i] && b[i]) both++; if (a[i] || b[i]) either++; }
        expect(either).toBeGreaterThan(2000);
        expect(both / either).toBeGreaterThan(0.9);
      } finally { await audit.close(); }
    } finally { await p.close(); }
  }, 180_000);
});
