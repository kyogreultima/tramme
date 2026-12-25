// Choosing a transition with the eyes, in the real editor (plan G3): the Library's transitions play on the
// chosen cut's own shots, by family; « at random in the family » puts one of that family on the cut; a click
// on the cut's band shows its settings in the inspector, a double click opens the Library on it.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the transitions gallery', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('plays on the cut, by family, picks at random in one, and the band leads to its settings and back', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), comp = T.S.doc.peek().compositions[c];
        const rect = (fill: string, t0: number, t1: number) => ({ type: 'shape.rect', in: t0, out: t1, transform: { position: [comp.width / 2, comp.height / 2] }, props: { size: [comp.width, comp.height], fill } });
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/one`, value: rect('#2EC4B6', 0, 2) }, { op: 'add', path: `/compositions/${c}/layers/two`, value: rect('#FF4F79', 2, 4) },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'one' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'two' },
        ]);
        T.select(['two']);
      });
      // the Library's transitions, on the cut's own shots
      const clip = await page.waitForSelector('.timeline [data-layer="two"]', { timeout: 10_000 });
      const cb = (await clip!.boundingBox())!;
      await page.mouse.click(cb.x + cb.width * 0.6, cb.y + cb.height / 2, { button: 'right' });
      const pick = async (label: string) => {
        await page.waitForFunction((l) => [...document.querySelectorAll('.menu .menu-item')].some((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === l), { timeout: 10_000 }, label);
        await page.evaluate((l) => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === l)!.click(), label);
      };
      await pick('Transition from the shot before…');
      await pick('More transitions in the Library…');
      await page.waitForFunction(() => [...document.querySelectorAll('.shelf-name')].some((x) => x.textContent === 'Cube'), { timeout: 60_000 });
      // by family: the engine's own first, then the pack's
      const families = await page.evaluate(() => [...document.querySelectorAll('.shelf-family > span')].map((x) => x.textContent));
      expect(families[0]).toBe('Essentials');
      expect(families).toEqual(expect.arrayContaining(['Wipes', '3D', 'Glitch and retro']));
      // a tile's picture is drawn on the cut: its frames differ from the sample's (blue and yellow), they show the cut's teal and pink
      await page.waitForFunction(() => { const img = [...document.querySelectorAll<HTMLElement>('.shelf-tile')].find((x) => x.querySelector('.shelf-name')?.textContent === 'Crossfade')?.querySelector('img'); return !!img && img.complete && img.naturalWidth > 0; }, { timeout: 60_000 });
      const colours = await page.evaluate(async () => {
        const img = [...document.querySelectorAll<HTMLElement>('.shelf-tile')].find((x) => x.querySelector('.shelf-name')?.textContent === 'Crossfade')!.querySelector('img')!;
        const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight), g = c.getContext('2d')!;
        g.drawImage(img, 0, 0);
        const d = g.getImageData(4, 4, 1, 1).data;
        return [d[0], d[1], d[2]];
      });
      // the first frame, before the cut: the teal shot (#2EC4B6)
      expect(Math.abs(colours[0] - 0x2E) + Math.abs(colours[1] - 0xC4) + Math.abs(colours[2] - 0xB6)).toBeLessThan(40);
      // at random in the 3D family: one of that family on the cut
      const threeD = await page.evaluate(() => {
        const T = (window as any).__tramme, reg = T.S.registry.peek();
        return reg.listEffects().filter((e: any) => e.category === 'Transitions · 3D').map((e: any) => e.type);
      });
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.shelf-family')].find((x) => x.querySelector('span')?.textContent === '3D')!.querySelector('button')!.click());
      await page.waitForFunction(() => { const T = (window as any).__tramme; return !!T.S.doc.peek().compositions[T.S.compId.peek()].layers.two.effects?.length; }, { timeout: 10_000 });
      const fx = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.two.effects[0]; });
      expect(threeD).toContain(fx.type);
      expect(fx.props.from).toBe('one');
      // a click on the band: the clip chosen, the transition's duration shown and focused in the inspector
      await page.evaluate(() => (window as any).__tramme.select([]));
      const band = await page.waitForSelector('.timeline [data-layer="two"] .tr-band', { timeout: 10_000 });
      const b = (await band!.boundingBox())!;
      await page.mouse.click(b.x + Math.min(6, b.width / 3), b.y + b.height / 2);
      await page.waitForFunction(() => document.querySelector('.prop.flash') !== null, { timeout: 10_000 });
      expect(await page.evaluate(() => (window as any).__tramme.S.selection.peek())).toEqual(['two']);
      expect(await page.evaluate(() => document.querySelector('.prop.flash')?.closest('.fx')?.querySelector('.fx-title')?.textContent)).toBeTruthy();
      // a double click: the Library on the transitions
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.shelf-tabs [role="tab"]')].find((x) => x.textContent?.trim() === 'Layers')?.click());
      await page.mouse.click(b.x + Math.min(6, b.width / 3), b.y + b.height / 2, { count: 2 });
      await page.waitForFunction(() => document.querySelector('.shelf-tabs [role="tab"][aria-selected="true"]')?.textContent?.trim() === 'Transitions', { timeout: 10_000 });
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 300_000);
});
