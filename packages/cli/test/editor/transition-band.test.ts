// The transition's band in the real editor (plan G5.2): each edge stretches it alone and the cut stays where it
// is; its menu places it before the cut. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the transition band', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('stretches by either edge round the cut, and is placed before it from its menu', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), comp = T.S.doc.peek().compositions[c];
        const rect = (fill: string, t0: number, t1: number) => ({ type: 'shape.rect', in: t0, out: t1, transform: { position: [comp.width / 2, comp.height / 2] }, props: { size: [comp.width, comp.height], fill } });
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/fps`, value: 25 },
          { op: 'add', path: `/compositions/${c}/layers/one`, value: rect('#2EC4B6', 0, 2.4) },
          { op: 'add', path: `/compositions/${c}/layers/two`, value: { ...rect('#FF4F79', 1.6, 4), effects: [{ id: 'transition', type: 'fx.transition', props: { from: 'one', kind: 'crossfade', duration: 0.8 } }] } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'one' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'two' },
        ]);
      });
      const state = () => page.evaluate(() => { const T = (window as any).__tramme, l = T.S.doc.peek().compositions[T.S.compId.peek()].layers; const tr = l.two.effects[0].props; return { in: l.two.in, out: l.one.out, d: tr.duration, cutAt: tr.cutAt ?? 0.5 }; });
      const cutOf = (s: { in: number; d: number; cutAt: number }) => s.in + s.d * s.cutAt;
      const drag = async (sel: string, dx: number) => {
        const h = await page.waitForSelector(sel, { timeout: 10_000 });
        const b = (await h!.boundingBox())!;
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await page.mouse.down();
        for (let i = 1; i <= 5; i++) await page.mouse.move(b.x + b.width / 2 + (dx * i) / 5, b.y + b.height / 2);
        await page.mouse.up();
        await new Promise((r) => setTimeout(r, 300));
      };
      const s0 = await state();
      expect(cutOf(s0)).toBeCloseTo(2, 6);
      // the left edge pulled left: an earlier start, the end and the cut kept
      await drag('.timeline [data-layer="two"] .tr-edge.left', -30);
      const s1 = await state();
      expect(s1.in).toBeLessThan(s0.in);
      expect(s1.out).toBeCloseTo(s0.out, 6);
      expect(cutOf(s1)).toBeCloseTo(2, 2);
      // the right edge pulled left: an earlier end, the start and the cut kept
      await drag('.timeline [data-layer="two"] .tr-edge:not(.left)', -20);
      const s2 = await state();
      expect(s2.out).toBeLessThan(s1.out);
      expect(s2.in).toBeCloseTo(s1.in, 6);
      expect(cutOf(s2)).toBeCloseTo(2, 2);
      // placed before the cut from the band's menu: it ends on the cut
      const band = await page.waitForSelector('.timeline [data-layer="two"] .tr-band');
      const bb = (await band!.boundingBox())!;
      await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2, { button: 'right' });
      await page.waitForFunction(() => [...document.querySelectorAll('.menu .menu-item')].some((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === 'Before the cut'), { timeout: 10_000 });
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === 'Before the cut')!.click());
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.two.effects[0].props.cutAt === 1; }, { timeout: 10_000 });
      const s3 = await state();
      expect(s3.out).toBeCloseTo(2, 6);
      expect(s3.in + s3.d).toBeCloseTo(2, 6);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 240_000);
});
