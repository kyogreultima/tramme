// The default transition and many cuts at once, in the real editor (plan G4): a transition's tile made the
// default, Shift+T puts it on the cut nearest the playhead; the selection's menu varies the transitions of
// its cuts in a family, never the same twice in a row, then takes them all off. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the default transition', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('is set from a tile, put by Shift+T, and many cuts are varied then cleared', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 6 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), comp = T.S.doc.peek().compositions[c];
        const rect = (fill: string, t0: number, t1: number) => ({ type: 'shape.rect', in: t0, out: t1, transform: { position: [comp.width / 2, comp.height / 2] }, props: { size: [comp.width, comp.height], fill } });
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/one`, value: rect('#2EC4B6', 0, 2) }, { op: 'add', path: `/compositions/${c}/layers/two`, value: rect('#FF4F79', 2, 4) },
          { op: 'add', path: `/compositions/${c}/layers/three`, value: rect('#FFC857', 4, 6) },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'one' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'two' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'three' },
        ]);
        T.select(['two']);
      });
      const menuPick = async (label: string) => {
        await page.waitForFunction((l) => [...document.querySelectorAll('.menu .menu-item')].some((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === l), { timeout: 10_000 }, label);
        await page.evaluate((l) => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === l)!.click(), label);
      };
      const clipMenu = async (id: string) => {
        const clip = await page.waitForSelector(`.timeline [data-layer="${id}"]`, { timeout: 10_000 });
        const b = (await clip!.boundingBox())!;
        await page.mouse.click(b.x + b.width * 0.6, b.y + b.height / 2, { button: 'right' });
      };
      // the Library's transitions, the default named at the top
      await clipMenu('two');
      await menuPick('Transition from the shot before…');
      await menuPick('More transitions in the Library…');
      await page.waitForFunction(() => document.querySelector('.shelf-default b')?.textContent === 'Crossfade', { timeout: 30_000 });
      await page.waitForFunction(() => [...document.querySelectorAll('.shelf-name')].some((x) => x.textContent === 'Cube'), { timeout: 60_000 });
      // the Cube's tile made the default, from its menu
      const tile = await page.evaluateHandle(() => { const el = [...document.querySelectorAll<HTMLElement>('.shelf-tile')].find((x) => x.querySelector('.shelf-name')?.textContent === 'Cube')!; el.scrollIntoView({ block: 'center' }); return el; });
      await new Promise((r) => setTimeout(r, 300));
      const tb = (await (tile as any).boundingBox())!;
      await page.mouse.click(tb.x + tb.width / 2, tb.y + tb.height / 3, { button: 'right' });
      await menuPick('Make it the default transition');
      await page.waitForFunction(() => document.querySelector('.shelf-default b')?.textContent === 'Cube', { timeout: 10_000 });
      // Shift+T at 4.1 s: the cube on the cut at 4 s
      await page.evaluate(() => { const T = (window as any).__tramme; T.select([]); T.setTime(4.1); (document.activeElement as HTMLElement | null)?.blur(); });
      await page.keyboard.down('Shift'); await page.keyboard.press('T'); await page.keyboard.up('Shift');
      const fxOf = (id: string) => page.evaluate((x) => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers[x].effects ?? []; }, id);
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.three.effects?.[0]?.type === 'glt.Cube'; }, { timeout: 10_000 });
      expect((await fxOf('three'))[0].props).toMatchObject({ from: 'two', duration: 0.5 });
      expect(await fxOf('two')).toEqual([]);
      // the three clips chosen: their two cuts varied among the essentials, never the same twice in a row
      await page.evaluate(() => (window as any).__tramme.select(['one', 'two', 'three']));
      await clipMenu('two');
      await menuPick('Vary the transitions…');
      await menuPick('Essentials');
      await page.waitForFunction(() => { const T = (window as any).__tramme, l = T.S.doc.peek().compositions[T.S.compId.peek()].layers; return l.two.effects?.[0]?.type === 'fx.transition' && l.three.effects?.[0]?.type === 'fx.transition'; }, { timeout: 10_000 });
      const [a, b] = [(await fxOf('two'))[0].props.kind, (await fxOf('three'))[0].props.kind];
      expect(a).not.toBe(b);
      // every transition of the selection taken off: plain cuts again
      await clipMenu('two');
      await menuPick('Remove every transition');
      await page.waitForFunction(() => { const T = (window as any).__tramme, l = T.S.doc.peek().compositions[T.S.compId.peek()].layers; return !l.two.effects?.length && !l.three.effects?.length; }, { timeout: 10_000 });
      const times = await page.evaluate(() => { const T = (window as any).__tramme, l = T.S.doc.peek().compositions[T.S.compId.peek()].layers; return [l.one.out, l.two.in, l.two.out, l.three.in]; });
      expect(times).toEqual([2, 2, 4, 4]);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 300_000);
});
