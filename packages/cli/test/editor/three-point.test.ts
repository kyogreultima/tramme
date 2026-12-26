// Three-point editing from the source monitor (plan L17.2): the source's in point and the timeline's in and out
// marks are enough, the part's length following the timeline's; the chosen clip replaced from the in point, its length
// kept. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** six seconds of a quiet tone, as WAV */
function tone(): Uint8Array<ArrayBuffer> {
  const n = 6 * 8000, out = Buffer.alloc(44 + n * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(8000, 24); out.writeUInt32LE(16000, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) out.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 220 * i) / 8000) * 3000), 44 + i * 2);
  return new Uint8Array(out);
}

describe.skipIf(!CHROME)('three-point editing', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('places a part from three marks and replaces a clip', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 10 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      expect((await fetch(`${editor.url}/api/projects/${p.id}/files/assets/song.wav`, { method: 'PUT', body: tone(), headers: { 'content-type': 'audio/wav', origin: editor.url } })).ok).toBe(true);
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: '/assets/song', value: { type: 'audio', src: 'assets/song.wav', name: 'Song' } },
          { op: 'add', path: `/compositions/${c}/tracks`, value: [{ id: 'v1', kind: 'video' }, { id: 'a1', kind: 'audio' }] },
          { op: 'add', path: `/compositions/${c}/markers`, value: [{ id: 'in', t: 2, kind: 'in' }, { id: 'out', t: 4, kind: 'out' }] },
        ]);
      });
      await sleep(300);
      await page.click('[data-tour="left-tab-assets"]');
      await page.waitForSelector('.list-row[title="assets/song.wav"]');
      await page.click('.list-row[title="assets/song.wav"]', { button: 'right' });
      await page.waitForSelector('.menu .menu-item');
      for (const it of await page.$$('.menu .menu-item')) if ((await it.evaluate((e) => e.textContent ?? '')).includes('Open in the source monitor')) { await it.click(); break; }
      await page.waitForSelector('.source-monitor audio');
      await page.waitForFunction(() => Number.isFinite((document.querySelector('.source-monitor audio') as HTMLAudioElement)?.duration));
      // the source's in point at 1 s, no out point: the timeline's marks give the length (2 s)
      await page.$eval('.source-monitor audio', (e) => { (e as HTMLAudioElement).currentTime = 1; });
      await sleep(200);
      await page.focus('.source-monitor');
      await page.keyboard.press('i');
      await sleep(150);
      expect(await page.$eval('[data-source-insert]', (e) => (e as HTMLButtonElement).disabled)).toBe(false);
      await page.click('[data-source-overwrite]');
      await sleep(600);
      const placed = await page.evaluate(() => { const T = (window as any).__tramme; const L = T.S.doc.peek().compositions[T.S.compId.peek()].layers; return Object.values(L).map((l: any) => ({ in: l.in, out: l.out, start: l.props?.start, audio: l.props?.audio })); });
      expect(placed).toHaveLength(1);
      expect(placed[0].in).toBeCloseTo(2, 2);
      expect(placed[0].out).toBeCloseTo(4, 2);
      expect(placed[0].start).toBeCloseTo(1, 2);

      // the chosen clip replaced from a new in point, its length kept
      await page.$eval('.source-monitor audio', (e) => { (e as HTMLAudioElement).currentTime = 3; });
      await sleep(200);
      await page.focus('.source-monitor');
      await page.keyboard.press('i');
      await sleep(150);
      await page.click('[data-source-replace]');
      await sleep(300);
      const after = await page.evaluate(() => { const T = (window as any).__tramme; const L = T.S.doc.peek().compositions[T.S.compId.peek()].layers; return Object.values(L).map((l: any) => ({ in: l.in, out: l.out, start: l.props?.start })); });
      expect(after[0].start).toBeCloseTo(3, 2);
      expect(after[0].in).toBeCloseTo(2, 2);
      expect(after[0].out).toBeCloseTo(4, 2);
    } finally { await p.close(); }
  }, 120_000);
});
