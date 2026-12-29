// Pasting what comes from elsewhere (plan K13.3): a picture copied, a drawing written as SVG (its shapes, plan J12.4),
// words and a link, each a layer in the middle of the picture, as the browser's paste event brings them. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('pasting from elsewhere', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('makes a layer of a picture, a drawing, words and a link', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      const count = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].order.length; });
      const last = () => page.evaluate(() => { const T = (window as any).__tramme, doc = T.S.doc.peek(), c = doc.compositions[T.S.compId.peek()], id = c.order[c.order.length - 1], l = c.layers[id]; return { ...l, asset: l.props?.image ? doc.assets[l.props.image] : null }; });
      const paste = (data: { text?: string; png?: boolean }) => page.evaluate(async (data) => {
        const dt = new DataTransfer();
        if (data.text !== undefined) dt.setData('text/plain', data.text);
        if (data.png) {
          const cv = new OffscreenCanvas(40, 20), g = cv.getContext('2d')!; g.fillStyle = '#c8642d'; g.fillRect(0, 0, 40, 20);
          dt.items.add(new File([await cv.convertToBlob({ type: 'image/png' })], 'image.png', { type: 'image/png' }));
        }
        document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      }, data);
      const grows = async (n: number) => page.waitForFunction((n) => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].order.length > n; }, { timeout: 20_000 }, n);
      // words
      let n = await count();
      await paste({ text: 'Hello from elsewhere\nsecond line' });
      await grows(n);
      let l = await last();
      expect(l.type).toBe('text');
      expect(l.props.text).toBe('Hello from elsewhere\nsecond line');
      expect(l.name).toBe('Hello from elsewhere');
      expect(l.transform.position).toEqual([640, 360]);
      // a link
      n = await count();
      await paste({ text: 'https://www.example.com/page' });
      await grows(n);
      l = await last();
      expect([l.type, l.props.text, l.name]).toEqual(['text', 'https://www.example.com/page', 'example.com']);
      // a drawing written as SVG
      n = await count();
      await paste({ text: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="#2EC4B6"/></svg>' });
      await grows(n);
      // its shapes as path layers in a group (plan J12.4), the file kept in the project
      l = await last();
      expect(l.type).toBe('group');
      expect(await page.evaluate((ids: string[]) => { const T = (window as any).__tramme, doc = T.S.doc.peek(), c = doc.compositions[T.S.compId.peek()]; return { kids: ids.map((id) => [c.layers[id].type, c.layers[id].props.fill]), svg: Object.values(doc.assets).some((a: any) => /\.svg$/.test(a.src)), chosen: T.S.selection.peek() }; }, l.children), l.name).toMatchObject({ kids: [['shape.path', '#2EC4B6']], svg: true });
      // a picture copied (the drawing's group let go first: a new layer goes into a chosen group)
      await page.evaluate(() => (window as any).__tramme.select([]));
      n = await count();
      await paste({ png: true });
      await grows(n);
      l = await last();
      expect(l.type).toBe('image');
      expect(l.asset.src).toMatch(/\.png$/);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
