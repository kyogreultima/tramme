// Transitions that follow the shots (plan G11), in the real editor: a push laid between two scenes that pan right
// takes their movement, read from their pictures; the band's menu reads it again. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

/** a picture of small squares of many greys, 2560 × 720, that the flow can follow */
function speckles(): string {
  let seed = 7, rects = '';
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < 720; y += 24) for (let x = 0; x < 2560; x += 24) rects += `<rect x="${x}" y="${y}" width="24" height="24" fill="hsl(${Math.round(rnd() * 360)},60%,${Math.round(20 + rnd() * 60)}%)"/>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="2560" height="720">${rects}</svg>`)}`;
}

describe.skipIf(!CHROME)('transitions that follow the shots', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('gives a push the way and the speed of two scenes that pan', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 6 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate((src) => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        // the picture runs right at 600 px a second in both scenes
        const scene = { name: 'Pan', width: 1280, height: 720, fps: 30, duration: 4, background: '#101820', order: ['tex'], layers: { tex: { type: 'image', name: 'Texture', transform: { position: { $k: [{ t: 0, v: [0, 360], ease: 'linear' }, { t: 4, v: [2400, 360] }] } }, props: { image: 'tex', size: [2560, 720] } } } };
        const at = (id: string, inT: number, outT: number, comp: string, start: number) => ({ type: 'comp', name: id, in: inT, out: outT, transform: { position: [640, 360] }, props: { comp, start } });
        T.commit('setup', [
          { op: 'add', path: '/assets/tex', value: { type: 'image', name: 'Texture', src } },
          { op: 'add', path: '/compositions/sa', value: scene }, { op: 'add', path: '/compositions/sb', value: structuredClone(scene) },
          { op: 'add', path: `/compositions/${c}/layers/one`, value: at('one', 0, 3, 'sa', 0) },
          { op: 'add', path: `/compositions/${c}/layers/two`, value: at('two', 3, 6, 'sb', 1) },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'one' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'two' },
        ]);
      }, speckles());
      const pick = async (label: string) => {
        await page.waitForFunction((l) => [...document.querySelectorAll('.menu .menu-item')].some((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === l), { timeout: 10_000 }, label);
        await page.evaluate((l) => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === l)!.click(), label);
      };
      const clip = await page.waitForSelector('.timeline [data-layer="two"]', { timeout: 10_000 });
      const b = (await clip!.boundingBox())!;
      await page.mouse.click(b.x + b.width * 0.5, b.y + b.height / 2, { button: 'right' });
      await pick('Transition from the shot before…');
      await pick('Push');
      // laid, then given the shots' movement
      await page.waitForFunction(() => { const T = (window as any).__tramme; return !!T.S.doc.peek().compositions[T.S.compId.peek()].layers.two.effects?.[0]?.props?.motion; }, { timeout: 30_000 });
      const props = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.two.effects[0].props; });
      expect(props.kind).toBe('push');
      expect(props.motion[0]).toBeGreaterThan(450);
      expect(props.motion[0]).toBeLessThan(750);
      expect(Math.abs(props.motion[1])).toBeLessThan(60);
      // the band's menu offers to read it again
      const band = await page.waitForSelector('.timeline [data-layer="two"] .tr-band', { timeout: 10_000 });
      const bb = (await band!.boundingBox())!;
      await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2, { button: 'right' });
      await page.waitForFunction(() => [...document.querySelectorAll('.menu .menu-item .menu-text > span')].some((x) => x.textContent?.trim() === "Follow the shots' movement"), { timeout: 10_000 });
      await page.keyboard.press('Escape');
      await page.evaluate(() => (window as any).__tramme.setTime(3));
      await new Promise((r) => setTimeout(r, 800));
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 240_000);

  it('makes an invisible cut: the second shot slipped to where its movement goes on from the first, then a whip', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 6 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate((src) => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        const tex = (position: unknown) => ({ name: 'Pan', width: 1280, height: 720, fps: 30, duration: 4, background: '#101820', order: ['tex'], layers: { tex: { type: 'image', name: 'Texture', transform: { position }, props: { image: 'tex', size: [2560, 720] } } } });
        // the first runs right at 600 px a second; the second holds still for 1.2 s, then runs right as fast
        const first = tex({ $k: [{ t: 0, v: [0, 360], ease: 'linear' }, { t: 4, v: [2400, 360] }] });
        const second = tex({ $k: [{ t: 0, v: [0, 360], ease: 'linear' }, { t: 1.2, v: [0, 360], ease: 'linear' }, { t: 4, v: [1680, 360] }] });
        const at = (id: string, inT: number, outT: number, comp: string) => ({ type: 'comp', name: id, in: inT, out: outT, transform: { position: [640, 360] }, props: { comp, start: 0 } });
        T.commit('setup', [
          { op: 'add', path: '/assets/tex', value: { type: 'image', name: 'Texture', src } },
          { op: 'add', path: '/compositions/sa', value: first }, { op: 'add', path: '/compositions/sb', value: second },
          { op: 'add', path: `/compositions/${c}/layers/one`, value: at('one', 0, 3, 'sa') },
          { op: 'add', path: `/compositions/${c}/layers/two`, value: at('two', 3, 5, 'sb') },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'one' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'two' },
        ]);
      }, speckles());
      const clip = await page.waitForSelector('.timeline [data-layer="two"]', { timeout: 10_000 });
      const b = (await clip!.boundingBox())!;
      await page.mouse.click(b.x + b.width * 0.5, b.y + b.height / 2, { button: 'right' });
      await page.waitForFunction(() => [...document.querySelectorAll('.menu .menu-item')].some((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === 'Invisible cut with the shot before'), { timeout: 10_000 });
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === 'Invisible cut with the shot before')!.click());
      await page.waitForFunction(() => { const T = (window as any).__tramme; return !!T.S.doc.peek().compositions[T.S.compId.peek()].layers.two.effects?.length; }, { timeout: 60_000 });
      const two = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.two; });
      // slipped past its still part, so it runs from the cut
      expect(two.props.start).toBeGreaterThanOrEqual(1.1);
      expect(two.effects[0].props).toMatchObject({ kind: 'whip' });
      expect(two.effects[0].props.motion[0]).toBeGreaterThan(400);
      // one change, undone at once
      await page.evaluate(() => (window as any).__tramme.undo());
      const back = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.two; });
      expect([back.props.start, back.effects?.length ?? 0]).toEqual([0, 0]);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 240_000);
});
