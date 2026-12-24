// The sound alone (plan D7): WAV at 16, 24 or 32 bits (floats) and 44.1 or 48 kHz, M4A, and the stems
// (a file per kind of sound beside the mix, all the same length). Contributors without Chrome skip it.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { unzipSync } from 'fflate';
import { expect, it } from 'vitest';
import { newProject } from '@tramme/project';
import { CHROME, launch } from '../../../packages/cli/src/browser.ts';
import { readConfig, Server } from '../../../packages/cli/src/server.ts';

/** a second of a tone, as a 16-bit mono WAV */
function tone(hz: number): Buffer {
  const n = 48000, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(48000, 24); b.writeUInt32LE(96000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hz * i) / 48000) * 12000), 44 + i * 2);
  return b;
}

it.skipIf(!CHROME)('the sound alone: WAV depths and rates, M4A, stems', async () => {
  const { doc } = newProject({ name: 'Sound', width: 640, height: 360, fps: 30, duration: 2 });
  doc.assets.voice = { type: 'audio', src: 'voice.wav' };
  doc.assets.bed = { type: 'audio', src: 'bed.wav' };
  const comp = doc.compositions[doc.root];
  comp.layers = { v: { type: 'audio', in: 0, out: 1, props: { audio: 'voice', role: 'voice' } }, m: { type: 'audio', in: 0.5, out: 1.5, props: { audio: 'bed', role: 'music' } } };
  comp.order = ['v', 'm'];
  const files = await mkdtemp(path.join(tmpdir(), 'tramme-sound-export-'));
  const server = new Server(readConfig(path.join(files, 'document.tramme.json')));
  let browser: Awaited<ReturnType<typeof launch>>['browser'] | undefined;
  try {
    const bundle = await build({
      stdin: { resolveDir: path.resolve(import.meta.dirname, '../src'), contents: `
        import { exportInBrowser } from './webexport.ts';
        import { builtinRegistry } from '@tramme/nodes';
        globalThis.runSound = async (doc, sound) => {
          const r = await exportInBrowser(doc, location.href, 'wav', { compId: doc.root, registry: builtinRegistry(), watermark: false, sound });
          const b = new Uint8Array(await r.blob.arrayBuffer());
          let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
          return { ext: r.ext, type: r.blob.type, base64: btoa(s) };
        };
      ` },
      bundle: true, write: false, format: 'iife', loader: { '.svg': 'text', '.md': 'text', '.css': 'empty' }, jsx: 'automatic', jsxImportSource: 'preact',
    });
    server.use((_req, res, url) => {
      if (url.pathname === '/project/voice.wav' || url.pathname === '/project/bed.wav') { res.writeHead(200, { 'content-type': 'audio/wav' }); res.end(tone(url.pathname.includes('voice') ? 440 : 220)); return true; }
      if (url.pathname === '/project/document.tramme.json') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end('<!doctype html><script defer src="/fixture.js"></script>'); return true; }
      if (url.pathname === '/fixture.js') { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' }); res.end(bundle.outputFiles[0].text); return true; }
      return false;
    });
    const port = await server.start();
    const launched = await launch();
    browser = launched.browser;
    await launched.page.goto(`http://127.0.0.1:${port}/project/document.tramme.json`);
    await launched.page.waitForFunction(() => 'runSound' in globalThis);
    const run = async (sound: unknown) => {
      const r = await launched.page.evaluate((a) => (globalThis as unknown as { runSound: (d: unknown, s: unknown) => Promise<{ ext: string; type: string; base64: string }> }).runSound(a.d, a.s), { d: doc, s: sound });
      return { ...r, bytes: Buffer.from(r.base64, 'base64') };
    };
    const header = (b: Buffer) => ({ format: b.readUInt16LE(20), channels: b.readUInt16LE(22), rate: b.readUInt32LE(24), bits: b.readUInt16LE(34), seconds: b.readUInt32LE(40) / (b.readUInt32LE(24) * b.readUInt16LE(32)) });
    // 16 bits at 48 kHz by default, the film's 2 s
    const plain = await run({ container: 'wav' });
    expect(plain.ext).toBe('wav');
    expect(header(plain.bytes)).toMatchObject({ format: 1, channels: 2, rate: 48000, bits: 16 });
    expect(header(plain.bytes).seconds).toBeCloseTo(2, 2);
    expect(header((await run({ container: 'wav', bits: 24, rate: 44100 })).bytes)).toMatchObject({ format: 1, rate: 44100, bits: 24 });
    expect(header((await run({ container: 'wav', bits: 32 })).bytes)).toMatchObject({ format: 3, bits: 32 });
    // M4A: AAC in an MP4 container, where the browser has an AAC encoder (Chromium alone has none: it says so)
    const aac = await launched.page.evaluate(async () => (await AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', numberOfChannels: 2, sampleRate: 48000 })).supported);
    if (aac) {
      const m4a = await run({ container: 'm4a' });
      expect(m4a.ext).toBe('m4a');
      expect(m4a.bytes.subarray(4, 8).toString()).toBe('ftyp');
    } else await expect(run({ container: 'm4a' })).rejects.toThrow(/does not write M4A/);
    // stems: the mix, the voice and the music, each 2 s
    const stems = await run({ container: 'wav', stems: true });
    expect(stems.ext).toBe('stems.wav.zip');
    const entries = unzipSync(new Uint8Array(stems.bytes));
    expect(Object.keys(entries).sort()).toEqual(['mix.wav', 'music.wav', 'voice.wav']);
    for (const e of Object.values(entries)) expect(header(Buffer.from(e)).seconds).toBeCloseTo(2, 2);
  } finally {
    await browser?.close();
    server.close();
    await rm(files, { recursive: true, force: true });
  }
}, 180_000);
