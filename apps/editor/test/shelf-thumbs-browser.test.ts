// The library's thumbnails, drawn in Chrome (plan F1.2): every entry of the catalogue gets one, the
// presets, effects, looks, backgrounds, titles and transitions show something on their frame (not the
// bare background), the ones that move keep several frames, and a sound shows its waveform.
// Contributors without Chrome skip it.

import path from 'node:path';
import { build } from 'esbuild';
import { expect, it } from 'vitest';
import { CHROME, launch } from '../../../packages/cli/src/browser.ts';
import { Server } from '../../../packages/cli/src/server.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
/** a layer may draw nothing until given something (a file, a target, data, code): its thumbnail says so (blank) and its tile shows its icon; anything else must show itself */

it.skipIf(!CHROME)('every entry of the library has its thumbnail', async () => {
  const server = new Server({ dir: path.join(ROOT, 'sounds'), mounts: [['/sounds/', path.join(ROOT, 'sounds')]] });
  let browser: Awaited<ReturnType<typeof launch>>['browser'] | undefined;
  try {
    const bundle = await build({
      stdin: { resolveDir: path.resolve(import.meta.dirname, '../src'), contents: `
        import { editorRegistry } from './vocabulary.ts';
        import { shelfEntries, soundEntries } from './shelf.ts';
        import { drawThumb, keptThumb, soundThumb, ThumbQueue } from './shelf-thumbs.ts';
        import { samplesOf } from './sound.ts';
        import { SOUND_PRESETS } from './sound-presets.ts';
        const reg = editorRegistry();
        /** how many pixels differ from the frame's corner, out of a hundred */
        const busy = async (blob) => { const b = await createImageBitmap(blob); const c = new OffscreenCanvas(b.width, b.height), g = c.getContext('2d'); g.drawImage(b, 0, 0); const d = g.getImageData(0, 0, b.width, b.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 24) n++; return (100 * n) / (d.length / 4); };
        /** the queue: nothing made while the page is busy, then one after another; a second ask comes from the cache */
        globalThis.queueCheck = async () => {
          let busy = true, made = 0; const got = [];
          const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/webp' });
          const q = new ThumbQueue('test-' + Date.now(), () => busy, (id, t) => got.push([id, t?.frames.length ?? 0]));
          for (const id of ['a', 'b']) q.want(id, async () => { made++; return { frames: [blob, blob], moving: true }; });
          await new Promise((r) => setTimeout(r, 600));
          const whileBusy = got.length;
          busy = false;
          await new Promise((r) => setTimeout(r, 900));
          const kept = await keptThumb(q['version'], 'a');
          const again = new ThumbQueue(q['version'], () => false, (id, t) => got.push([id + '-again', t?.frames.length ?? 0]));
          again.want('a', async () => { made++; return null; });
          await new Promise((r) => setTimeout(r, 300));
          return { whileBusy, got, made, kept: kept?.frames.length ?? 0 };
        };
        globalThis.thumbs = async () => {
          const out = [];
          for (const e of shelfEntries(reg)) {
            try {
              const t = await drawThumb(e, reg, location.href);
              let most = 0; for (const f of t?.frames ?? []) most = Math.max(most, await busy(f));
              const look = globalThis.LOOK?.includes(e.id) && t ? await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(t.frames[t.frames.length - 1]); }) : undefined;
              out.push({ id: e.id, frames: t?.frames.length ?? 0, moving: !!t?.moving, blank: !!t?.blank, busy: most, size: t ? Math.max(...t.frames.map((f) => f.size)) : 0, look });
            }
            catch (err) { out.push({ id: e.id, error: String(err.message ?? err) }); }
          }
          const catalog = await (await fetch('/sounds/catalog.json')).json();
          for (const s of [...SOUND_PRESETS, ...catalog.sounds.slice(0, 40)]) {
            try { const b = await samplesOf(s); const t = await soundThumb(s.title, b.getChannelData(0)); out.push({ id: 'sound:' + s.id, frames: t.frames.length, busy: await busy(t.frames[0]), size: t.frames[0].size }); }
            catch (err) { out.push({ id: 'sound:' + s.id, error: String(err.message ?? err) }); }
          }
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
    await launched.page.waitForFunction(() => 'thumbs' in globalThis);
    if (process.env.TRAMME_LOOK) await launched.page.evaluate((ids) => { (globalThis as any).LOOK = ids.split(','); }, process.env.TRAMME_LOOK);
    const all = await launched.page.evaluate(() => (globalThis as any).thumbs()) as { id: string; frames?: number; moving?: boolean; busy?: number; size?: number; error?: string }[];
    for (const t of all as { id: string; look?: string }[]) if (t.look) (await import('node:fs')).writeFileSync(`/tmp/thumb-${t.id.replace(/[^a-z0-9.-]/gi, '_')}.webp`, Buffer.from(t.look.split(',')[1], 'base64'));
    const bad: string[] = [];
    for (const t of all) {
      if (t.error) { bad.push(`${t.id}: ${t.error}`); continue; }
      if (!t.frames) { bad.push(`${t.id}: no thumbnail`); continue; }
      if ((t as { blank?: boolean }).blank) { if (!t.id.startsWith('node:')) bad.push(`${t.id}: blank, though it is not a layer alone`); continue; }
      // a flash or a full wipe fills each frame with one colour: it shows itself by changing from frame to frame
      if ((t.busy ?? 0) < 0.05 && !t.moving) bad.push(`${t.id}: nothing on its frame`);
      // an animation shows itself moving (plan F2.2)
      if (t.id.startsWith('motion:') && !t.moving) bad.push(`${t.id}: an animation whose thumbnail does not move`);
    }
    expect(bad).toEqual([]);
    const q = await launched.page.evaluate(() => (globalThis as any).queueCheck());
    expect(q).toEqual({ whileBusy: 0, got: [['a', 2], ['b', 2], ['a-again', 2]], made: 2, kept: 2 });
    // something moves: a title enters, a transition runs, particles fly
    expect(all.filter((t) => t.moving).length).toBeGreaterThan(10);
    expect(all.filter((t) => t.id.startsWith('motion:')).length).toBe(56);
    expect(all.filter((t) => t.id.startsWith('sound:')).length).toBeGreaterThan(40);
    expect(Math.max(...all.map((t) => t.size ?? 0))).toBeLessThan(60_000);
  } finally {
    await browser?.close();
    server.close();
  }
}, 900_000);
