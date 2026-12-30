// Repairs of filmed pictures (plan N16), in Chrome: the grain of a video averaged away over time, a flicker evened
// out, a stamped square taken away, the black bars of a film found and removed, a picture enlarged 4 times in two
// steps. The test files are made by FFmpeg. Contributors without Chrome skip it.

import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { expect, it } from 'vitest';
import { CHROME, launch } from '../../../packages/cli/src/browser.ts';
import { FFMPEG } from '../../../packages/cli/src/media.ts';
import { readConfig, Server } from '../../../packages/cli/src/server.ts';

type Measures = {
  grain: { raw: number; smoothed: number };
  flicker: { raw: number; evened: number };
  stamp: { raw: number; removed: number };
  bars: { text: string; size: number[] };
  enlarged: number[];
};

it.skipIf(!CHROME)('repairs grain, flicker, a stamp and black bars, and enlarges 4 times', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'tramme-repairs-'));
  const server = new Server(readConfig(path.join(dir, 'document.tramme.json')));
  let browser: Awaited<ReturnType<typeof launch>>['browser'] | undefined;
  try {
    const ff = (...args: string[]) => { const r = spawnSync(FFMPEG, ['-v', 'error', '-y', ...args]); expect(r.status, String(r.stderr)).toBe(0); };
    // a still grey picture with grain that changes every frame
    ff('-f', 'lavfi', '-i', 'color=c=0x808080:s=320x180:d=2:r=25,noise=alls=30:allf=t', '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', path.join(dir, 'grain.mp4'));
    // a picture whose brightness jumps every other frame
    ff('-f', 'lavfi', '-i', "color=c=0x808080:s=320x180:d=2:r=25,eq=brightness='0.12*mod(n\\,2)':eval=frame", '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', path.join(dir, 'flicker.mp4'));
    // a film in a wide format inside 16:9: bars of 23 px top and bottom
    ff('-f', 'lavfi', '-i', 'testsrc2=s=320x134:d=2:r=25,pad=320:180:0:23:black', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(dir, 'bars.mp4'));
    const bundle = await build({
      stdin: { resolveDir: path.resolve(import.meta.dirname, '../src'), contents: `
        import { exportInBrowser } from './webexport.ts';
        import { editorRegistry } from './vocabulary.ts';
        const reg = editorRegistry();
        const doc = (asset, w, h, layer) => ({ schema: 'tramme/1', meta: { title: 'r' }, tokens: {}, root: 'main', assets: { v: asset },
          compositions: { main: { name: 'main', width: w, height: h, fps: 25, duration: 2, background: '#000000', order: ['v'], layers: { v: { transform: { position: [w / 2, h / 2] }, ...layer } } } } });
        const still = async (d, t) => {
          const r = await exportInBrowser(d, location.href, 'image', { compId: 'main', registry: reg, watermark: false, t });
          const b = await createImageBitmap(r.blob), c = new OffscreenCanvas(b.width, b.height), g = c.getContext('2d'); g.drawImage(b, 0, 0);
          return g.getImageData(0, 0, b.width, b.height);
        };
        const luma = (img, x, y) => { const i = (y * img.width + x) * 4; return 0.2126 * img.data[i] + 0.7152 * img.data[i + 1] + 0.0722 * img.data[i + 2]; };
        const spread = (img) => { const v = []; for (let y = 40; y < 140; y += 2) for (let x = 60; x < 260; x += 2) v.push(luma(img, x, y)); const m = v.reduce((a, b) => a + b) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); };
        const mean = (img) => { let s = 0, n = 0; for (let y = 10; y < 170; y += 4) for (let x = 10; x < 310; x += 4) { s += luma(img, x, y); n++; } return s / n; };
        const video = (src, effects = []) => doc({ type: 'video', src }, 320, 180, { type: 'video', in: 0, out: 2, props: { video: 'v', size: [320, 180] }, effects });
        globalThis.measure = async () => {
          const grain = { raw: spread(await still(video('/project/grain.mp4'), 1)), smoothed: spread(await still(video('/project/grain.mp4', [{ id: 'd', type: 'fx.denoiseTime', props: { frames: 3, strength: 0.15 } }]), 1)) };
          const jump = async (fx) => Math.abs(mean(await still(video('/project/flicker.mp4', fx), 1)) - mean(await still(video('/project/flicker.mp4', fx), 1.04)));
          const flicker = { raw: await jump([]), evened: await jump([{ id: 'f', type: 'fx.deflicker', props: { frames: 3, strength: 1 } }]) };
          // a white square stamped in the middle of a soft gradient
          const svg = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><defs><linearGradient id="g"><stop offset="0" stop-color="#204060"/><stop offset="1" stop-color="#406080"/></linearGradient></defs><rect width="320" height="180" fill="url(#g)"/><rect x="140" y="70" width="40" height="40" fill="#ffffff"/></svg>');
          const pic = (effects) => doc({ type: 'image', src: svg }, 320, 180, { type: 'image', props: { image: 'v', size: [320, 180] }, effects });
          const at = async (fx) => luma(await still(pic(fx), 0.5), 160, 90);
          const stamp = { raw: await at([]), removed: await at([{ id: 'r', type: 'fx.removeObject', props: { center: [0.5, 0.5], size: [0.15, 0.25], feather: 2 } }]) };
          // the black bars tool, run as the assistant runs it
          const bd = video('/project/bars.mp4');
          const ctx = { doc: bd, compId: 'main', selection: ['v'], time: 0, registry: reg, assetUrl: () => '/project/bars.mp4', signal: new AbortController().signal, progress() {} };
          const out = await reg.tool('black-bars').tool.run({}, ctx);
          const bars = { text: out.text, size: out.ops?.[0]?.value?.props?.size ?? [] };
          // a picture enlarged 4 times, in two steps
          let made = null;
          const small = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="#2EC4B6"/></svg>');
          const ud = doc({ type: 'image', src: small }, 320, 180, { type: 'image', props: { image: 'v', size: [160, 120] } });
          const uctx = { doc: ud, compId: 'main', selection: ['v'], time: 0, registry: reg, assetUrl: () => small, signal: new AbortController().signal, progress() {}, writeFile: async (p, b) => { made = b; return p; } };
          await reg.tool('upscale').tool.run({ factor: 4 }, uctx);
          const big = await createImageBitmap(made);
          return { grain, flicker, stamp, bars, enlarged: [big.width, big.height] };
        };
      ` },
      bundle: true, write: false, format: 'iife', loader: { '.svg': 'text', '.md': 'text', '.css': 'empty' }, jsx: 'automatic', jsxImportSource: 'preact',
    });
    server.use((_req, res, url) => {
      if (url.pathname === '/project/document.tramme.json') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end('<!doctype html><script defer src="/fixture.js"></script>'); return true; }
      if (url.pathname === '/fixture.js') { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' }); res.end(bundle.outputFiles[0].text); return true; }
      return false;
    });
    const port = await server.start();
    const launched = await launch();
    browser = launched.browser;
    await launched.page.goto(`http://127.0.0.1:${port}/project/document.tramme.json`);
    await launched.page.waitForFunction(() => 'measure' in globalThis);
    const m = await launched.page.evaluate(() => (globalThis as unknown as { measure: () => Promise<Measures> }).measure());
    const all = JSON.stringify(m);
    expect(m.grain.smoothed, all).toBeLessThan(m.grain.raw / 1.8);
    expect(m.flicker.raw, all).toBeGreaterThan(15);
    expect(m.flicker.evened, all).toBeLessThan(m.flicker.raw / 3);
    expect(m.stamp.raw, all).toBeGreaterThan(240);
    expect(m.stamp.removed, all).toBeLessThan(120);
    expect(m.bars.text, all).toMatch(/top 1[23]\.[0-9] %, bottom 1[23]\.[0-9] %/);
    expect(m.bars.size[1] / 180, all).toBeCloseTo(180 / 134, 1);
    expect(m.enlarged, all).toEqual([160, 120]);
  } finally {
    await browser?.close();
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
}, 300_000);
