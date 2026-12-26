// The basic shapes (plan J1.1): a star found in French in the command search and drawn on the picture, an arrow added from
// the layer menu with its two ends dragged by their handles. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('the basic shapes', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('finds a star in French and draws it, then adds an arrow from the menu', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      const layers = () => page.evaluate(() => { const T = (window as any).__tramme; const c = T.S.doc.peek().compositions[T.S.compId.peek()]; return Object.entries(c.layers).map(([id, l]: [string, any]) => ({ id, type: l.type, props: l.props ?? {} })); });

      // the star, by its French name
      await page.keyboard.down('Control'); await page.keyboard.press('k'); await page.keyboard.up('Control');
      await page.waitForSelector('.command-search input');
      await page.type('.command-search input', 'étoile');
      await sleep(200);
      const first = await page.$eval('.command-row', (x) => ({ id: (x as HTMLElement).dataset.found, text: x.textContent ?? '' }));
      expect(first.id).toBe('node:shape.star');
      expect(first.text).toContain('Étoile');
      expect(first.text).toContain('Nouveau calque');
      await page.keyboard.press('Enter');
      await sleep(400);
      const star = (await layers()).find((l) => l.type === 'shape.star');
      expect(star).toBeTruthy();
      // drawn: the middle of the picture is no longer the background
      const box = await page.$eval('.viewport canvas', (cv) => { const r = cv.getBoundingClientRect(); return { x: r.x + r.width / 2 - 20, y: r.y + r.height / 2 - 20 }; });
      const shot = await page.screenshot({ clip: { x: box.x, y: box.y, width: 40, height: 40 }, encoding: 'base64' });
      const lit = await page.evaluate(async (b64) => {
        const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
        const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight), g = c.getContext('2d')!; g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data;
        let bright = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 600) bright++;
        return bright;
      }, shot as string);
      expect(lit).toBeGreaterThan(800);
      // its own settings, in French
      const text = await page.$eval('.inspector', (x) => x.textContent ?? '');
      expect(text).toMatch(/Branches/);
      expect(text).toMatch(/Rayon intérieur/);

      // the arrow, from the add-layer menu
      await page.evaluate(() => (window as any).__tramme.select([]));
      await page.click('button.icon-btn[title="Ajouter un calque"]');
      await page.waitForSelector('.menu .menu-item');
      let clicked = false;
      for (const it of await page.$$('.menu .menu-item')) if ((await it.evaluate((e) => e.textContent ?? '')).trim().startsWith('Flèche')) { await it.click(); clicked = true; break; }
      expect(clicked).toBe(true);
      await sleep(400);
      const arrow = (await layers()).find((l) => l.type === 'shape.arrow');
      expect(arrow).toBeTruthy();
      // its two ends as handles on the picture
      expect((await page.$$('[data-handle-prop="start"], [data-handle-prop="end"]')).length).toBe(2);
    } finally { await p.close(); }
  }, 120_000);

  it('finds a gear in French and lengthens a bubble\'s tail by its handle (plan J1.2)', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.keyboard.down('Control'); await page.keyboard.press('k'); await page.keyboard.up('Control');
      await page.waitForSelector('.command-search input');
      await page.type('.command-search input', 'engrenage');
      await sleep(200);
      expect(await page.$eval('.command-row', (x) => (x as HTMLElement).dataset.found)).toBe('node:shape.gear');
      await page.keyboard.press('Escape');
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/b`, value: { type: 'shape.bubble', name: 'Bulle', transform: { position: [640, 300] }, props: { size: [320, 180], side: 'bottom', tailLength: 50 } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'b' },
        ]);
        T.select(['b']);
      });
      await sleep(400);
      const handle = await page.waitForSelector('[data-handle-prop="tailLength"]');
      const box = (await handle!.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 40, { steps: 5 });
      await page.mouse.up();
      await sleep(300);
      const tail = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.b.props.tailLength; });
      expect(tail).toBeGreaterThan(60);
    } finally { await p.close(); }
  }, 120_000);

  it('joins two layers with an arrow that follows them (plan J1.3)', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', transform: { position: [300, 360] }, props: { size: [160, 100] } } },
          { op: 'add', path: `/compositions/${c}/layers/b`, value: { type: 'shape.rect', name: 'B', transform: { position: [980, 360] }, props: { size: [160, 100] } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'b' },
        ]);
        T.select(['a', 'b']);
      });
      await sleep(400);
      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.left-head [role=tab]')][0]?.click(); });
      await page.waitForSelector('.tree-row[data-layer="a"]', { timeout: 5000 });
      await page.click('.tree-row[data-layer="a"]', { button: 'right' });
      await page.waitForSelector('.menu .menu-item');
      let clicked = false;
      for (const it of await page.$$('.menu .menu-item')) if ((await it.evaluate((e) => e.textContent ?? '')).includes('Relier par une flèche')) { await it.click(); clicked = true; break; }
      expect(clicked).toBe(true);
      await sleep(400);
      const ends = () => page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), L = T.S.doc.peek().compositions[c].layers;
        const id = Object.keys(L).find((k) => L[k].type === 'shape.arrow')!;
        return { id, chosen: T.S.selection.peek(), props: L[id].props };
      });
      const made = await ends();
      expect(made.props).toEqual({ startLayer: 'a', endLayer: 'b' });
      expect(made.chosen).toEqual([made.id]);
      // its two handles drawn where the evaluated ends are: at the facing sides of A and B, the gap kept
      const handles = await page.$$eval('[data-handle-prop="start"], [data-handle-prop="end"]', (xs) => xs.map((x) => { const r = x.getBoundingClientRect(); return r.x + r.width / 2; }));
      expect(handles).toHaveLength(2);
      const box = await page.$eval('.viewport canvas', (cv) => cv.getBoundingClientRect().width);
      const scale = box / 1280;
      expect(Math.abs(handles[1] - handles[0]) / scale).toBeGreaterThan(980 - 80 - 300 - 80 - 40);
      expect(Math.abs(handles[1] - handles[0]) / scale).toBeLessThan(980 - 80 - 300 - 80);
    } finally { await p.close(); }
  }, 120_000);
});
