// A text animation on its clip in the timeline (plan I5.4): its band dragged starts the sweep later; its edge
// dragged makes the sweep longer; an exit's band sits before the clip's end. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { textAnimators } from '@tramme/core';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('text animations in the timeline', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('moves a sweep and changes its length with the mouse', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      const animators = [...textAnimators('rise-letters', 48), ...textAnimators('fade-letters-out', 48)];
      await page.evaluate((list) => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/t`, value: { type: 'text', name: 'T', in: 0, out: 4, transform: { position: [640, 360] }, props: { text: 'Hello there', size: 48, animators: list } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 't' },
        ]);
        T.select(['t']);
      }, animators);
      await page.waitForFunction(() => document.querySelectorAll('.anim-band').length === 2, { timeout: 10_000 });
      const box = (sel: string) => page.evaluate((s) => { const r = document.querySelector(s)!.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, sel);
      const time = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.t.props.animators.map((a: any) => a.time); });
      const drag = async (x: number, y: number, dx: number) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx / 2, y, { steps: 4 }); await page.mouse.move(x + dx, y, { steps: 4 }); await page.mouse.up(); };
      // the entrance's band: 0.9 s wide, from the clip's start; the exit's ends at the clip's end
      const enter = await box('.anim-band.in'), exit = await box('.anim-band.out'), clip = await box('.clip[data-layer="t"]');
      const pps = enter.w / 0.9;
      expect(Math.abs(enter.x - clip.x)).toBeLessThan(3);
      expect(Math.abs(exit.x + exit.w - (clip.x + clip.w))).toBeLessThan(3);
      // dragged half a second later
      await drag(enter.x + enter.w / 3, enter.y + enter.h / 2, 0.5 * pps);
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.t.props.animators[0].time.at > 0; }, { timeout: 10_000 });
      expect((await time())[0].at).toBeCloseTo(0.5, 1);
      // its edge dragged: a sweep twice as long
      const moved = await box('.anim-band.in .anim-edge');
      await drag(moved.x + moved.w / 2, moved.y + moved.h / 2, 0.9 * pps);
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.t.props.animators[0].time.duration > 1; }, { timeout: 10_000 });
      const after = await time();
      expect(after[0].duration).toBeCloseTo(1.8, 1);
      expect(after[0].at).toBeCloseTo(0.5, 1);
      // the exit was left as it was
      expect(after[1]).toEqual(animators[1].time);
    } finally { await p.close(); }
  }, 120_000);
});
