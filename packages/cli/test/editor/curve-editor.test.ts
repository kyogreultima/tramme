// The curve editor (plan L2): the speed view, keys snapping to markers, the view framed on chosen keys. Contributors
// without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'puppeteer-core';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** a project whose layer moves from 200 to 1000 in 2 s, a marker at 1.5 s, the curve editor open on its first key */
async function setup(page: Page) {
  await page.evaluate(() => {
    const T = (window as any).__tramme, c = T.S.compId.peek();
    T.commit('setup', [
      { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', transform: { position: { $k: [{ t: 0, v: [200, 360], ease: [0, 0, 0.58, 1] }, { t: 1, v: [600, 360] }, { t: 2, v: [1000, 360] }] } }, props: { size: [100, 100], fill: '#2EC4B6' } } },
      { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' },
      { op: 'add', path: `/compositions/${c}/markers`, value: [{ id: 'm', t: 1.5, label: 'Beat' }] },
    ]);
    T.select(['a']);
    T.S.bottomTab.value = 'graph';
    T.S.keys.value = ['a|transform.position|1'];
  });
  await page.waitForSelector('.graph svg');
  // the notice of a machine without a graphics card covers the bottom of the page here: out of the way
  await page.addStyleTag({ content: '.toast { display: none !important; }' });
}

export const keysOfA = (page: Page) => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.transform.position.$k; });

describe.skipIf(!CHROME)('the curve editor', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('shows the speed, snaps keys to markers and frames the chosen keys', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await setup(page);

      // the speed view: one curve for the position (a point's speed), its keys on it
      await page.click('.graph-modes [data-mode="speed"]');
      await sleep(150);
      expect(await page.$$eval('.speed-view path.speed', (xs) => xs.map((x) => (x as SVGElement).dataset.speed))).toEqual(['a|transform.position']);
      // fast at the start of an ease out, so the curve starts high
      const ys = await page.$eval('.speed-view path.speed', (x) => (x.getAttribute('d') ?? '').split(/[ML]/).filter(Boolean).map((pt) => Number(pt.split(',')[1])));
      expect(ys[1]).toBeLessThan(ys[Math.floor(ys.length * 0.3)]);

      // a key dragged near the marker lands on it
      const key = await page.$('.speed-view rect[data-key="a|transform.position|1"]');
      const kb = (await key!.boundingBox())!;
      const keyX = kb.x + kb.width / 2, keyY = kb.y + kb.height / 2;
      // the key is at 1 s; the marker at 1.5 s; the view spans the keys (0 to 2 s) with margins: half a second is a quarter of the keys' span
      const span = await page.evaluate(() => { const r = document.querySelectorAll('.speed-view rect[data-key]'); const xs = [...r].map((x) => x.getBoundingClientRect().x + x.getBoundingClientRect().width / 2); return xs[2] - xs[0]; });
      await page.mouse.move(keyX, keyY);
      await page.mouse.down();
      await page.mouse.move(keyX + span / 4 + 3, keyY, { steps: 6 });
      await page.mouse.up();
      await sleep(200);
      expect((await keysOfA(page))[1].t).toBe(1.5);

      // framed on the chosen key, then back
      await page.click('.graph-frame');
      await sleep(150);
      const framedSpan = await page.evaluate(() => [...document.querySelectorAll('.speed-view rect[data-key]')].filter((x) => { const r = x.getBoundingClientRect(), s = document.querySelector('.graph svg')!.getBoundingClientRect(); return r.x >= s.x && r.x <= s.right; }).length);
      // the key at 1.5 s framed: the one at the start falls outside the view
      expect(framedSpan).toBeLessThan(3);
      await page.click('.graph-frame');
      await sleep(150);
      expect(await page.$eval('.graph-frame', (x) => x.textContent)).toBe('Frame the chosen keys');
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);

  it('shows and sets a segment\'s handles as a length and an angle', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await setup(page);
      await page.evaluate(() => { (window as any).__tramme.S.keys.value = ['a|transform.position|0']; });
      await page.waitForSelector('.handle-fields');
      // the first segment eases out [0, 0, 0.58, 1]: leaving flat with no length, arriving at 42 %
      const fields = () => page.$$eval('.handle-field input', (xs) => xs.map((x) => (x as HTMLInputElement).value));
      expect(await fields()).toEqual(['0', '0', '42', '0']);
      // the leaving handle set to 30 % at 20°
      const inputs = await page.$$('.handle-field input');
      await inputs[0].click({ count: 3 }); await page.keyboard.type('30'); await page.keyboard.press('Enter');
      await sleep(150);
      const again = await page.$$('.handle-field input');
      await again[1].click({ count: 3 }); await page.keyboard.type('20'); await page.keyboard.press('Enter');
      await sleep(150);
      const ease = (await keysOfA(page))[0].ease as number[];
      expect(ease[0]).toBeCloseTo(0.3);
      expect(ease[1]).toBeCloseTo(0.3 * Math.tan((20 * Math.PI) / 180), 2);
      expect(ease.slice(2)).toEqual([0.58, 1]);
      // dragging a handle shows its numbers
      const h = await page.$('.graph svg circle.handle');
      const hb = (await h!.boundingBox())!;
      await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
      await page.mouse.down();
      await page.mouse.move(hb.x + 30, hb.y - 10, { steps: 4 });
      expect(await page.$eval('.handle-readout', (x) => x.textContent)).toMatch(/% · -?\d+(\.\d)?°/);
      await page.mouse.up();
      await sleep(100);
      expect(await page.$('.handle-readout')).toBeNull();
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);

  it('moves, stretches and amplifies the chosen keys with the box around them', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await setup(page);
      // only X: the Y channel hidden keeps the box on the X values (200, 600, 1000)
      await page.evaluate(() => { (window as any).__tramme.S.keys.value = ['a|transform.position|1', 'a|transform.position|2']; });
      await page.evaluate(() => { const b = [...document.querySelectorAll<HTMLElement>('.graph-side button')].find((x) => x.textContent?.endsWith(' Y')); b?.click(); });
      await page.waitForSelector('.key-box-body');
      const box = async (side: string) => (await (await page.$(side === 'body' ? '.key-box-body' : `.key-box-side[data-side="${side}"]`))!.boundingBox())!;
      const drag = async (side: string, dx: number, dy: number) => {
        // the top side grabbed near its left end: the bar of curves floats over the top of the view
        const b = await box(side), x = side === 'top' || side === 'bottom' ? b.x + 12 : b.x + b.width / 2, y = b.y + b.height / 2;
        await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 6 }); await page.mouse.up();
        await sleep(200);
      };
      const pxPerSecond = await page.evaluate(() => { const r = [...document.querySelectorAll('.graph svg rect.key[data-key]')].map((x) => x.getBoundingClientRect().x); return Math.abs(r[2] - r[1]); });
      // moved half a second later
      await drag('body', pxPerSecond / 2, 0);
      let k = await keysOfA(page);
      expect([k[1].t, k[2].t]).toEqual([1.5, 2.5]);
      // stretched from its left side: the right key goes further
      await drag('right', pxPerSecond, 0);
      k = await keysOfA(page);
      expect(k[1].t).toBe(1.5);
      expect(k[2].t).toBeGreaterThan(3.2);
      // amplified from the bottom: the top key's value rises, the bottom one stays
      await drag('top', 0, -40);
      k = await keysOfA(page);
      expect(k[1].v[0]).toBeCloseTo(600, 0);
      expect(k[2].v[0]).toBeGreaterThan(1000);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);

  it('smooths, simplifies and carries a curve to another property', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await setup(page);
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('fade', [{ op: 'add', path: `/compositions/${c}/layers/a/transform/opacity`, value: { $k: [{ t: 0, v: 0 }, { t: 3, v: 1 }] } }]);
        T.S.keys.value = ['a|transform.position|0', 'a|transform.position|1', 'a|transform.position|2'];
      });
      await sleep(200);
      const tool = (id: string) => page.click(`.graph-tools [data-tool="${id}"]`);
      // smoothed: the middle key leaves as fast as it arrives, the ends flat
      await tool('smooth');
      await sleep(150);
      let k = await keysOfA(page);
      expect(k[0].ease[1]).toBe(0);
      expect(k[1].ease[1]).toBeGreaterThan(0);
      // simplified: the middle key of a straight line at an even pace goes, as smoothing kept its pace
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('straight', [{ op: 'replace', path: `/compositions/${c}/layers/a/transform/position/$k`, value: [{ t: 0, v: [200, 360] }, { t: 1, v: [600, 360] }, { t: 2, v: [1000, 360] }] }]);
        T.S.keys.value = ['a|transform.position|1'];
      });
      await tool('simplify');
      await sleep(150);
      k = await keysOfA(page);
      expect(k.map((x: { t: number }) => x.t)).toEqual([0, 2]);
      // the opacity's curve carried to the rotation? another kind of value refused; to itself shifted: from the playhead
      await page.evaluate(() => { const T = (window as any).__tramme; T.S.keys.value = ['a|transform.opacity|0']; T.setTime(0.5); });
      await sleep(100);
      await tool('copyCurve');
      await page.evaluate(() => { (window as any).__tramme.S.keys.value = ['a|transform.position|0']; });
      await sleep(100);
      await tool('pasteCurve');
      await sleep(150);
      expect((await keysOfA(page)).map((x: { t: number }) => x.t)).toEqual([0, 2]);
      await page.evaluate(() => { (window as any).__tramme.S.keys.value = ['a|transform.opacity|1']; });
      await sleep(100);
      await tool('pasteCurve');
      await sleep(150);
      const op = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.transform.opacity.$k; });
      expect(op).toEqual([{ t: 0.5, v: 0 }, { t: 3.5, v: 1 }]);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
