// A sound clip's fades with the mouse (plan M2): a double-click puts the fade of the settings, a right click
// chooses its shape, a drag sets its length, and the curve is drawn over the waveform.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** two seconds of a quiet tone, as WAV */
function tone(): Uint8Array<ArrayBuffer> {
  const n = 48_000, out = Buffer.alloc(44 + n * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(24_000, 24); out.writeUInt32LE(48_000, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) out.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 220 * i) / 24_000) * 3000), 44 + i * 2);
  return new Uint8Array(out);
}

describe.skipIf(!CHROME)('clip fades', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('puts, shapes and drags a clip\'s fades', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 8 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      expect((await fetch(`${editor.url}/api/projects/${p.id}/files/assets/song.wav`, { method: 'PUT', body: tone(), headers: { 'content-type': 'audio/wav', origin: editor.url } })).ok).toBe(true);
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en', fadeSeconds: 0.4, fadeCurve: 'sCurve' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: '/assets/song', value: { type: 'audio', src: 'assets/song.wav' } },
          { op: 'add', path: `/compositions/${c}/layers/s`, value: { type: 'audio', name: 'Song', in: 1, out: 5, props: { audio: 'song' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 's' },
        ]);
      });
      await sleep(400);
      const props = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.s.props; });
      const handle = (side: 'in' | 'out') => `.clip[data-layer="s"] .fade-h[data-fade="${side}"]`;
      await page.waitForSelector(handle('in'));

      // a double-click puts the fade of the settings, in their shape; a second takes it away
      await page.click(handle('in'), { count: 2 });
      await sleep(250);
      expect(await props()).toMatchObject({ fadeIn: 0.4, fadeCurve: 'sCurve' });
      expect(await page.$eval('.clip[data-layer="s"] .fade-curve.l', (e) => e.getAttribute('data-fade-curve'))).toBe('sCurve');
      await page.click(handle('in'), { count: 2 });
      await sleep(250);
      expect((await props()).fadeIn).toBe(0);
      expect(await page.$('.clip[data-layer="s"] .fade-curve.l')).toBeNull();
      await page.click(handle('in'), { count: 2 });
      await sleep(250);

      // a right click chooses the shape of both, and the curve drawn follows
      await page.click(handle('in'), { button: 'right' });
      await page.waitForSelector('.menu-item');
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.trim().startsWith('Equal power'))!).click());
      await sleep(250);
      expect((await props()).fadeCurve).toBe('equalPower');
      expect(await page.$eval('.clip[data-layer="s"] .fade-curve.l', (e) => e.getAttribute('data-fade-curve'))).toBe('equalPower');
      // the curve rises the way the shape does: halfway along, at 71 % of the height
      const mid = await page.$eval('.clip[data-layer="s"] .fade-curve.l .edge', (e) => (e as SVGPathElement).getPointAtLength((e as SVGPathElement).getTotalLength() / 2).y);
      expect(mid).toBeLessThan(45);

      // a drag from the right edge sets the fade out
      const box = (await (await page.$(handle('out')))!.boundingBox())!;
      const k = await page.$eval('.clip[data-layer="s"]', (e) => e.getBoundingClientRect().width / 4);
      await page.mouse.move(box.x + box.width - 2, box.y + 3);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width - 2 - k * 0.5, box.y + 3, { steps: 6 });
      await page.mouse.up();
      await sleep(250);
      expect((await props()).fadeOut).toBeCloseTo(0.5, 1);
      expect(await page.$eval('.clip[data-layer="s"] .fade-curve.r', (e) => e.getAttribute('data-fade-curve'))).toBe('equalPower');

      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
