// The shapes of a video file read right (plan N12.1): turned by its metadata (a phone held upright), with pixels
// that are not square, in full range rather than limited. One test file of each made by FFmpeg, read by the
// preview's frames and drawn by the export, its bands checked where they should be. Contributors without Chrome
// skip it. An interlaced film is told from a progressive one at import, and its comb blended away (plan N12.2). A phone's HLG
// video is shown in SDR, its reference white (75 % of the signal) white, brighter eased in under it (plan N12.3), and
// so is a Dolby Vision profile 8 file, read by its HEVC base layer (plan N12.4) where this browser decodes HEVC.

import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny';
import { hdrTransferOf } from '../../../packages/render/src/hdr-frame.ts';
import { expect, it } from 'vitest';
import { CHROME, launch } from '../../../packages/cli/src/browser.ts';
import { FFMPEG } from '../../../packages/cli/src/media.ts';
import { readConfig, Server } from '../../../packages/cli/src/server.ts';

type Read = { w: number; h: number; frame: number[][]; drawn: number[][] };
type Combs = { interlaced: boolean; raw: number; blended: number };

/**
 * An MP4 made a Dolby Vision profile 8.4 file: a 'dvvC' box (profile 8, level 4, a base layer HLG-compatible, the
 * RPU present) put in its HEVC sample entry, the boxes around it grown. The moov is written last, so no offset moves.
 */
function asDolbyVision(mp4: Buffer): Buffer {
  const dvvC = Buffer.alloc(32);
  dvvC.writeUInt32BE(32, 0); dvvC.write('dvvC', 4, 'latin1');
  dvvC[8] = 1; dvvC[9] = 0; dvvC.writeUInt16BE((8 << 9) | (4 << 3) | (1 << 2) | 1, 10); dvvC[12] = 4 << 4;
  const path = ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stsd', 'hvc1'], grown: number[] = [];
  let at = 0, end = mp4.length;
  for (const name of path) {
    let found = -1;
    for (let p = at; p + 8 <= end; p += mp4.readUInt32BE(p)) if (mp4.toString('latin1', p + 4, p + 8) === name) { found = p; break; }
    if (found < 0) throw new Error(`no ${name} box`);
    grown.push(found);
    // inside: after the header, stsd's count, or a visual sample entry's 78 bytes
    at = found + 8 + (name === 'stsd' ? 8 : name === 'hvc1' ? 78 : 0);
    end = found + mp4.readUInt32BE(found);
  }
  for (const p of grown) mp4.writeUInt32BE(mp4.readUInt32BE(p) + dvvC.length, p);
  return Buffer.concat([mp4.subarray(0, end), dvvC, mp4.subarray(end)]);
}

it.skipIf(!CHROME)('reads a turned file, square-less pixels and full range, in the preview and the export', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'tramme-shapes-'));
  const server = new Server(readConfig(path.join(dir, 'document.tramme.json')));
  let browser: Awaited<ReturnType<typeof launch>>['browser'] | undefined;
  try {
    const ff = (...args: string[]) => { const r = spawnSync(FFMPEG, ['-v', 'error', '-y', ...args]); expect(r.status, String(r.stderr)).toBe(0); };
    // an orange picture with a white band on its left quarter
    const band = (w: number, h: number, extra = '') => `color=c=0xC08040:s=${w}x${h}:d=1:r=25,drawbox=x=0:y=0:w=${w / 4}:h=${h}:c=white:t=fill${extra}`;
    ff('-f', 'lavfi', '-i', band(320, 180), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(dir, 'flat.mp4'));
    // turned a quarter by its metadata alone: the band shows at the bottom
    ff('-display_rotation:v:0', '90', '-i', path.join(dir, 'flat.mp4'), '-c', 'copy', path.join(dir, 'turned.mp4'));
    // 240 × 180 stored, shown 320 × 180
    ff('-f', 'lavfi', '-i', band(240, 180, ',setsar=4/3'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(dir, 'wide-pixels.mp4'));
    // white in full range stays white
    ff('-f', 'lavfi', '-i', 'color=c=white:s=320x180:d=1:r=25', '-vf', 'format=yuvj420p', '-c:v', 'libx264', '-color_range', 'pc', path.join(dir, 'full.mp4'));
    // HLG at 10 bits: a 75 % band (BT.2408's reference white) on the left, 50 % in the middle, the signal's top on the right
    ff('-f', 'lavfi', '-i', 'color=c=0x808080:s=320x180:d=1:r=25,drawbox=x=0:y=0:w=80:h=180:c=0xC0C0C0:t=fill,drawbox=x=240:y=0:w=80:h=180:c=white:t=fill',
      '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p10le', '-profile:v', '2', '-color_primaries', 'bt2020', '-color_trc', 'arib-std-b67', '-colorspace', 'bt2020nc', path.join(dir, 'hlg.webm'));
    // the same picture in HEVC, made a Dolby Vision 8.4 file
    ff('-f', 'lavfi', '-i', 'color=c=0x808080:s=320x180:d=1:r=25,drawbox=x=0:y=0:w=80:h=180:c=0xC0C0C0:t=fill,drawbox=x=240:y=0:w=80:h=180:c=white:t=fill',
      '-c:v', 'libx265', '-x265-params', 'log-level=error', '-pix_fmt', 'yuv420p10le', '-tag:v', 'hvc1', '-color_primaries', 'bt2020', '-color_trc', 'arib-std-b67', '-colorspace', 'bt2020nc', path.join(dir, 'hevc.mp4'));
    const dolby = asDolbyVision(await readFile(path.join(dir, 'hevc.mp4')));
    await writeFile(path.join(dir, 'dolby-vision.mp4'), dolby);
    // read as HEVC with its base layer's curve, so its frames go through the HLG conversion wherever HEVC decodes
    const input = new Input({ source: new BufferSource(dolby), formats: ALL_FORMATS });
    const track = (await input.getPrimaryVideoTrack())!;
    expect(track.codec).toBe('hevc');
    expect(hdrTransferOf((await track.getColorSpace()).transfer)).toBe('hlg');
    input.dispose();
    // a bright square crossing a dark ground, filmed at 50 pictures a second and woven into 25 interlaced frames
    const moving = 'color=c=0x202020:s=320x240:d=2:r=50[g];color=c=0xE0E0E0:s=60x160:d=2:r=50[b];[g][b]overlay=x=mod(t*600\\,260):y=40';
    ff('-f', 'lavfi', '-i', `${moving},interlace=scan=tff`, '-c:v', 'libx264', '-flags', '+ilme+ildct', '-pix_fmt', 'yuv420p', path.join(dir, 'interlaced.mp4'));
    ff('-f', 'lavfi', '-i', `${moving},fps=25`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(dir, 'progressive.mp4'));
    const bundle = await build({
      stdin: { resolveDir: path.resolve(import.meta.dirname, '../src'), contents: `
        import { VideoFrames } from '../../../packages/render/src/video.ts';
        import { exportInBrowser } from './webexport.ts';
        import { builtinRegistry } from '@tramme/nodes';
        import { probeVideo } from '../../../packages/render/src/video.ts';
        import { combScore, grayFrame } from '@tramme/core';
        globalThis.hevc = async () => (await VideoDecoder.isConfigSupported({ codec: 'hvc1.2.4.L93.B0' })).supported;
        globalThis.combs = async (src) => {
          const { interlaced } = await probeVideo(await (await fetch(src)).blob());
          const comb = async (effects) => {
            const doc = { schema: 'tramme/1', meta: { title: 'i' }, tokens: {}, root: 'main', assets: { v: { type: 'video', src } },
              compositions: { main: { name: 'main', width: 320, height: 240, fps: 25, duration: 2, background: '#000000', order: ['v'], layers: { v: { type: 'video', transform: { position: [160, 120] }, props: { video: 'v', size: [320, 240], fit: 'fill' }, effects } } } } };
            const r = await exportInBrowser(doc, location.href, 'image', { compId: 'main', registry: builtinRegistry(), watermark: false, t: 0.8 });
            const bmp = await createImageBitmap(r.blob), d = new OffscreenCanvas(bmp.width, bmp.height), g = d.getContext('2d'); g.drawImage(bmp, 0, 0);
            return combScore(grayFrame(g.getImageData(0, 0, bmp.width, bmp.height).data, bmp.width, bmp.height));
          };
          return { interlaced, raw: await comb([]), blended: await comb([{ id: 'd', type: 'fx.deinterlace', props: {} }]) };
        };
        const at = (g, w, h) => [[0.05, 0.05], [0.5, 0.5], [0.95, 0.95]].map(([x, y]) => [...g.getImageData(Math.floor(x * w), Math.floor(y * h), 1, 1).data].slice(0, 3));
        globalThis.readShape = async (src) => {
          const v = await VideoFrames.open(src); await v.request(0.2);
          const w = v.width, h = v.height, c = new OffscreenCanvas(w, h), g = c.getContext('2d'); g.drawImage(v.frameAt(0.2).image, 0, 0, w, h);
          const frame = at(g, w, h); v.dispose();
          const doc = { schema: 'tramme/1', meta: { title: 's' }, tokens: {}, root: 'main', assets: { v: { type: 'video', src } },
            compositions: { main: { name: 'main', width: w, height: h, fps: 25, duration: 1, background: '#000000', order: ['v'], layers: { v: { type: 'video', transform: { position: [w / 2, h / 2] }, props: { video: 'v', size: [w, h], fit: 'fill' } } } } } };
          const r = await exportInBrowser(doc, location.href, 'image', { compId: 'main', registry: builtinRegistry(), watermark: false, t: 0.2 });
          const bmp = await createImageBitmap(r.blob), d = new OffscreenCanvas(bmp.width, bmp.height), dg = d.getContext('2d'); dg.drawImage(bmp, 0, 0);
          return { w, h, frame, drawn: at(dg, bmp.width, bmp.height) };
        };
      ` },
      bundle: true, write: false, format: 'iife', loader: { '.svg': 'text', '.md': 'text', '.css': 'empty' }, jsx: 'automatic', jsxImportSource: 'preact',
    });
    server.use((_req, res, url) => {
      if (url.pathname === '/project/document.tramme.json') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end('<!doctype html><script defer src="/fixture.js"></script>'); return true; }
      if (url.pathname === '/fixture.js') { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' }); res.end(bundle.outputFiles[0].text); return true; }
      const m = /^\/project\/([a-z-]+\.(mp4|webm))$/.exec(url.pathname);
      if (m) { void readFile(path.join(dir, m[1])).then((b) => { res.writeHead(200, { 'content-type': `video/${m[2]}` }); res.end(b); }); return true; }
      return false;
    });
    const port = await server.start();
    const launched = await launch();
    browser = launched.browser;
    await launched.page.goto(`http://127.0.0.1:${port}/project/document.tramme.json`);
    await launched.page.waitForFunction(() => 'readShape' in globalThis);
    const read = (name: string) => launched.page.evaluate((u) => (globalThis as unknown as { readShape: (u: string) => Promise<Read> }).readShape(u), name);
    const white = (p: number[]) => p.every((v) => v > 240), orange = (p: number[]) => p[0] > 180 && p[1] > 110 && p[1] < 150 && p[2] < 80;
    const turned = await read('turned.mp4');
    expect([turned.w, turned.h]).toEqual([180, 320]);
    for (const px of [turned.frame, turned.drawn]) { expect(orange(px[0]), JSON.stringify(px)).toBe(true); expect(white(px[2]), JSON.stringify(px)).toBe(true); }
    const wide = await read('wide-pixels.mp4');
    expect([wide.w, wide.h]).toEqual([320, 180]);
    for (const px of [wide.frame, wide.drawn]) { expect(white(px[0])).toBe(true); expect(orange(px[1])).toBe(true); }
    const full = await read('full.mp4');
    for (const px of [full.frame, full.drawn]) expect(px.every(white), JSON.stringify(px)).toBe(true);
    const hlg = await read('hlg.webm');
    for (const [white, grey, top] of [hlg.frame, hlg.drawn]) {
      const all = JSON.stringify([white, grey, top]);
      expect(Math.min(...white), all).toBeGreaterThan(240);
      expect(grey[0], all).toBeGreaterThan(135); expect(grey[0], all).toBeLessThan(170);
      expect(Math.min(...top), all).toBeGreaterThanOrEqual(Math.min(...white));
    }
    if (await launched.page.evaluate(() => (globalThis as unknown as { hevc: () => Promise<boolean> }).hevc())) {
      const dv = await read('dolby-vision.mp4');
      for (const [white, grey] of [dv.frame, dv.drawn]) { expect(Math.min(...white)).toBeGreaterThan(240); expect(grey[0]).toBeGreaterThan(135); expect(grey[0]).toBeLessThan(170); }
    } else console.info('[media-shapes] this browser decodes no HEVC: the Dolby Vision file is not read');
    const combs = (name: string) => launched.page.evaluate((u) => (globalThis as unknown as { combs: (u: string) => Promise<Combs> }).combs(u), name);
    const woven = await combs('interlaced.mp4'), plain = await combs('progressive.mp4');
    expect(woven.interlaced, JSON.stringify(woven)).toBe(true);
    expect(plain.interlaced, JSON.stringify(plain)).toBe(false);
    expect(woven.blended, JSON.stringify(woven)).toBeLessThan(woven.raw / 4);
  } finally {
    await browser?.close();
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
}, 180_000);
