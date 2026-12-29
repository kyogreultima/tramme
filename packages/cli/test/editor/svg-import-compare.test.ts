// SVG import compared with the browser's own drawing (plan J12.4): thirty free drawings (logos, icons, illustrations,
// test/fixtures/svg-import) each pasted as SVG, so they come in as layers, then the preview's picture set against the
// browser drawing the same file in the same place. Contributors without Chrome skip it.

import { readdirSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const DIR = new URL('../fixtures/svg-import/', import.meta.url);
const FILES = readdirSync(DIR).filter((f) => f.endsWith('.svg')).sort().map((f) => ({ name: f, svg: readFileSync(new URL(f, DIR), 'utf8') }));
const W = 800, H = 500;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('SVG import against the browser', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('draws thirty drawings as the browser draws them', async () => {
    expect(FILES).toHaveLength(30);
    const p = await openProject(editor.url, { width: W, height: H, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      const scores: { name: string; mean: number; off: number }[] = [];
      for (const f of FILES) {
        // a white frame, then the drawing pasted
        await page.evaluate((W, H) => {
          const T = (window as any).__tramme, c = T.S.compId.peek();
          T.commit('reset', [
            { op: 'replace', path: `/compositions/${c}/layers`, value: { bg: { type: 'shape.rect', name: 'Fond', transform: { position: [W / 2, H / 2] }, props: { size: [W, H], fill: '#ffffff' } } } },
            { op: 'replace', path: `/compositions/${c}/order`, value: ['bg'] },
          ]);
          T.select([]);
        }, W, H);
        await page.evaluate((svg) => { const dt = new DataTransfer(); dt.setData('text/plain', svg); document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, f.svg);
        await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].order.length > 1; }, { timeout: 20_000 });
        await page.evaluate(() => (window as any).__tramme.select([]));
        await sleep(700);
        const view = await page.$eval('.viewport canvas', (cv) => { const r = cv.getBoundingClientRect(); return { x: r.x, y: r.y, k: r.width / 800 }; });
        const shot = await page.screenshot({ clip: { x: view.x, y: view.y, width: W * view.k, height: H * view.k }, encoding: 'base64' });
        const score = await page.evaluate(async (b64, svg, W, H) => {
          const load = async (src: string) => { const img = new Image(); img.src = src; await img.decode(); return img; };
          const drawn = await load(`data:image/png;base64,${b64}`), ref = await load(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
          // both at a quarter of the frame, so edges smoothed differently count for little
          const w = W / 4, h = H / 4;
          const a = new OffscreenCanvas(w, h).getContext('2d')!, b = new OffscreenCanvas(w, h).getContext('2d')!;
          a.drawImage(drawn, 0, 0, w, h);
          const sw = ref.naturalWidth, sh = ref.naturalHeight, fit = Math.min((W * 0.8) / sw, (H * 0.8) / sh);
          b.fillStyle = '#ffffff'; b.fillRect(0, 0, w, h);
          b.drawImage(ref, (W / 2 - (sw * fit) / 2) / 4, (H / 2 - (sh * fit) / 2) / 4, (sw * fit) / 4, (sh * fit) / 4);
          const da = a.getImageData(0, 0, w, h).data, db = b.getImageData(0, 0, w, h).data;
          let sum = 0, off = 0;
          for (let i = 0; i < da.length; i += 4) {
            const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]));
            sum += d; if (d > 48) off++;
          }
          return { mean: sum / (w * h) / 255, off: off / (w * h) };
        }, shot as string, f.svg, W, H);
        scores.push({ name: f.name, mean: +score.mean.toFixed(4), off: +score.off.toFixed(4) });
      }
      // each drawing within 2 % on average, and fewer than 2 % of its points far off; a text within 5 %: with no font in
      // the project, the text layer and the browser's SVG each take a sans-serif of their own, a few % apart in width
      const bound = (name: string) => (name.includes('text') ? 0.05 : 0.02);
      expect(scores.filter((s) => s.mean > bound(s.name) || s.off > bound(s.name))).toEqual([]);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 600_000);
});
