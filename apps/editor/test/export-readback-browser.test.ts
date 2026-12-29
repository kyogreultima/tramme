// Every export read back (plan E8): a known film of 2 s (a square crossing the frame, a beep that
// starts at 1 s exactly) exported in each format of the browser, then read as a player would read
// it: its size, length and number of frames, its frames against the engine's (the export's own
// check, plan D10), its sound (the beep at 1 s, within 5 ms), its transparency. The SVG and Lottie
// are read back by `tramme check-export` (plan D16); the command line's films are read back in
// packages/cli/test/export-readback.test.ts. Contributors without Chrome skip it.

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { expect, it } from 'vitest';
import { CHROME, launch } from '../../../packages/cli/src/browser.ts';
import { readConfig, Server } from '../../../packages/cli/src/server.ts';

import { beepWav, knownFilm } from './known-film.ts';

type Read = { drift?: number; end?: number | null; ext: string; type: string; w?: number; h?: number; frames?: number; duration?: number; onset?: number | null; check?: { ok: boolean; problems: string[] }; alpha?: number; entries?: number };

it.skipIf(!CHROME)('every format of the browser, read back', async () => {
  const files = await mkdtemp(path.join(tmpdir(), 'tramme-readback-'));
  const server = new Server(readConfig(path.join(files, 'document.tramme.json')));
  let browser: Awaited<ReturnType<typeof launch>>['browser'] | undefined;
  try {
    const bundle = await build({
      stdin: { resolveDir: path.resolve(import.meta.dirname, '../src'), contents: `
        import { exportInBrowser } from './webexport.ts';
        import { builtinRegistry } from '@tramme/nodes';
        import { ALL_FORMATS, AudioBufferSink, BlobSource, EncodedPacketSink, Input } from 'mediabunny';
        import { unzipSync } from 'fflate';
        /** the first instant the sound passes a tenth of its loudest, in seconds */
        const onsetOf = (ch, rate, start = 0) => { let peak = 0; for (const v of ch) peak = Math.max(peak, Math.abs(v)); for (let i = 0; i < ch.length; i++) if (Math.abs(ch[i]) > peak * 0.1) return start + i / rate; return null; };
        globalThis.readBack = async (doc, format, extra) => {
          const r = await exportInBrowser(doc, location.href, format, { compId: doc.root, registry: builtinRegistry(), watermark: false, ...extra });
          const out = { ext: r.ext, type: r.blob.type, check: r.check && { ok: r.check.ok, problems: r.check.problems } };
          if (format === 'mp4' || format === 'webm') {
            const input = new Input({ source: new BlobSource(r.blob), formats: ALL_FORMATS });
            const v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack();
            let frames = 0; const times = []; for await (const pk of new EncodedPacketSink(v).packets()) { frames++; times.push(pk.timestamp); }
            times.sort((x, y) => x - y); out.drift = Math.max(0, ...times.map((t, k) => Math.abs(t - times[0] - k / doc.compositions[doc.root].fps)));
            out.w = v.displayWidth; out.h = v.displayHeight; out.frames = frames; out.duration = await input.computeDuration();
            if (a) { const parts = []; let rate = 0, first = null; for await (const { buffer, timestamp } of new AudioBufferSink(a).buffers()) { rate = buffer.sampleRate; first ??= timestamp; parts.push(buffer.getChannelData(0)); }
              const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
              out.onset = onsetOf(all, rate, first ?? 0); }
            input.dispose();
          } else if (format === 'gif' || format === 'animated') {
            const dec = new ImageDecoder({ data: r.blob.stream(), type: r.blob.type });
            await dec.tracks.ready; await dec.completed;
            const t = dec.tracks.selectedTrack; out.frames = t.frameCount;
            const f0 = (await dec.decode({ frameIndex: 0 })).image; out.w = f0.displayWidth; out.h = f0.displayHeight;
            let d = 0; for (let i = 0; i < t.frameCount; i++) { const im = (await dec.decode({ frameIndex: i })).image; d += (im.duration ?? 0) / 1e6; im.close(); }
            out.duration = d;
            const c = new OffscreenCanvas(f0.displayWidth, f0.displayHeight), g = c.getContext('2d'); g.drawImage(f0, 0, 0); out.alpha = g.getImageData(2, 2, 1, 1).data[3]; f0.close(); dec.close();
          } else if (format === 'png') {
            const zip = unzipSync(new Uint8Array(await r.blob.arrayBuffer())), names = Object.keys(zip).sort(); out.entries = names.length;
            const bmp = await createImageBitmap(new Blob([zip[names[0]]], { type: 'image/png' })); out.w = bmp.width; out.h = bmp.height;
            const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d'); g.drawImage(bmp, 0, 0); out.alpha = g.getImageData(2, 2, 1, 1).data[3];
          } else if (format === 'image') {
            const bmp = await createImageBitmap(r.blob); out.w = bmp.width; out.h = bmp.height;
          } else if (format === 'wav') {
            const buf = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await r.blob.arrayBuffer());
            out.duration = buf.duration; out.onset = onsetOf(buf.getChannelData(0), buf.sampleRate);
            out.end = onsetOf(buf.getChannelData(0).slice().reverse(), buf.sampleRate);
            if (out.end !== null) out.end = buf.duration - out.end;
          }
          return out;
        };
      ` },
      bundle: true, write: false, format: 'iife', loader: { '.svg': 'text', '.md': 'text', '.css': 'empty' }, jsx: 'automatic', jsxImportSource: 'preact',
    });
    const wav = beepWav();
    server.use((_req, res, url) => {
      if (url.pathname === '/project/document.tramme.json') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end('<!doctype html><script defer src="/fixture.js"></script>'); return true; }
      if (url.pathname === '/project/beep.wav') { res.writeHead(200, { 'content-type': 'audio/wav' }); res.end(wav); return true; }
      if (url.pathname === '/fixture.js') { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' }); res.end(bundle.outputFiles[0].text); return true; }
      return false;
    });
    const port = await server.start();
    const launched = await launch();
    browser = launched.browser;
    await launched.page.goto(`http://127.0.0.1:${port}/project/document.tramme.json`);
    await launched.page.waitForFunction(() => 'readBack' in globalThis);
    const read = (doc: unknown, format: string, extra: unknown = {}) => launched.page.evaluate((x) => (globalThis as unknown as { readBack: (...a: unknown[]) => Promise<Read> }).readBack(...x), [doc, format, extra] as unknown[]);
    const film = knownFilm(), clear = knownFilm(null);
    const bad: string[] = [];
    const expectNear = (what: string, got: number | null | undefined, want: number, tol: number) => { if (got === null || got === undefined || Math.abs(got - want) > tol) bad.push(`${what}: ${got} (${want} ± ${tol} expected)`); };

    for (const format of ['mp4', 'webm']) {
      const r = await read(film, format);
      if (!r.check?.ok) bad.push(`${format}: the export's own check: ${r.check?.problems.join('; ')}`);
      expectNear(`${format} width`, r.w, 320, 0); expectNear(`${format} height`, r.h, 180, 0);
      expectNear(`${format} frames`, r.frames, 60, 0); expectNear(`${format} duration`, r.duration, 2, 0.05);
      expectNear(`${format} beep`, r.onset, 1, 0.005);
    }
    // a camera's 29.97 (30000/1001) kept to the frame: each frame within a millisecond (a WebM's precision) of k × 1001/30000 s, no drift, the beep still at 1 s (plan N3)
    for (const format of ['mp4', 'webm']) {
      const r = await read(knownFilm('#203040', 30000 / 1001), format);
      expectNear(`${format} at 29.97, frame times off by`, r.drift, 0, 0.001);
      expectNear(`${format} at 29.97, frames`, r.frames, 60, 0);
      expectNear(`${format} at 29.97, beep`, r.onset, 1, 0.005);
    }
    // a WebM keeps its transparency: read back by the export's own check (and export-transparent-browser.test.ts)
    const g = await read(film, 'gif');
    expectNear('gif frames', g.frames, 60, 0); expectNear('gif duration', g.duration, 2, 0.05); expectNear('gif width', g.w, 320, 0);
    const gc = await read(clear, 'gif');
    expectNear('gif transparency', gc.alpha, 0, 0);
    const a = await read(clear, 'animated', { animated: { type: 'webp' } });
    expectNear('animated frames', a.frames, 60, 0); expectNear('animated duration', a.duration, 2, 0.05); expectNear('animated transparency', a.alpha, 0, 0);
    const p = await read(clear, 'png');
    expectNear('png pictures', p.entries, 60, 0); expectNear('png width', p.w, 320, 0); expectNear('png transparency', p.alpha, 0, 0);
    const i = await read(film, 'image', { t: 1 });
    expectNear('image width', i.w, 320, 0); expectNear('image height', i.h, 180, 0);
    const w = await read(film, 'wav');
    expectNear('wav duration', w.duration, 2, 0.01); expectNear('wav beep', w.onset, 1, 0.005);
    // played backwards from the file's end, the sound turned round: the beep first, ending at 1 s (plan N5)
    const back = knownFilm();
    Object.assign(back.compositions.main.layers.sound.props, { rate: -1, start: 2 });
    const wb = await read(back, 'wav');
    expectNear('backwards wav beep starts', wb.onset, 0, 0.01); expectNear('backwards wav beep ends', wb.end, 1, 0.005);
    expect(bad).toEqual([]);
  } finally {
    await browser?.close();
    server.close();
    await rm(files, { recursive: true, force: true });
  }
}, 600_000);
