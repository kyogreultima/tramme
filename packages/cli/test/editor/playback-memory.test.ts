// Memory during playback (plan E14): the real editor (`pnpm dev:local`) plays a film with a video, a
// picture, a sound, text and particles in a loop for 30 minutes of its clock (the page's clock runs 30
// times faster, so it takes a minute). What the page keeps alive (packages/cli/test/live-objects.ts)
// after three minutes of play is what it keeps after thirty. Contributors without Chrome skip it.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { FFMPEG } from '../../src/media.ts';
import { beepWav } from '../../../../apps/editor/test/known-film.ts';
import { GC_ARGS, grew, installLiveObjects, liveObjects } from '../live-objects.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const SPEED = 30;

describe.skipIf(!CHROME)('playback', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('30 minutes of playback keep no more than 3 minutes did', async () => {
    const p = await openProject(editor.url, { width: 640, height: 360, duration: 4 }, undefined, { args: GC_ARGS });
    try {
      // the media, written in the project as an upload would
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tramme-playback-'));
      execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=4', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', path.join(dir, 'clip.mp4')]);
      const files: Record<string, Buffer> = { 'clip.mp4': fs.readFileSync(path.join(dir, 'clip.mp4')), 'pic.png': await sharp({ create: { width: 256, height: 256, channels: 3, background: '#3a7' } }).png().toBuffer(), 'beep.wav': beepWav(1, 4) };
      fs.rmSync(dir, { recursive: true, force: true });
      for (const [name, body] of Object.entries(files)) {
        const r = await fetch(`${editor.url}/api/projects/${p.id}/files/assets/${name}`, { method: 'PUT', body: new Uint8Array(body), headers: { origin: editor.url } });
        expect(r.ok, `${name}: HTTP ${r.status}`).toBe(true);
      }
      const ok = await p.page.evaluate(() => {
        const T = (window as any).__tramme, root = T.S.doc.peek().root, at = `/compositions/${root}`;
        return T.commit('media', [
          { op: 'add', path: '/assets/clip', value: { type: 'video', src: 'assets/clip.mp4' } },
          { op: 'add', path: '/assets/pic', value: { type: 'image', src: 'assets/pic.png' } },
          { op: 'add', path: '/assets/beep', value: { type: 'audio', src: 'assets/beep.wav' } },
          { op: 'add', path: `${at}/layers/clip`, value: { type: 'video', props: { video: 'clip', size: [640, 360] } } },
          { op: 'add', path: `${at}/layers/pic`, value: { type: 'image', transform: { position: [120, 80], scale: [0.4, 0.4] }, props: { image: 'pic' } } },
          { op: 'add', path: `${at}/layers/sparks`, value: { type: 'particles' } },
          { op: 'add', path: `${at}/layers/words`, value: { type: 'text', props: { text: 'Lecture', size: 40 } } },
          { op: 'add', path: `${at}/layers/sound`, value: { type: 'audio', props: { audio: 'beep' } } },
          { op: 'replace', path: `${at}/order`, value: ['clip', 'pic', 'sparks', 'words', 'sound'] },
        ]);
      });
      expect(ok).toBe(true);
      await sleep(1500);
      // the page's clock, 30 times faster from the next load: the preview plays by it
      await p.page.evaluateOnNewDocument(installLiveObjects);
      await p.page.evaluateOnNewDocument((k: number) => { const now = performance.now.bind(performance), t0 = now(); performance.now = () => t0 + (now() - t0) * k; }, SPEED);
      await p.open();
      const play = async (minutes: number) => {
        await p.page.evaluate(() => { const S = (window as any).__tramme.S; S.loop.value = true; S.playing.value = true; });
        // it plays: the playhead is somewhere else every half second
        const seen = new Set<number>(), end = Date.now() + (minutes * 60_000) / SPEED;
        while (Date.now() < end) { seen.add(await p.page.evaluate(() => (window as any).__tramme.S.time.peek() as number)); await sleep(500); }
        expect(seen.size, 'the playhead did not move').toBeGreaterThan(3);
        await p.page.evaluate(() => { (window as any).__tramme.S.playing.value = false; });
        await sleep(300);
      };
      await play(3);
      const before = await liveObjects(p.page);
      await play(27);
      const after = await liveObjects(p.page);
      expect(grew(before, after)).toEqual([]);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 300_000);
});
