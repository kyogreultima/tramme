// An image into shapes (plan J13): a flat logo pasted as a picture, traced from the layer's menu (colours, then detail),
// its shapes previewed over the picture as a proposal, then taken: with the picture hidden, the shapes draw it to a
// few per cent. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const W = 800, H = 500;

describe.skipIf(!CHROME)('image to shapes', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('traces a logo from the layer menu, previewed over it, then drawn alike', async () => {
    const p = await openProject(editor.url, { width: W, height: H, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      // a flat logo, pasted as a picture
      await page.evaluate(async () => {
        const cv = new OffscreenCanvas(400, 300), g = cv.getContext('2d')!;
        g.fillStyle = '#ffffff'; g.fillRect(0, 0, 400, 300);
        g.fillStyle = '#d62828'; g.fillRect(40, 70, 160, 160); g.fillStyle = '#ffffff'; g.fillRect(90, 120, 60, 60);
        g.fillStyle = '#1d4ed8'; g.beginPath(); g.arc(290, 150, 60, 0, Math.PI * 2); g.fill();
        const dt = new DataTransfer();
        dt.items.add(new File([await cv.convertToBlob({ type: 'image/png' })], 'logo.png', { type: 'image/png' }));
        document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      });
      await page.waitForFunction(() => { const T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return Object.values(c.layers).some((l: any) => l.type === 'image'); }, { timeout: 20_000 });
      const img = await page.evaluate(() => { const T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; T.select([]); return Object.keys(c.layers).find((id) => c.layers[id].type === 'image')!; });
      const shot = async () => {
        await sleep(700);
        const view = await page.$eval('.viewport canvas', (cv) => { const r = cv.getBoundingClientRect(); return { x: r.x, y: r.y, k: r.width / 800 }; });
        return await page.screenshot({ clip: { x: view.x, y: view.y, width: W * view.k, height: H * view.k }, encoding: 'base64' }) as string;
      };
      const before = await shot();
      // from the layer's menu: how many colours, then how much detail
      await page.evaluate(() => (document.querySelectorAll('.left-head [role=tab]')[0] as HTMLElement).click());
      const row = await page.waitForSelector(`.tree-row[data-layer="${img}"]`);
      await row!.click({ button: 'right' });
      const pick = async (label: string) => {
        await page.waitForFunction((label) => [...document.querySelectorAll('.menu .menu-item')].some((x) => x.textContent?.trim().startsWith(label)), { timeout: 10_000 }, label);
        await page.evaluate((label) => ([...document.querySelectorAll('.menu .menu-item')].find((x) => x.textContent?.trim().startsWith(label)) as HTMLElement).click(), label);
      };
      await pick('Transformer en formes');
      await pick('3 couleurs');
      await pick('Détail fin');
      // the shapes previewed over the picture, as a proposal
      await page.waitForFunction(() => !!(window as any).__tramme.S.proposal.peek(), { timeout: 60_000 });
      const proposal = await page.evaluate(() => { const T = (window as any).__tramme, pr = T.S.proposal.peek(); return { label: pr.label, ops: pr.ops }; });
      const paths = proposal.ops.filter((o: any) => o.op === 'add' && o.value?.type === 'shape.path');
      expect(paths.map((o: any) => o.value.props.fill).sort()).toEqual(['#1D4ED8', '#D62828', '#FFFFFF'].sort());
      expect(paths.find((o: any) => o.value.props.fill === '#D62828').value.props.path.contours).toHaveLength(1); // the square's hole
      // taken, the picture hidden: the shapes alone draw it
      await page.evaluate((img, ops) => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.S.proposal.value = null;
        T.commit('traced', ops);
        T.commit('hide', [{ op: 'add', path: `/compositions/${c}/layers/${img}/visible`, value: false }]);
        T.select([]);
      }, img, proposal.ops);
      const after = await shot();
      const score = await page.evaluate(async (a64, b64) => {
        const load = async (src: string) => { const im = new Image(); im.src = src; await im.decode(); return im; };
        const [a, b] = await Promise.all([load(`data:image/png;base64,${a64}`), load(`data:image/png;base64,${b64}`)]);
        const w = 200, h = 125, ga = new OffscreenCanvas(w, h).getContext('2d')!, gb = new OffscreenCanvas(w, h).getContext('2d')!;
        ga.drawImage(a, 0, 0, w, h); gb.drawImage(b, 0, 0, w, h);
        const da = ga.getImageData(0, 0, w, h).data, db = gb.getImageData(0, 0, w, h).data;
        let sum = 0, off = 0;
        for (let i = 0; i < da.length; i += 4) { const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2])); sum += d; if (d > 48) off++; }
        return { mean: sum / (w * h) / 255, off: off / (w * h) };
      }, before, after);
      expect(score.mean).toBeLessThan(0.02);
      expect(score.off).toBeLessThan(0.02);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
