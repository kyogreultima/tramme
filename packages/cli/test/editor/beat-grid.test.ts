// The beat grid in the timeline (plan L7): the music's beats drawn behind the tracks, one in 1, 2 or 4, and the chosen
// clip put on the nearest beat. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** a second of a quiet tone, as WAV */
function tone(): Buffer {
  const n = 24_000, out = Buffer.alloc(44 + n * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(24_000, 24); out.writeUInt32LE(48_000, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) out.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 220 * i) / 24_000) * 3000), 44 + i * 2);
  return out;
}

describe.skipIf(!CHROME)('beat grid in the timeline', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('draws the beats and puts the chosen clip on one', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 8 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      const put = (path: string, body: Buffer | string, type: string) => fetch(`${editor.url}/api/projects/${p.id}/files/${path}`, { method: 'PUT', body: typeof body === 'string' ? body : new Uint8Array(body), headers: { 'content-type': type, origin: editor.url } });
      expect((await put('assets/song.wav', tone(), 'audio/wav')).ok).toBe(true);
      const analysis = { kind: 'audio-analysis', source: 'song', duration: 1, tempo: 120, beats: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], downbeats: [0, 2], onsets: [], sections: [], rms: [], low: [], mid: [], high: [], rate: 50 };
      expect((await put('assets/analysis/song-analysis.json', JSON.stringify(analysis), 'application/json')).ok).toBe(true);
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), L = `/compositions/${c}/layers`;
        T.commit('setup', [
          { op: 'add', path: '/assets/song', value: { type: 'audio', src: 'assets/song.wav' } },
          { op: 'add', path: '/assets/analysis-song', value: { type: 'json', src: 'assets/analysis/song-analysis.json' } },
          { op: 'add', path: `${L}/music`, value: { type: 'audio', name: 'Song', props: { audio: 'song', loop: true } } },
          { op: 'add', path: `${L}/a`, value: { type: 'shape.rect', name: 'A', in: 1.2, out: 3, props: { size: [100, 100], fill: '#2EC4B6' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'music' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' },
        ]);
        T.select(['a']);
      });
      await page.waitForSelector('.beat-grid');
      const pick = async (label: string) => {
        await page.click('.beat-grid'); await page.waitForSelector('.menu-item');
        await page.evaluate((l) => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.trim() === l)!).click(), label);
        await sleep(300);
      };
      await pick('Every beat');
      expect(await page.$eval('.beat-grid', (b) => b.getAttribute('data-beat-grid'))).toBe('1');
      await page.waitForFunction(() => document.querySelectorAll('.tl-beatbed.grid .beat').length >= 8, { timeout: 20_000 });
      await pick('One beat in 4');
      await page.waitForFunction(() => document.querySelectorAll('.tl-beatbed .beat').length === 2, { timeout: 5000 });
      await pick('Every beat');
      await pick('Put the selection on the beats');
      const at = await page.evaluate(() => { const T = (window as any).__tramme, l = T.S.doc.peek().compositions[T.S.compId.peek()].layers.a; return [l.in, l.out]; });
      expect(at).toEqual([1, 2.8]);
      await pick('Off');
      expect(await page.$('.tl-beatbed.grid')).toBeNull();
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
