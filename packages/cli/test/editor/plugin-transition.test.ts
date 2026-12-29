// A transition a project plugin brings (plan G1.2), in the real editor: offered in the cut's menu and in the
// Library's Transitions tab, put on the cut, changed for a built-in one keeping its length, stretched by its
// band. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const IRIS = `export const meta = { name: 'iris', version: '1.0.0', api: 1 };
export const effects = [{
  type: 'demo.iris', title: 'Iris', category: 'Transitions', stage: 'layer', transition: true,
  props: { from: { type: 'layer', default: null, nullable: true }, duration: { type: 'number', default: 0.6, min: 0.04 }, sound: { type: 'bool', default: true } },
  gl: { code: 'vec4 effect(vec2 uv) { float p = clamp(uLayerTime / max(u_duration, 0.001), 0.0, 1.0); return distance(uv, vec2(0.5)) < p ? texture(uImage, uv) : texture(u_from, uv); }' },
}];
`;

describe.skipIf(!CHROME)('a transition of a plugin', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('is put by the cut\'s menu and the Library, changed keeping its length, stretched by its band', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await fetch(`${editor.url}/api/projects/${p.id}/files/plugins/iris.js`, { method: 'PUT', headers: { origin: editor.url, 'content-type': 'text/javascript' }, body: IRIS });
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), d = T.S.doc.peek(), comp = d.compositions[c];
        const rect = (fill: string, t0: number, t1: number) => ({ type: 'shape.rect', in: t0, out: t1, transform: { position: [comp.width / 2, comp.height / 2] }, props: { size: [comp.width, comp.height], fill } });
        T.commit('setup', [
          { op: 'add', path: '/assets/iris', value: { type: 'module', src: 'plugins/iris.js', name: 'Iris' } },
          { op: 'add', path: '/plugins', value: ['iris'] },
          { op: 'add', path: `/compositions/${c}/layers/one`, value: rect('#2EC4B6', 0, 2) },
          { op: 'add', path: `/compositions/${c}/layers/two`, value: rect('#FF4F79', 2, 4) },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'one' },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'two' },
        ]);
      });
      await page.waitForFunction(() => (window as any).__tramme.S.registry.peek().hasEffect('demo.iris'), { timeout: 30_000 });
      const fx = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.two.effects?.[0] ?? null; });
      const menu = async (label: string) => {
        await page.waitForFunction((l) => [...document.querySelectorAll('.menu .menu-item')].some((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === l), { timeout: 10_000 }, label);
        await page.evaluate((l) => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === l)!.click(), label);
      };
      const clipMenu = async () => {
        const clip = await page.waitForSelector('.timeline [data-layer="two"]', { timeout: 10_000 });
        const b = (await clip!.boundingBox())!;
        await page.mouse.click(b.x + b.width * 0.6, b.y + b.height / 2, { button: 'right' });
      };

      // the cut's menu offers it beside the built-in ones
      await clipMenu();
      await menu('Transition from the shot before…');
      await menu('Iris');
      expect(await fx()).toMatchObject({ type: 'demo.iris', props: { from: 'one', duration: 0.5 } });
      // changed for a built-in one: its length kept
      await clipMenu();
      await menu('Change the transition…');
      await menu('Push');
      expect(await fx()).toMatchObject({ type: 'fx.transition', props: { from: 'one', duration: 0.5, kind: 'push' } });
      // the Library's Transitions tab: its tile puts it on the chosen clip
      await page.evaluate(() => (window as any).__tramme.select(['two']));
      await page.evaluate(() => { document.querySelector<HTMLElement>('[data-tour="left-tab-library"]')?.click(); });
      await page.waitForSelector('.shelf-tabs', { timeout: 20_000 });
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.shelf-tabs .chip')].find((x) => x.textContent?.trim() === 'Transitions')!.click());
      await page.waitForFunction(() => [...document.querySelectorAll('.shelf-name')].some((x) => x.textContent === 'Iris'), { timeout: 20_000 });
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.shelf-pick')].find((x) => x.querySelector('.shelf-name')?.textContent === 'Iris')!.click());
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.two.effects?.[0]?.type === 'demo.iris'; }, { timeout: 10_000 });
      // stretched by its band: longer, still the iris
      const edge = await page.waitForSelector('.timeline [data-layer="two"] .tr-edge:not(.left)', { timeout: 10_000 });
      const b = (await edge!.boundingBox())!;
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2 + 60, b.y + b.height / 2, { steps: 6 });
      await page.mouse.up();
      const stretched = await fx();
      expect(stretched.type).toBe('demo.iris');
      expect(stretched.props.duration).toBeGreaterThan(0.5);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 240_000);
});
