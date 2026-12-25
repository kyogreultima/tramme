// Captions apart (plan D17): an MP4 and a WebM carry the captions as a WebVTT track, the file of the
// captions comes beside the film, and "apart" leaves them out of its picture. Contributors without
// Chrome skip it.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { expect, it } from 'vitest';
import { newProject } from '@tramme/project';
import { CHROME, launch } from '../../../packages/cli/src/browser.ts';
import { readConfig, Server } from '../../../packages/cli/src/server.ts';

const transcript = { version: 1, language: 'fr', duration: 2, words: [{ w: 'Bonjour', s: 0.2, e: 0.6 }, { w: 'Tramme', s: 0.6, e: 1.4 }] };

it.skipIf(!CHROME)('a film carries its captions as a track, with their file beside it', async () => {
  const { doc } = newProject({ name: 'Talk', width: 320, height: 180, fps: 30, duration: 2 });
  const comp = doc.compositions[doc.root];
  comp.background = '#000000';
  doc.assets.words = { type: 'json', src: 'words.json' } as never;
  comp.layers = { subs: { type: 'captions', transform: { position: [160, 120] }, props: { transcript: 'words', size: 40, color: '#FFFFFF', activeColor: '#FFFFFF', animation: 'none' } } } as never;
  comp.order = ['subs'];
  const files = await mkdtemp(path.join(tmpdir(), 'tramme-subtitles-export-'));
  const server = new Server(readConfig(path.join(files, 'document.tramme.json')));
  let browser: Awaited<ReturnType<typeof launch>>['browser'] | undefined;
  try {
    const bundle = await build({
      stdin: { resolveDir: path.resolve(import.meta.dirname, '../src'), contents: `
        import { exportInBrowser } from './webexport.ts';
        import { builtinRegistry } from '@tramme/nodes';
        import { ALL_FORMATS, BlobSource, Input, VideoSampleSink } from 'mediabunny';
        globalThis.filmOf = async (doc, format, mode, sub) => {
          const r = await exportInBrowser(doc, location.href, format, { compId: doc.root, registry: builtinRegistry(), watermark: false, subtitles: { mode, format: sub } });
          const bytes = new Uint8Array(await r.blob.arrayBuffer()), text = new TextDecoder('latin1').decode(bytes);
          const input = new Input({ source: new BlobSource(r.blob), formats: ALL_FORMATS });
          const track = await input.getPrimaryVideoTrack();
          const sample = await new VideoSampleSink(track).getSample(1);
          const c = new OffscreenCanvas(320, 180), ctx = c.getContext('2d');
          sample.draw(ctx, 0, 0);
          const d = ctx.getImageData(0, 90, 320, 60).data;
          let lit = 0;
          for (let i = 0; i < d.length; i += 4) if (d[i] > 128) lit++;
          sample.close(); input.dispose();
          return { wvtt: text.includes('wvtt'), webvtt: text.includes('S_TEXT') || text.includes('D_WEBVTT'), cue: text.includes('Tramme'), lit, check: r.check?.ok, file: r.subtitles ? { ext: r.subtitles.ext, text: await r.subtitles.blob.text() } : null };
        };
      ` },
      bundle: true, write: false, format: 'iife', loader: { '.svg': 'text', '.md': 'text', '.css': 'empty' }, jsx: 'automatic', jsxImportSource: 'preact',
    });
    server.use((_req, res, url) => {
      if (url.pathname === '/project/document.tramme.json') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end('<!doctype html><script defer src="/fixture.js"></script>'); return true; }
      if (url.pathname === '/project/words.json') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(transcript)); return true; }
      if (url.pathname === '/fixture.js') { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' }); res.end(bundle.outputFiles[0].text); return true; }
      return false;
    });
    const port = await server.start();
    const launched = await launch();
    browser = launched.browser;
    await launched.page.goto(`http://127.0.0.1:${port}/project/document.tramme.json`);
    await launched.page.waitForFunction(() => 'filmOf' in globalThis);
    type Film = { wvtt: boolean; webvtt: boolean; cue: boolean; lit: number; check: boolean; file: { ext: string; text: string } | null };
    const run = (format: string, mode: string, sub: string) => launched.page.evaluate((x) => (globalThis as unknown as { filmOf: (...a: unknown[]) => Promise<Film> }).filmOf(...x), [doc, format, mode, sub] as unknown[]);
    // both: in the picture, in the MP4's track, and in their file
    const mp4 = await run('mp4', 'both', 'vtt');
    expect(mp4.wvtt).toBe(true);
    expect(mp4.cue).toBe(true);
    expect(mp4.lit).toBeGreaterThan(50);
    expect(mp4.check).toBe(true);
    expect(mp4.file).toEqual({ ext: 'vtt', text: 'WEBVTT\n\n00:00:00.200 --> 00:00:01.400\nBonjour <00:00:00.600>Tramme\n' });
    // apart: the WebM's track and the file, the picture without them
    const webm = await run('webm', 'separate', 'srt');
    expect(webm.webvtt).toBe(true);
    expect(webm.cue).toBe(true);
    expect(webm.lit).toBe(0);
    expect(webm.file?.text).toBe('1\n00:00:00,200 --> 00:00:01,400\nBonjour Tramme\n');
    // in the picture only: as before, nothing apart
    const burned = await run('mp4', 'burned', 'srt');
    expect(burned.wvtt).toBe(false);
    expect(burned.file).toBeNull();
  } finally {
    await browser?.close();
    server.close();
    await rm(files, { recursive: true, force: true });
  }
}, 240_000);
