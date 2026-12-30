// Files past 2 and 4 GB (plan N13.4): read by pieces, never whole, at import (what the file holds, its hash) and in
// the preview (its pictures and its sound, by ranges from the project's server). The test files are a short film with
// a gap of 2.2 or 4.4 GB of empty space ('free' box, 64-bit size) between its pictures and its index (moov), written
// sparse: the disk holds a few hundred KB, and the index is only found past 2 or 4 GB. Contributors without Chrome
// skip it.

import { spawnSync } from 'node:child_process';
import { closeSync, openSync, readFileSync, statSync, writeSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { expect, it } from 'vitest';
import { CHROME, launch } from '../../../packages/cli/src/browser.ts';
import { FFMPEG } from '../../../packages/cli/src/media.ts';
import { readConfig, Server } from '../../../packages/cli/src/server.ts';

/** `small`'s boxes rewritten with `gap` bytes of a sparse 'free' box before its moov (written last by FFmpeg) */
function withGap(small: Buffer, out: string, gap: number) {
  let moov = -1;
  for (let p = 0; p + 8 <= small.length; p += small.readUInt32BE(p)) if (small.toString('latin1', p + 4, p + 8) === 'moov') moov = p;
  if (moov < 0) throw new Error('no moov');
  const head = Buffer.alloc(16);
  head.writeUInt32BE(1, 0); head.write('free', 4, 'latin1'); head.writeBigUInt64BE(BigInt(gap), 8);
  const fd = openSync(out, 'w');
  try {
    writeSync(fd, small, 0, moov, 0);
    writeSync(fd, head, 0, 16, moov);
    // the gap is left unwritten: a hole the file system keeps empty
    writeSync(fd, small, moov, small.length - moov, moov + gap);
  } finally { closeSync(fd); }
}

type Read = { size: number; duration: number; hash: string; frame: boolean; sound: number; width: number };

it.skipIf(!CHROME)('imports and plays files past 2 and 4 GB by pieces', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'tramme-big-'));
  const server = new Server(readConfig(path.join(dir, 'document.tramme.json')));
  let browser: Awaited<ReturnType<typeof launch>>['browser'] | undefined;
  try {
    const small = path.join(dir, 'small.mp4');
    const r = spawnSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=320x180:d=4:r=25', '-f', 'lavfi', '-i', 'sine=f=440:d=4:sample_rate=48000',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ac', '2', small]);
    expect(r.status, String(r.stderr)).toBe(0);
    const sizes = { 'over-2gb.mp4': 2.2e9, 'over-4gb.mp4': 4.4e9 };
    for (const [name, gap] of Object.entries(sizes)) withGap(readFileSync(small), path.join(dir, name), gap);
    // the files are as big as they say, the disk holds little of them
    for (const [name, gap] of Object.entries(sizes)) {
      const st = statSync(path.join(dir, name));
      expect(st.size).toBeGreaterThan(gap);
      expect(st.blocks * 512).toBeLessThan(50e6);
    }
    const bundle = await build({
      stdin: { resolveDir: path.resolve(import.meta.dirname, '../src'), contents: `
        import { probeVideo, soundPieces, VideoFrames } from '@tramme/render';
        import { contentHash } from './hash.ts';
        globalThis.readBig = async (name) => {
          const file = document.querySelector('input').files[0];
          const probe = await probeVideo(file), hash = await contentHash(file);
          const v = await VideoFrames.open('/project/' + name); await v.request(1);
          const frame = !!v.frameAt(1).image; v.dispose();
          const s = await soundPieces('/project/' + name); let sound = 0;
          if (s) for await (const { buffer } of s.pieces) for (const x of buffer.getChannelData(0)) sound = Math.max(sound, Math.abs(x));
          return { size: file.size, duration: probe.duration, width: probe.width, hash, frame, sound };
        };
      ` },
      bundle: true, write: false, format: 'iife', loader: { '.svg': 'text', '.md': 'text', '.css': 'empty' }, jsx: 'automatic', jsxImportSource: 'preact',
    });
    server.use((_req, res, url) => {
      if (url.pathname === '/project/document.tramme.json') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end('<!doctype html><input type="file"><script defer src="/fixture.js"></script>'); return true; }
      if (url.pathname === '/fixture.js') { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' }); res.end(bundle.outputFiles[0].text); return true; }
      return false;
    });
    const port = await server.start();
    const launched = await launch();
    browser = launched.browser;
    await launched.page.goto(`http://127.0.0.1:${port}/project/document.tramme.json`);
    await launched.page.waitForFunction(() => 'readBig' in globalThis);
    for (const [name, gap] of Object.entries(sizes)) {
      // the file chosen as in the import dialog: a File the browser reads from the disk
      const input = await launched.page.$('input');
      await input!.uploadFile(path.join(dir, name));
      const read = await launched.page.evaluate((n) => (globalThis as unknown as { readBig: (n: string) => Promise<Read> }).readBig(n), name);
      expect(read.size, name).toBeGreaterThan(gap);
      expect(read.duration, name).toBeCloseTo(4, 0);
      expect(read.width, name).toBe(320);
      expect(read.hash, name).toMatch(/^sha256-sampled:/);
      expect(read.frame, name).toBe(true);
      expect(read.sound, name).toBeGreaterThan(0.05);
    }
  } finally {
    await browser?.close();
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
}, 300_000);
