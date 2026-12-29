// Animated pictures as videos without sound (plan N2), made by FFmpeg and imported for real: a GIF, an animated
// WebP and an APNG with half-transparent frames come in as videos, play each frame at its pace, loop, and keep
// their transparency. Contributors without Chrome skip it.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { FFMPEG } from '../../src/media.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const ff = (...args: string[]) => { const r = spawnSync(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', ...args]); if (r.status !== 0) throw new Error(String(r.stderr)); };

describe.skipIf(!CHROME)('animated pictures', () => {
  let editor: Editor, dir = '';
  beforeAll(async () => { editor = await startEditor(); dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tramme-animated-')); }, 180_000);
  afterAll(async () => { await editor?.stop(); if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

  it('come in as videos that play, loop and keep their transparency', async () => {
    const f = (name: string) => path.join(dir, name);
    // five frames a second for a second, each a different picture
    ff('-f', 'lavfi', '-i', 'testsrc2=size=64x48:rate=5:duration=1', '-loop', '0', f('moving.gif'));
    ff('-f', 'lavfi', '-i', 'testsrc2=size=64x48:rate=5:duration=1', '-c:v', 'libwebp_anim', '-loop', '0', f('moving.webp'));
    ff('-f', 'lavfi', '-i', 'testsrc2=size=64x48:rate=5:duration=1,format=rgba,colorchannelmixer=aa=0.5', '-plays', '0', '-f', 'apng', f('ghost.png'));
    const p = await openProject(editor.url, { width: 64, height: 48, duration: 3 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => document.querySelector<HTMLElement>('[data-tour="left-tab-assets"]')!.click());
      const input = await page.waitForSelector('.panel-body input[type=file][accept]');
      await input!.uploadFile(f('moving.gif'), f('moving.webp'), f('ghost.png'));
      await page.waitForFunction(() => Object.keys((window as any).__tramme.S.doc.peek().assets).length >= 3, { timeout: 60_000 });
      const assets = await page.evaluate(() => Object.entries((window as any).__tramme.S.doc.peek().assets as Record<string, { src: string; type: string }>).map(([id, a]) => ({ id, name: a.src.split('/').pop(), type: a.type })));
      expect(assets.map((a) => [a.name, a.type]).sort()).toEqual([['ghost.png', 'video'], ['moving.gif', 'video'], ['moving.webp', 'video']]);

      // on the timeline for three seconds: each opened as frames with their lengths
      await page.evaluate((list) => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), ops: any[] = [];
        list.forEach((a: { id: string }, i: number) => { ops.push({ op: 'add', path: `/compositions/${c}/layers/l${i}`, value: { type: 'video', in: 0, out: 3, props: { video: a.id } } }, { op: 'add', path: `/compositions/${c}/order/-`, value: `l${i}` }); });
        T.commit('pictures', ops);
      }, assets);
      for (const a of assets) {
        await page.waitForFunction((id) => !!(window as any).__tramme.preview.renderer?.assets.get(id)?.duration, { timeout: 30_000 }, a.id);
        const seen = await page.evaluate((id) => {
          const v = (window as any).__tramme.preview.renderer.assets.get(id), c = new OffscreenCanvas(v.width, v.height), g = c.getContext('2d')!;
          const at = (t: number) => { g.clearRect(0, 0, c.width, c.height); g.drawImage(v.frameAt(t).image, 0, 0); return Array.from(g.getImageData(0, 0, c.width, c.height).data); };
          const same = (x: number[], y: number[]) => x.every((n, i) => n === y[i]);
          const f0 = at(0.05), f1 = at(0.25), loop = at(1.05);
          return { duration: v.duration, width: v.width, changes: !same(f0, f1), loops: same(f0, loop), alpha: f0[3] };
        }, a.id);
        expect(seen.duration, a.name).toBeCloseTo(1, 1);
        expect(seen.width).toBe(64);
        expect(seen.changes, a.name).toBe(true);
        expect(seen.loops, a.name).toBe(true);
        if (a.name === 'ghost.png') expect(Math.abs(seen.alpha - 128)).toBeLessThan(4);
        else expect(seen.alpha).toBe(255);
      }
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 300_000);
});
