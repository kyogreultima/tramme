// A transition on a cut whose files have no frames to spare, in the real editor (plan G5.3): instead of a
// refusal, the choice beside the clip; holding the first and last frames lays it. Contributors without Chrome skip it.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { FFMPEG } from '../../src/media.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('files short of frames for a transition', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('asks what to do, and holding the frames lays it', async () => {
    const p = await openProject(editor.url, { width: 640, height: 360, duration: 4 });
    try {
      const { page } = p;
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tramme-short-'));
      execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25:duration=4', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', path.join(dir, 'clip.mp4')]);
      const r = await fetch(`${editor.url}/api/projects/${p.id}/files/assets/clip.mp4`, { method: 'PUT', body: new Uint8Array(fs.readFileSync(path.join(dir, 'clip.mp4'))), headers: { origin: editor.url } });
      fs.rmSync(dir, { recursive: true, force: true });
      expect(r.ok).toBe(true);
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), at = `/compositions/${c}`;
        T.commit('media', [
          { op: 'add', path: `${at}/fps`, value: 25 },
          { op: 'add', path: '/assets/clip', value: { type: 'video', src: 'assets/clip.mp4' } },
          // the first shot plays the end of the file, the second its start: no frame to spare on either side
          { op: 'add', path: `${at}/layers/one`, value: { type: 'video', in: 0, out: 2, props: { video: 'clip', start: 2, size: [640, 360] } } },
          { op: 'add', path: `${at}/layers/two`, value: { type: 'video', in: 2, out: 4, props: { video: 'clip', start: 0, size: [640, 360] } } },
          { op: 'replace', path: `${at}/order`, value: ['one', 'two'] },
        ]);
      });
      // the file read, its length known
      await new Promise((r) => setTimeout(r, 2500));
      const clip = await page.waitForSelector('.timeline [data-layer="two"]', { timeout: 10_000 });
      const b = (await clip!.boundingBox())!;
      await page.mouse.click(b.x + b.width * 0.6, b.y + b.height / 2, { button: 'right' });
      const pick = async (label: string) => {
        await page.waitForFunction((l) => [...document.querySelectorAll('.menu .menu-item')].some((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === l), { timeout: 10_000 }, label);
        await page.evaluate((l) => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === l)!.click(), label);
      };
      await pick('Transition from the shot before…');
      await pick('Crossfade');
      // the choice, not a refusal
      await page.waitForFunction(() => [...document.querySelectorAll('.menu')].some((m) => /lack .* of frames/.test(m.textContent ?? '')), { timeout: 10_000 });
      const shorten = await page.evaluate(() => [...document.querySelectorAll<HTMLButtonElement>('.menu .menu-item')].find((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === 'Shorten it to what fits')?.disabled);
      expect(shorten).toBe(true);
      await pick('Hold the first and last frames');
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.two.effects?.length === 1; }, { timeout: 10_000 });
      const l = await page.evaluate(() => { const T = (window as any).__tramme, x = T.S.doc.peek().compositions[T.S.compId.peek()].layers; return { in: x.two.in, start: x.two.props.start, out: x.one.out, d: x.two.effects[0].props.duration }; });
      // round the cut, in whole frames: the second shot starts before its file (its first frame held), the first ends past its own (its last held)
      expect(Math.abs(l.in + l.d / 2 - 2)).toBeLessThanOrEqual(1 / 25 + 1e-9);
      expect(l.start).toBeCloseTo(l.in - 2, 6);
      expect(l.start).toBeLessThan(0);
      expect(l.out).toBeCloseTo(l.in + l.d, 6);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 240_000);
});
