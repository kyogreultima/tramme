// Seeing and hearing the sound (plan M10): a clipped file's waveform in decibels with its clipped parts red, its
// spectrogram, the mixer's momentary and integrated loudness while playing and a passage measured, and the export's
// loudness against the platforms with a press to aim at one. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 4 s: a tone, quiet for 2 s then pushed into clipping */
function song(): Uint8Array<ArrayBuffer> {
  const rate = 48000, n = rate * 4, out = Buffer.alloc(44 + n * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) { const t = i / rate, a = t < 2 ? 0.05 : 1.5; out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, a * Math.sin(2 * Math.PI * 330 * t))) * 32767), 44 + i * 2); }
  return new Uint8Array(out);
}

describe.skipIf(!CHROME)('seeing and hearing the sound', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('shows the waveform, the spectrogram, the loudness and the platforms', async () => {
    const p = await openProject(editor.url, { width: 320, height: 180, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      expect((await fetch(`${editor.url}/api/projects/${p.id}/files/assets/song.wav`, { method: 'PUT', body: song(), headers: { 'content-type': 'audio/wav', origin: editor.url } })).ok).toBe(true);
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en', waveView: 'log' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: '/assets/song', value: { type: 'audio', src: 'assets/song.wav', name: 'song' } },
          { op: 'add', path: `/compositions/${c}/layers/s`, value: { type: 'audio', name: 'Song', in: 0, out: 4, props: { audio: 'song', role: 'music' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 's' },
        ]);
      });
      // the waveform in decibels, its clipped half red
      await page.waitForSelector('.clip[data-layer="s"] svg[data-wave="log"] .wave-clip', { timeout: 30_000 });
      const red = await page.$$eval('.clip[data-layer="s"] .wave-clip', (rects) => rects.map((r) => Number(r.getAttribute('x'))));
      const clipW = await page.$eval('.clip[data-layer="s"] svg[data-wave]', (e) => Number(e.getAttribute('viewBox')!.split(' ')[2]));
      expect(Math.min(...red)).toBeGreaterThan(clipW * 0.45);

      // its spectrogram: a bright line at 330 Hz
      await page.evaluate(() => (window as any).__tramme.setPrefs({ waveView: 'spectrogram' }));
      await page.waitForSelector('.clip[data-layer="s"] canvas[data-spectrogram]', { timeout: 30_000 });
      await sleep(300);
      const lit = await page.$eval('.clip[data-layer="s"] canvas[data-spectrogram]', (c) => { const g = (c as HTMLCanvasElement).getContext('2d')!, d = g.getImageData(0, 0, (c as HTMLCanvasElement).width, (c as HTMLCanvasElement).height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200) n++; return n; });
      expect(lit).toBeGreaterThan(20);

      // the mixer: momentary and integrated loudness while playing, a passage measured
      await page.evaluate(() => { const T = (window as any).__tramme; T.S.bottomTab.value = 'mixer'; T.setTime(0); T.S.playing.value = true; });
      await page.waitForFunction(() => /LUFS/.test(document.querySelector('[data-integrated]')?.textContent ?? ''), { timeout: 20_000 });
      expect(await page.$eval('[data-momentary]', (e) => e.textContent)).toMatch(/-?\d+\.\d LUFS/);
      await page.evaluate(() => { const T = (window as any).__tramme; T.S.playing.value = false; T.S.loopRange.value = [2, 4]; });
      await page.waitForFunction(() => /2\.0.4\.0/.test(document.querySelector('[data-measure]')?.textContent ?? ''));
      await page.click('[data-measure]');
      await page.waitForSelector('[data-measured]', { timeout: 30_000 });
      const passage = await page.$eval('[data-measured]', (e) => e.textContent ?? '');
      // the loud half alone: a tone clipped near full scale reads above -6 LUFS
      expect(Number(/(-?\d+\.\d) LUFS/.exec(passage)![1])).toBeGreaterThan(-6);
      expect(await page.evaluate(() => { (window as any).__tramme.S.loopRange.value = null; return true; })).toBe(true);

      // the export against the platforms: brought to -14 LUFS as the composition asks by default, right for YouTube, too
      // loud for television and a podcast; aiming at the podcast sets its loudness
      await page.evaluate(() => { (window as any).__tramme.S.bottomTab.value = 'timeline'; });
      const exportBtn = await page.evaluateHandle(() => [...document.querySelectorAll<HTMLElement>('button')].find((b) => /^Export/.test(b.getAttribute('title') ?? '') || /^Export$/.test(b.textContent?.trim() ?? '')));
      await (exportBtn as any).click();
      await page.waitForSelector('[data-loudness-check] [data-measure-export]', { timeout: 20_000 });
      await page.click('[data-loudness-check] [data-measure-export]');
      await page.waitForSelector('[data-platform="youtube"]', { timeout: 30_000 });
      expect(await page.$eval('[data-platform="youtube"]', (e) => e.getAttribute('data-verdict'))).toBe('ok');
      expect(await page.$eval('[data-platform="tv"]', (e) => e.getAttribute('data-verdict'))).toBe('loud');
      await page.click('[data-platform="podcast"] [data-aim]');
      await sleep(200);
      expect(await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].sound?.loudness; })).toBe(-16);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 240_000);
});
