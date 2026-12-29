// The sound sent apart (plan M14), exported for real: the stems in a ZIP beside the mix, each WAV with the
// composition's markers as cue points or starting with the same beep two seconds before the film; and a film
// whose voice and music are sound tracks of their own after the mix. Contributors without Chrome skip it.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'puppeteer-core';
import { CHROME } from '../../src/browser.ts';
import { FFMPEG } from '../../src/media.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

/** a mono 16-bit WAV: a tone of `hz` for `seconds` */
function tone(hz: number, seconds: number): Uint8Array<ArrayBuffer> {
  const rate = 48000, n = rate * seconds, out = Buffer.alloc(44 + n * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) out.writeInt16LE(Math.round(0.3 * Math.sin(2 * Math.PI * hz * i / rate) * 32767), 44 + i * 2);
  return new Uint8Array(out);
}

/** the files of a ZIP, read from its central directory */
function unzip(b: Buffer): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  let end = b.length - 22;
  while (end >= 0 && b.readUInt32LE(end) !== 0x06054b50) end--;
  let o = b.readUInt32LE(end + 16);
  for (let i = 0, n = b.readUInt16LE(end + 10); i < n; i++) {
    const method = b.readUInt16LE(o + 10), size = b.readUInt32LE(o + 20), nameLen = b.readUInt16LE(o + 28), extra = b.readUInt16LE(o + 30), comment = b.readUInt16LE(o + 32), local = b.readUInt32LE(o + 42);
    const name = b.subarray(o + 46, o + 46 + nameLen).toString('utf8');
    const at = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28), data = b.subarray(at, at + size);
    out.set(name, method === 8 ? zlib.inflateRawSync(data) : Buffer.from(data));
    o += 46 + nameLen + extra + comment;
  }
  return out;
}

/** a WAV's chunks by id */
function chunks(b: Buffer): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  for (let o = 12; o + 8 <= b.length;) { const size = b.readUInt32LE(o + 4); out.set(b.toString('latin1', o, o + 4), b.subarray(o + 8, o + 8 + size)); o += 8 + size + (size & 1); }
  return out;
}

async function exportOnce(page: Page): Promise<void> {
  await page.evaluate(() => { const b = [...document.querySelectorAll<HTMLElement>('button')].find((x) => /^Export/.test(x.getAttribute('title') ?? '') || x.textContent?.trim() === 'Export'); b!.click(); });
  await page.waitForSelector('.export-go .btn.primary', { timeout: 20_000 });
}
const saved = (page: Page) => page.waitForFunction(() => /Saved/.test(document.querySelector('[data-tour=project]')?.textContent ?? ''), { timeout: 20_000 });

describe.skipIf(!CHROME)('the sound sent apart', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('writes the stems with their marks, and the film with a track for each', async () => {
    const p = await openProject(editor.url, { width: 320, height: 180, duration: 2 });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tramme-stems-'));
    try {
      const { page } = p;
      for (const [name, hz] of [['voice', 220], ['music', 440]] as const) expect((await fetch(`${editor.url}/api/projects/${p.id}/files/assets/${name}.wav`, { method: 'PUT', body: tone(hz, 2), headers: { 'content-type': 'audio/wav', origin: editor.url } })).ok).toBe(true);
      // the film kept in memory, not asked where to go
      await page.evaluateOnNewDocument(() => { delete (window as any).showSaveFilePicker; });
      await page.evaluate((id) => {
        localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' }));
        localStorage.setItem(`tramme.export.${id}`, JSON.stringify({ stems: true, syncMarks: 'markers', stemTracks: true }));
      }, p.id);
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('sound', [
          { op: 'add', path: '/assets/voice', value: { type: 'audio', src: 'assets/voice.wav' } },
          { op: 'add', path: '/assets/music', value: { type: 'audio', src: 'assets/music.wav' } },
          { op: 'add', path: `/compositions/${c}/layers/v`, value: { type: 'audio', in: 0, out: 2, props: { audio: 'voice', role: 'voice' } } },
          { op: 'add', path: `/compositions/${c}/layers/m`, value: { type: 'audio', in: 0, out: 2, props: { audio: 'music', role: 'music' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'v' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'm' },
          { op: 'add', path: `/compositions/${c}/markers`, value: [{ id: 'k1', t: 0.5, label: 'Hit' }, { id: 'k2', t: 1.5 }] },
        ]);
      });
      await saved(page);
      const run = async (format: string, out: string, ui?: () => Promise<void>) => {
        await exportOnce(page);
        const before = await page.evaluate(() => (window as any).__tramme.exportQueue.jobs.length);
        await page.evaluate((f) => { [...document.querySelectorAll<HTMLElement>('.export-formats button')].find((b) => b.querySelector('span')?.textContent === f)!.click(); }, format);
        await ui?.();
        await page.evaluate(() => { [...document.querySelectorAll<HTMLButtonElement>('.export-go .btn.primary')].at(-1)!.click(); });
        await page.waitForFunction((n) => { const j = (window as any).__tramme.exportQueue.jobs; return j.length > n && ['done', 'error'].includes(j.at(-1).status); }, { timeout: 120_000 }, before);
        const got = await page.evaluate(async () => {
          const job = (window as any).__tramme.exportQueue.jobs.at(-1);
          if (job.status !== 'done') return { error: String(job.error), b64: '' };
          const bytes = new Uint8Array(await job.result.blob.arrayBuffer());
          let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
          return { error: '', b64: btoa(s) };
        });
        expect(got.error).toBe('');
        const file = path.join(dir, out);
        fs.writeFileSync(file, Buffer.from(got.b64, 'base64'));
        await page.keyboard.press('Escape');
        return file;
      };

      // the stems with the markers as cue points
      const zip = unzip(fs.readFileSync(await run('Sound', 'stems.zip')));
      expect([...zip.keys()].sort()).toEqual(['mix.wav', 'music.wav', 'voice.wav']);
      for (const wav of zip.values()) {
        const c = chunks(wav);
        expect(c.get('cue ')!.readUInt32LE(0)).toBe(2);
        expect(c.get('cue ')!.readUInt32LE(4 + 20)).toBe(24000);
        expect(c.get('LIST')!.toString('latin1')).toContain('Hit');
        expect(c.get('data')!.length).toBe(2 * 48000 * 2 * 2);
      }

      // the beep: two seconds before the film in every file
      await page.evaluate((id) => { localStorage.setItem(`tramme.export.${id}`, JSON.stringify({ stems: true, syncMarks: 'pop' })); }, p.id);
      await p.open();
      const popped = unzip(fs.readFileSync(await run('Sound', 'popped.zip')));
      for (const wav of popped.values()) {
        const data = chunks(wav).get('data')!, frames = data.length / 4;
        expect(frames).toBe(4 * 48000);
        // a beep in the first frame, silence until the film
        let first = 0, gap = 0;
        for (let i = 0; i < 1920; i++) first = Math.max(first, Math.abs(data.readInt16LE(i * 4)));
        for (let i = 1920 + 10; i < 2 * 48000 - 10; i++) gap = Math.max(gap, Math.abs(data.readInt16LE(i * 4)));
        expect(first).toBeGreaterThan(2000);
        expect(gap).toBe(0);
      }

      // the film: the mix, then the voice and the music each as a track, asked in the film's settings
      const film = await run('MP4 · H.264', 'film.mp4', async () => {
        const on = await page.evaluate(() => { const b = document.querySelector<HTMLElement>('[title^="The voice, the music"] [role=switch]')!; b.closest('details')?.setAttribute('open', ''); if (b.getAttribute('aria-checked') !== 'true') b.click(); return b; });
        await page.waitForFunction(() => document.querySelector('[title^="The voice, the music"] [role=switch]')?.getAttribute('aria-checked') === 'true');
        void on;
      });
      const probe = spawnSync(FFMPEG, ['-hide_banner', '-i', film], { encoding: 'utf8' }).stderr;
      const audio = probe.split('\n').filter((l) => /Stream #0:\d+.*Audio/.test(l));
      expect(audio.length).toBe(3);
      expect(probe).toMatch(/title\s*:\s*Voice/);
      expect(probe).toMatch(/title\s*:\s*Music/);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  }, 300_000);
});
