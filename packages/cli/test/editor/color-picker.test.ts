// The colour picker (plan J14.1): its square, its hue, its fields in RGB and OKLCH, the colours used last, and how the
// colour reads over what is under it. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('the colour picker', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('picks a colour by its square, its hue and its numbers, and shows its contrast', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr' })); localStorage.removeItem('tramme.recentColours'); localStorage.removeItem('tramme.colourMode'); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/plate`, value: { type: 'shape.rect', name: 'Plaque', transform: { position: [640, 360] }, props: { size: [1280, 720], fill: '#101828' } } },
          { op: 'add', path: `/compositions/${c}/layers/sq`, value: { type: 'shape.rect', name: 'Carré', transform: { position: [640, 360] }, props: { size: [300, 300], fill: '#ffffff' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'plate' },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'sq' },
        ]);
        T.select(['sq']);
      });
      await sleep(400);
      const fill = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.sq.props.fill; });
      const open = async () => {
        const row = await page.waitForSelector('[data-link-address="sq.fill"]');
        await row!.evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await (await row!.$('.swatch'))!.click();
        await page.waitForSelector('.color-picker .cp-square');
        await sleep(300); // placed, then measured
      };
      await open();
      // white over the dark plate: readable as small text
      expect(await page.$eval('[data-contrast]', (el) => el.getAttribute('data-contrast'))).toBe('AAA');
      // the square: its bottom left is black
      // a press and a release on the square, at fractions of it
      const press = (fx: number, fy: number) => page.evaluate(async (fx, fy) => {
        const el = document.querySelector('.cp-square')!, r = el.getBoundingClientRect(), at = { clientX: r.x + fx * r.width, clientY: r.y + fy * r.height, bubbles: true, pointerId: 1, isPrimary: true, button: 0 };
        el.dispatchEvent(new PointerEvent('pointerdown', at));
        window.dispatchEvent(new PointerEvent('pointerup', at));
        await new Promise((res) => setTimeout(res, 150));
      }, fx, fy);
      await press(0, 1);
      expect(await fill()).toBe('#000000');
      expect(await page.$eval('[data-contrast]', (el) => el.getAttribute('data-contrast'))).toBe('low');
      // the top right corner at a hue of 120: green
      await page.$eval('.cp-hue', (el) => { const i = el as HTMLInputElement; i.value = '120'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); });
      await press(1, 0);
      expect(await fill()).toBe('#00FF00');
      // in RGB, the red channel typed
      await page.evaluate(() => ([...document.querySelectorAll('.color-picker .seg button')].find((b) => b.textContent === 'RVB') as HTMLElement).click());
      const red = await page.waitForSelector('.color-picker .cp-fields label:first-child input');
      await red!.click({ count: 3 }); await red!.type('255'); await red!.press('Enter');
      await sleep(200);
      expect(await fill()).toBe('#FFFF00');
      // in OKLCH, the lightness lowered keeps the hue
      await page.evaluate(() => ([...document.querySelectorAll('.color-picker .seg button')].find((b) => b.textContent === 'OKLCH') as HTMLElement).click());
      const light = await page.waitForSelector('.color-picker .cp-fields label:first-child input');
      await light!.click({ count: 3 }); await light!.type('60'); await light!.press('Enter');
      await sleep(200);
      const dim = await fill();
      expect(dim).toMatch(/^#[0-9A-F]{6}$/);
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(dim.slice(i, i + 2), 16));
      expect(r).toBeGreaterThan(b); expect(g).toBeGreaterThan(b); expect(r + g).toBeLessThan(510);
      // the colours used last, newest first, offered again
      const recent = () => page.$$eval('.color-picker .cp-recent button', (bs) => bs.map((x) => x.getAttribute('title')).slice(0, 4));
      expect(await recent()).toEqual([dim, '#FFFF00', '#00FF00', '#000000']);
      // kept for the next time (Escape lets the layer go too: chosen again)
      await page.keyboard.press('Escape');
      await page.evaluate(() => (window as any).__tramme.select(['sq']));
      await sleep(300);
      await open();
      expect(await recent()).toEqual([dim, '#FFFF00', '#00FF00', '#000000']);
      expect(await page.$('.color-picker [data-dropper]')).not.toBeNull();
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);

  it('offers the project\'s colours, colours that go together, an image\'s, and unlinks a token (plan J14.2)', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr' })); localStorage.removeItem('tramme.colourHarmony'); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      // a picture of two colours, kept in the project
      const png = await page.evaluate(async () => {
        const cv = new OffscreenCanvas(40, 40), g = cv.getContext('2d')!;
        g.fillStyle = '#E63946'; g.fillRect(0, 0, 40, 30); g.fillStyle = '#2A9D8F'; g.fillRect(0, 30, 40, 10);
        const b = await cv.convertToBlob({ type: 'image/png' });
        return await new Promise<string>((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.readAsDataURL(b); });
      });
      await page.evaluate((png) => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: '/tokens/ink', value: { type: 'color', value: '#123456' } },
          { op: 'add', path: '/assets/pic', value: { type: 'image', src: png, name: 'Affiche' } },
          { op: 'add', path: `/compositions/${c}/layers/plate`, value: { type: 'shape.rect', name: 'Plaque', transform: { position: [640, 360] }, props: { size: [1280, 720], fill: '#FFB703' } } },
          { op: 'add', path: `/compositions/${c}/layers/sq`, value: { type: 'shape.rect', name: 'Carré', transform: { position: [640, 360] }, props: { size: [300, 300], fill: '@ink' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'plate' },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'sq' },
        ]);
        T.select(['sq']);
      }, png);
      await sleep(400);
      const fill = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.sq.props.fill; });
      const row = await page.waitForSelector('[data-link-address="sq.fill"]');
      await row!.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await (await row!.$('.swatch'))!.click();
      await page.waitForSelector('.color-picker');
      // the project's colours, the most used first
      expect(await page.$$eval('.cp-used button', (bs) => bs.map((b) => b.getAttribute('title')))).toEqual(expect.arrayContaining(['#FFB703', '#123456']));
      // colours that go together: a triad of the linked colour
      await page.evaluate(() => (document.querySelector('.color-picker .field.select') as HTMLElement).click());
      await page.evaluate(() => ([...document.querySelectorAll('.menu-item')].find((x) => x.textContent?.trim() === 'Triade') as HTMLElement).click());
      expect(await page.$$eval('.cp-harmony button', (bs) => bs.length)).toBe(3);
      expect(await page.$eval('.cp-harmony button', (b) => b.getAttribute('title'))).toBe('#123456');
      // the image's colours
      await page.click('[data-from-image]');
      await page.waitForSelector('.menu .menu-item');
      await page.evaluate(() => ([...document.querySelectorAll('.menu .menu-item')].find((x) => x.textContent?.trim() === 'Affiche') as HTMLElement).click());
      await page.waitForSelector('.cp-of-image button');
      // its two colours among them, as the palette tool reads them (averaged over a small copy of the picture)
      const ofImage = await page.$$eval('.cp-of-image button', (bs) => bs.map((b) => b.getAttribute('title')!));
      const near = (want: string) => ofImage.some((c) => [1, 3, 5].every((i) => Math.abs(parseInt(c.slice(i, i + 2), 16) - parseInt(want.slice(i, i + 2), 16)) <= 8));
      expect([near('#E63946'), near('#2A9D8F')]).toEqual([true, true]);
      // linked to the token, unlinked in one click: its colour stays
      expect(await page.$eval('[data-token]', (el) => el.getAttribute('data-token'))).toBe('ink');
      await page.click('[data-unlink]');
      await sleep(200);
      expect(await fill()).toBe('#123456');
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);

  it('replaces the colour it had everywhere, in one change (plan J14.3)', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr' })); localStorage.setItem('tramme.colourMode', 'hex'); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/sq`, value: { type: 'shape.rect', name: 'Carré', transform: { position: [400, 360] }, props: { size: [200, 200], fill: '#FFFFFF' } } },
          { op: 'add', path: `/compositions/${c}/layers/disc`, value: { type: 'shape.ellipse', name: 'Disque', transform: { position: [800, 360] }, props: { size: [200, 200], fill: '#ffffff', stroke: 'rgba(255,255,255,0.5)' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'sq' },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'disc' },
        ]);
        T.select(['sq']);
      });
      await new Promise((r) => setTimeout(r, 400));
      const row = await page.waitForSelector('[data-link-address="sq.fill"]');
      await row!.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await (await row!.$('.swatch'))!.click();
      const hex = await page.waitForSelector('.color-picker .row input');
      await hex!.click({ count: 3 }); await hex!.type('#E63946'); await hex!.press('Enter');
      await page.waitForSelector('[data-replace]');
      expect(await page.$eval('[data-replace]', (el) => el.getAttribute('data-replace'))).toBe('2'); // the disc's fill and its stroke
      await page.click('[data-replace-all]');
      await new Promise((r) => setTimeout(r, 200));
      const disc = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.disc.props; });
      expect(await disc()).toMatchObject({ fill: '#E63946', stroke: 'rgba(230,57,70,0.5)' });
      // one change: one undo brings both back
      await page.evaluate(() => (window as any).__tramme.undo());
      expect(await disc()).toMatchObject({ fill: '#ffffff', stroke: 'rgba(255,255,255,0.5)' });
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
