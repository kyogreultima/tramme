// The react modifier's curve in the inspector (plan H14.2): what the sound gives around now, drawn under its settings,
// changing with its threshold. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

/** a kick every half second in the low bands, for 4 s */
const frames = 50, analysis = {
  version: 1, kind: 'audio-analysis', duration: 4, rate: 50,
  envelope: { rms: Array(200).fill(0.4), low: Array(200).fill(0.4), mid: Array(200).fill(0.4), high: Array(200).fill(0.4) },
  onsets: [], tempo: 120, beats: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], downbeats: [0, 2], sections: [], bandsRate: 12.5,
  bands: Array.from({ length: 32 }, (_, b) => Array.from({ length: frames }, (_, f) => (b < 5 && f % 6.25 < 2 ? 1 : 0.3))),
};

describe.skipIf(!CHROME)('the react modifier\'s curve', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('is drawn under its settings and follows the threshold', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate((json) => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: '/assets/beat', value: { type: 'json', src: `data:application/json,${encodeURIComponent(json)}` } },
          { op: 'add', path: `/compositions/${c}/layers/logo`, value: { type: 'shape.rect', transform: { position: [640, 360], scale: { $v: [1, 1], $mod: [{ type: 'react', source: 'beat', signal: 'band', low: 40, high: 120, amount: 0.1 }] } }, props: { size: [200, 200] } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'logo' },
        ]);
        T.select(['logo']);
        T.setTime(2);
      }, JSON.stringify(analysis));
      const curve = async () => page.evaluate(() => document.querySelector('svg.react-curve polyline')?.getAttribute('points') ?? '');
      // the transform's scale row opens its modifiers
      await page.waitForFunction(() => !!document.querySelector('svg.react-curve') || [...document.querySelectorAll('.plabel')].some((x) => x.textContent?.trim() === 'Scale'), { timeout: 15_000 });
      if (!(await curve())) await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.prop')].find((r) => r.querySelector('.plabel')?.textContent?.trim() === 'Scale')?.querySelector<HTMLElement>('.mod-toggle, [aria-label*="odifier"], .wand, button[title*="odifier"]')?.click());
      await page.waitForFunction(() => !!document.querySelector('svg.react-curve polyline'), { timeout: 15_000 });
      const ys = (pts: string) => pts.split(' ').map((q) => Number(q.split(',')[1]));
      // the analysis loads with the preview: the curve is drawn again at the next moment
      await page.waitForFunction(() => { const T = (window as any).__tramme; T.setTime(T.S.time?.peek?.() === 2.1 ? 2 : 2.1); const y = (document.querySelector('svg.react-curve polyline')?.getAttribute('points') ?? '').split(' ').map((q) => Number(q.split(',')[1])); return Math.max(...y) - Math.min(...y) > 15; }, { timeout: 20_000, polling: 500 });
      const before = ys(await curve());
      // the kicks show as peaks: the curve is not flat
      expect(Math.max(...before) - Math.min(...before)).toBeGreaterThan(15);
      await page.evaluate(() => { const T = (window as any).__tramme, c = T.S.compId.peek(); T.commit('threshold', [{ op: 'add', path: `/compositions/${c}/layers/logo/transform/scale/$mod/0/threshold`, value: 0.5 }]); });
      await page.waitForFunction((was) => document.querySelector('svg.react-curve polyline')?.getAttribute('points') !== was, { timeout: 10_000 }, before.join());
      const after = ys(await curve());
      // above the threshold the quiet parts are gone: the curve sits on its floor between the kicks
      expect(after.filter((y) => y > 40).length).toBeGreaterThan(before.filter((y) => y > 40).length);
    } finally { await p.close(); }
  }, 180_000);
});
