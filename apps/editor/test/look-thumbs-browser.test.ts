// plan F9.2, drawn in Chrome: a colour look's thumbnail is drawn on the person's own picture (the chosen
// image or video layer, at the playhead), so it changes with the picture chosen, and falls back to the
// sample picture when none is chosen. Contributors without Chrome skip it.

import path from 'node:path';
import { build } from 'esbuild';
import { expect, it } from 'vitest';
import { CHROME, launch } from '../../../packages/cli/src/browser.ts';
import { Server } from '../../../packages/cli/src/server.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');

it.skipIf(!CHROME)('a colour look is shown on the chosen picture', async () => {
  const server = new Server({ dir: ROOT, mounts: [] });
  let browser: Awaited<ReturnType<typeof launch>>['browser'] | undefined;
  try {
    const bundle = await build({
      stdin: { resolveDir: path.resolve(import.meta.dirname, '../src'), contents: `
        import { editorRegistry } from './vocabulary.ts';
        import { shelfEntries } from './shelf.ts';
        import { drawThumb, lookSubject, thumbId } from './shelf-thumbs.ts';
        const reg = editorRegistry();
        const svg = (a, b) => 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="' + a + '"/><circle cx="320" cy="180" r="120" fill="' + b + '"/></svg>');
        const film = (src) => ({ schema: 'tramme/1', meta: { title: 'f' }, tokens: {}, root: 'main', assets: { pic: { type: 'image', src } },
          compositions: { main: { name: 'f', width: 640, height: 360, fps: 30, duration: 4, layers: {
            title: { type: 'text', transform: { position: [320, 60] }, props: { text: 'Hi', size: 40, color: '#ffffff' } },
            shot: { type: 'image', transform: { position: [320, 180] }, props: { image: 'pic', size: [640, 360] } } }, order: ['shot', 'title'] } } });
        /** the average colour of a thumbnail's middle */
        const mean = async (blob) => { const b = await createImageBitmap(blob); const c = new OffscreenCanvas(b.width, b.height), g = c.getContext('2d'); g.drawImage(b, 0, 0); const d = g.getImageData(b.width / 2 - 10, b.height / 2 - 10, 20, 20).data; const m = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) m[k] += d[i + k] / (d.length / 4); return m.map(Math.round); };
        globalThis.check = async () => {
          const e = shelfEntries(reg).find((x) => x.id === 'preset:look-fix-blue');
          const out = {};
          for (const [name, src] of [['orange', svg('#c8642d', '#f0c040')], ['blue', svg('#2d5ac8', '#40c0f0')]]) {
            const doc = film(src), on = lookSubject(doc, 'main', ['title', 'shot'], 1.23);
            const t = await drawThumb(e, reg, location.href, on);
            out[name] = { key: on && thumbId(e, on), time: on?.time, frames: t?.frames.length ?? 0, mean: t ? await mean(t.frames[0]) : null };
          }
          out.none = lookSubject(film(svg('#000', '#fff')), 'main', ['title'], 0);
          const sample = await drawThumb(e, reg, location.href, null);
          out.sample = sample ? await mean(sample.frames[0]) : null;
          return out;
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
    await launched.page.waitForFunction(() => 'check' in globalThis);
    const r = await launched.page.evaluate(() => (globalThis as any).check()) as Record<string, any>;
    expect(r.none).toBeNull();
    expect(r.orange.key).toMatch(/^preset:look-fix-blue@shot:pic:/);
    expect(r.orange.key).not.toBe(r.blue.key);
    expect(r.orange.time).toBe(1.2);
    // drawn on the picture itself: the orange one stays warm, the blue one cool, both unlike the sample
    const [or, , ob] = r.orange.mean, [br, , bb] = r.blue.mean;
    expect(or).toBeGreaterThan(ob);
    expect(bb).toBeGreaterThan(br);
    expect(r.orange.mean).not.toEqual(r.sample);
  } finally {
    await browser?.close();
    server.close();
  }
}, 120_000);
