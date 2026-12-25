// The Animation section of the inspector and the layer menu's Animate entries, in the real editor
// (plan F2.3): an entrance chosen from its list goes on the layer as one undo, its own settings show
// and change it, an exit and a loop sit beside it, and the layer menu gives a loop to the chosen
// layer. Contributors without Chrome skip it.

import type { Page } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** the animations of a layer as the document has them, read back with the core's motionOf */
const motions = (page: Page, id: string) => page.evaluate((lid) => {
  const T = (window as any).__tramme, d = T.S.doc.peek(), l = d.compositions[T.S.compId.peek()].layers[lid];
  const out: Record<string, string> = {};
  for (const p of Object.values<any>(l.transform ?? {})) for (const m of p?.$mod ?? []) if (m.type === 'motion') out[m.role] = `${m.kind}:${m.duration}`;
  for (const e of l.effects ?? []) if (String(e.id).startsWith('motion-')) out[String(e.id).slice(7)] ??= `${e.props.kind}:${e.props.duration}`;
  return out;
}, id);
const choose = async (page: Page, role: string, label: string) => {
  await page.click(`.motion-role[data-role="${role}"] .prop:not(.sub) .field.select`);
  await page.waitForSelector('.as-menu .menu-item', { timeout: 5000 });
  const ok = await page.evaluate((text) => { const b = [...document.querySelectorAll<HTMLElement>('.as-menu .menu-item')].find((x) => x.textContent?.trim() === text); b?.click(); return !!b; }, label);
  expect(ok, label).toBe(true);
  await sleep(300);
};

describe.skipIf(!CHROME)('the Animation section', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('gives an entrance, an exit and a loop, and the layer menu gives one too', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      // a rectangle, chosen
      const id = await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), d = T.S.doc.peek();
        T.commit('add', [{ op: 'add', path: `/compositions/${c}/layers/box`, value: { type: 'shape.rect', name: 'Box', transform: { position: [640, 360] }, props: { size: [200, 120], fill: '#5B8CFF' } } }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'box' }]);
        T.select(['box']);
        return d ? 'box' : 'box';
      });
      await page.waitForSelector('.motion-role[data-role="in"]', { timeout: 10_000 });
      // an entrance from its list: on the layer, one undo takes it away
      await choose(page, 'in', 'Rise');
      expect(await motions(page, id)).toEqual({ in: 'rise:0.5' });
      await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control');
      await sleep(300);
      expect(await motions(page, id)).toEqual({});
      await choose(page, 'in', 'Rise');
      // its settings show (duration, delay, curve, distance) and change it
      const labels = await page.$$eval('.motion-role[data-role="in"] .prop.sub .plabel', (els) => els.map((e) => e.textContent));
      expect(labels).toEqual(['Duration', 'Delay', 'Curve', 'Distance']);
      const field = await page.$('.motion-role[data-role="in"] .prop.sub input');
      await field!.click({ clickCount: 3 });
      await field!.type('0.8');
      await page.keyboard.press('Enter');
      await sleep(300);
      expect(await motions(page, id)).toEqual({ in: 'rise:0.8' });
      // an exit that is not a move: the reveal effect
      await choose(page, 'out', 'Iris');
      expect(await motions(page, id)).toEqual({ in: 'rise:0.8', out: 'iris:0.6' });
      // the layer menu: Animate…, then a loop
      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.left-head [role=tab]')][0]?.click(); });
      await page.waitForSelector('.tree-row[data-layer="box"]', { timeout: 5000 });
      await page.click('.tree-row[data-layer="box"]', { button: 'right' });
      await page.evaluate(() => { const b = [...document.querySelectorAll<HTMLElement>('.menu-item')].find((x) => x.textContent?.includes('Animate…')); b?.click(); });
      await sleep(300);
      expect(await page.evaluate(() => { const b = [...document.querySelectorAll<HTMLElement>('.menu-item')].find((x) => x.textContent?.trim() === 'Pulse'); b?.click(); return !!b; })).toBe(true);
      await sleep(300);
      expect(await motions(page, id)).toEqual({ in: 'rise:0.8', out: 'iris:0.6', loop: 'pulse:0.5' });
      // taking the exit away from its list
      await choose(page, 'out', 'No exit');
      expect(await motions(page, id)).toEqual({ in: 'rise:0.8', loop: 'pulse:0.5' });
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 300_000);
});
