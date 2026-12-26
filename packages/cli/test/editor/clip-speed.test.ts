// A clip's speed from its menu in the timeline (plan L14): another speed with its length following, reversed, ramping.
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

describe.skipIf(!CHROME)('clip speed', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('sets a speed, reverses and ramps a clip from its menu', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 8 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      expect((await fetch(`${editor.url}/api/projects/${p.id}/files/assets/song.wav`, { method: 'PUT', body: tone(), headers: { 'content-type': 'audio/wav', origin: editor.url } })).ok).toBe(true);
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: '/assets/song', value: { type: 'audio', src: 'assets/song.wav' } },
          { op: 'add', path: `/compositions/${c}/layers/s`, value: { type: 'audio', name: 'Song', in: 1, out: 3, props: { audio: 'song' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 's' },
        ]);
        T.setTime(2);
      });
      await sleep(400);
      const layer = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.s; });
      const pick = async (...labels: string[]) => {
        await page.click('.clip[data-layer="s"]', { button: 'right', offset: { x: 10, y: 8 } });
        for (const l of labels) { await page.waitForSelector('.menu-item'); await page.evaluate((x) => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.trim().startsWith(x))!).click(), l); await sleep(250); }
      };
      await pick('Speed', '200 %');
      expect(await layer()).toMatchObject({ in: 1, out: 2, props: { rate: 2 } });
      await page.evaluate(() => (window as any).__tramme.setTime(1.5));
      await pick('Speed', 'Reverse');
      expect((await layer()).props).toMatchObject({ rate: -2, start: 2 });
      await pick('Speed', 'Speed up over the next second');
      expect((await layer()).props.rate).toEqual({ $k: [{ t: 1.5, v: -2 }, { t: 2, v: -4 }] });
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
