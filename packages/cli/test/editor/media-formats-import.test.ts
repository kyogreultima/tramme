// The files the editor's player reads (plan N1), made by FFmpeg and imported for real: a Matroska and an MPEG-TS
// video, sounds in Opus, AAC, M4B, OGA and WebM audio, and a video with no extension at all. Each comes in as the
// right kind; the MPEG-TS stream, which does not start at zero, plays from its first picture with its sound in
// place. Contributors without Chrome skip it.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { FFMPEG } from '../../src/media.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const ff = (...args: string[]) => { const r = spawnSync(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', ...args]); if (r.status !== 0) throw new Error(String(r.stderr)); };
const PICTURE = ['-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=2'];
const TONE = ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=2:sample_rate=48000'];

describe.skipIf(!CHROME)('files the player reads', () => {
  let editor: Editor, dir = '';
  beforeAll(async () => { editor = await startEditor(); dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tramme-formats-')); }, 180_000);
  afterAll(async () => { await editor?.stop(); if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

  it('imports each as its kind, and plays an MPEG-TS stream from its first picture', async () => {
    const f = (name: string) => path.join(dir, name);
    ff(...PICTURE, ...TONE, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', f('clip.mkv'));
    ff(...PICTURE, ...TONE, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-f', 'mpegts', f('stream.ts'));
    ff(...TONE, '-c:a', 'libopus', f('voice.opus'));
    ff(...TONE, '-c:a', 'aac', '-f', 'adts', f('voice.aac'));
    ff(...TONE, '-c:a', 'aac', '-f', 'mp4', f('book.m4b'));
    ff(...TONE, '-c:a', 'libvorbis', '-f', 'ogg', f('bed.oga'));
    ff(...TONE, '-c:a', 'libopus', '-f', 'webm', f('bed.weba'));
    ff(...PICTURE, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-f', 'mp4', f('no-extension'));

    const p = await openProject(editor.url, { width: 320, height: 180, duration: 2 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      const input = await page.$('input[type=file]');
      await input!.uploadFile(...['clip.mkv', 'stream.ts', 'voice.opus', 'voice.aac', 'book.m4b', 'bed.oga', 'bed.weba', 'no-extension'].map(f));
      await page.waitForFunction(() => Object.keys((window as any).__tramme.S.doc.peek().assets).length >= 8, { timeout: 60_000 });
      const assets = await page.evaluate(() => Object.fromEntries(Object.values((window as any).__tramme.S.doc.peek().assets as Record<string, { src: string; type: string }>).map((a) => [a.src.split('/').pop(), a.type])));
      expect(assets).toEqual({
        'clip.mkv': 'video', 'stream.ts': 'video', 'voice.opus': 'audio', 'voice.aac': 'audio', 'book.m4b': 'audio', 'bed.oga': 'audio', 'bed.weba': 'audio',
        // no extension: read by its first bytes, kept as what it is
        'no-extension.mp4': 'video',
      });

      // the stream on the timeline: its pictures from its first, two seconds long, its sound at its place
      const id = await page.evaluate(() => Object.entries((window as any).__tramme.S.doc.peek().assets as Record<string, { src: string }>).find(([, a]) => a.src.endsWith('stream.ts'))![0]);
      await page.evaluate((asset) => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('stream', [
          { op: 'add', path: `/compositions/${c}/layers/v`, value: { type: 'video', in: 0, out: 2, props: { video: asset } } },
          { op: 'add', path: `/compositions/${c}/layers/s`, value: { type: 'audio', in: 0, out: 2, props: { audio: asset } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'v' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 's' },
        ]);
      }, id);
      await page.waitForFunction((asset) => { const v = (window as any).__tramme.preview.renderer?.assets.get(asset); return !!v && v.duration > 0; }, { timeout: 30_000 }, id);
      const video = await page.evaluate((asset) => { const v = (window as any).__tramme.preview.renderer.assets.get(asset); return { start: v.start, duration: v.duration }; }, id);
      expect(video.start).toBeGreaterThan(1);
      expect(video.duration).toBeCloseTo(2, 1);
      // its first picture shown at zero, not a frozen one
      await page.evaluate(async (asset) => { await (window as any).__tramme.preview.renderer.assets.get(asset).request(0); }, id);
      expect(await page.evaluate((asset) => (window as any).__tramme.preview.renderer.assets.get(asset).frameAt(0).exact, id)).toBe(true);
      // the sound from the start, as long as the pictures
      const sound = await page.evaluate(async () => { const m = await (window as any).__tramme.mixAudio({ master: false }); const d = m.getChannelData(0), r = m.sampleRate; let a = 0, b = 0; for (let i = 0; i < r * 0.3; i++) a = Math.max(a, Math.abs(d[i])); for (let i = Math.round(r * 1.6); i < r * 1.9; i++) b = Math.max(b, Math.abs(d[i])); return [a, b]; });
      expect(sound[0]).toBeGreaterThan(0.05);
      expect(sound[1]).toBeGreaterThan(0.05);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 300_000);

  it('makes TIFF and BMP pictures into PNG, and refuses the rest with what to do', async () => {
    const f = (name: string) => path.join(dir, name);
    ff('-f', 'lavfi', '-i', 'testsrc2=size=64x48:rate=1:duration=1', '-frames:v', '1', '-pix_fmt', 'rgb24', '-c:v', 'tiff', '-compression_algo', 'lzw', f('scan.tiff'));
    ff('-f', 'lavfi', '-i', 'color=c=orange:size=64x48:rate=1:duration=1', '-frames:v', '1', f('old.bmp'));
    for (const [name, args] of [['film.avi', ['-c:v', 'mpeg4']], ['film.flv', ['-c:v', 'flv1']], ['film.3gp', ['-c:v', 'libx264', '-pix_fmt', 'yuv420p']], ['film.ogv', ['-c:v', 'libtheora']]] as const) {
      try { ff(...PICTURE, ...args, f(name)); } catch { fs.writeFileSync(f(name), 'not made by this FFmpeg'); }
    }
    ff(...TONE, '-c:a', 'pcm_s16be', f('take.aiff'));
    fs.writeFileSync(f('layers.psd'), Buffer.from('8BPS'));
    fs.writeFileSync(f('phone.heic'), Buffer.from('ftypheic'));
    const p = await openProject(editor.url, { width: 320, height: 180, duration: 2 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => document.querySelector<HTMLElement>('[data-tour="left-tab-assets"]')!.click());
      const input = await page.waitForSelector('.panel-body input[type=file][accept]');
      // every message kept as it shows, however short it stays
      await page.evaluate(() => { const w = window as any; w.__said = []; new MutationObserver(() => { for (const x of document.querySelectorAll('.toast')) { const s = x.textContent ?? ''; if (!w.__said.includes(s)) w.__said.push(s); } }).observe(document.body, { childList: true, subtree: true, characterData: true }); });
      await input!.uploadFile(...['scan.tiff', 'old.bmp', 'film.avi', 'film.flv', 'film.3gp', 'film.ogv', 'take.aiff', 'layers.psd', 'phone.heic'].map(f));
      await page.waitForFunction(() => Object.keys((window as any).__tramme.S.doc.peek().assets).length >= 3 && /phone\.heic/.test((window as any).__said.join(' ')), { timeout: 60_000 });
      const assets = await page.evaluate(() => Object.values((window as any).__tramme.S.doc.peek().assets as Record<string, { src: string; type: string }>).map((a) => [a.src.split('/').pop(), a.type]).sort());
      // a 3GP is an MP4 inside: read by its bytes, kept as one
      expect(assets).toEqual([['film.mp4', 'video'], ['old.png', 'image'], ['scan.png', 'image']]);
      const said = (await page.evaluate(() => (window as any).__said as string[])).join('\n');
      for (const name of ['film.avi', 'film.flv', 'film.ogv']) expect(said).toContain(`${name}: this video format does not play in a browser`);
      expect(said).toContain('ffmpeg -i "film.avi" -c:v libx264');
      expect(said).toContain('take.aiff: this sound format does not play in a browser');
      expect(said).toContain('layers.psd: a Photoshop file is not read yet');
      expect(said).toContain('phone.heic: this picture could not be read here');
    } finally { await p.close(); }
  }, 300_000);
});
