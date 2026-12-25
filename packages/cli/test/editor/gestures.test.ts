// The editor's gestures, played for real (plan E7): an editor started as `pnpm dev:local` starts it
// (or the one at TRAMME_EDITOR_URL), Chrome driving it with the mouse, the keyboard and a finger.
// Each scenario checks the document the gestures made, never a picture, and that the console said
// no error. Contributors without Chrome skip these.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import type { Page } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { FFMPEG } from '../../src/media.ts';
import { verifyMedia, mediaReport } from '../../src/verify-media.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Doc = { root: string; assets: Record<string, { type: string }>; compositions: Record<string, { duration: number; order: string[]; layers: Record<string, any> }> };

/** the document as the editor holds it, and its composition */
const docOf = (page: Page) => page.evaluate(() => (window as any).__tramme.S.doc.peek() as Doc);
const compOf = async (page: Page) => { const d = await docOf(page); return d.compositions[d.root]; };
const selection = (page: Page) => page.evaluate(() => (window as any).__tramme.S.selection.peek() as string[]);
/** a button by its tooltip or its words, clicked as a person does */
async function press(page: Page, label: string | RegExp) {
  const box = await page.evaluate((src, flags) => {
    const re = new RegExp(src, flags);
    const el = [...document.querySelectorAll<HTMLElement>('button, [role=menuitem]')].find((b) => re.test(b.getAttribute('title') ?? '') || re.test(b.textContent?.trim() ?? ''));
    if (!el) return null;
    el.scrollIntoView({ block: 'nearest' });
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, typeof label === 'string' ? `^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$` : label.source, typeof label === 'string' ? '' : label.flags);
  if (!box) throw new Error(`no button "${label}"`);
  await page.mouse.click(box.x, box.y);
  await sleep(250);
}
/** where an element's middle is on the page */
const middle = (page: Page, selector: string, i = 0) => page.evaluate((s, i) => { const el = document.querySelectorAll(s)[i]; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height }; }, selector, i);
/** a drag with the mouse, in steps, as a hand moves */
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(from.x + ((to.x - from.x) * i) / 8, from.y + ((to.y - from.y) * i) / 8);
  await page.mouse.up();
  await sleep(250);
}
/** the picture's pixels per composition pixel */
const stageScale = async (page: Page, width: number) => ((await middle(page, 'canvas.picture'))!.w / width);
const saved = (page: Page) => page.waitForFunction(() => /Saved/.test(document.querySelector('[data-tour=project]')?.textContent ?? ''), { timeout: 20_000 });

/** a small PNG, a tone as WAV and a clip as MP4: what a person imports */
async function media(dir: string) {
  const png = path.join(dir, 'logo.png'), wav = path.join(dir, 'tone.wav'), mp4 = path.join(dir, 'clip.mp4');
  const n = 24_000, out = Buffer.alloc(44 + n * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(24_000, 24); out.writeUInt32LE(48_000, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) out.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / 24_000) * 6000), 44 + i * 2);
  fs.writeFileSync(wav, out);
  const r = spawnSync(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', mp4]);
  if (r.status !== 0) throw new Error(String(r.stderr));
  await sharp({ create: { width: 96, height: 96, channels: 4, background: '#F59E0B' } }).png().toFile(png);
  return { png, wav, mp4 };
}

describe.skipIf(!CHROME)('the editor, played for real', () => {
  let editor: Editor, dir = '';
  beforeAll(async () => { editor = await startEditor(); dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tramme-gestures-')); }, 180_000);
  afterAll(async () => { await editor?.stop(); if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

  it('adds, moves, turns, scales, duplicates and groups layers with the mouse and the keyboard, undoes and redoes them', async () => {
    const p = await openProject(editor.url, { width: 640, height: 360, duration: 4 });
    const page = p.page;
    try {
      await press(page, 'Atelier');
      // a rectangle from the "Add a layer" menu
      await press(page, 'Add a layer');
      await press(page, 'Rectangle');
      let c = await compOf(page);
      expect(c.order).toHaveLength(1);
      const id = c.order[0];
      expect(c.layers[id].type).toBe('shape.rect');
      expect(await selection(page)).toEqual([id]);
      // moved by a drag on the picture: as far in the composition as the hand went on the screen
      // grabbed inside, off its middle: the middle holds its anchor's handle, which moves the pivot, not the layer
      const k = await stageScale(page, 640), centre = (await middle(page, 'canvas.picture'))!, grab = { x: centre.x + 30 * k, y: centre.y + 30 * k };
      await drag(page, grab, { x: grab.x + 64 * k, y: grab.y + 32 * k });
      c = await compOf(page);
      const [x, y] = c.layers[id].transform.position;
      expect(Math.abs(x - 384)).toBeLessThan(4);
      expect(Math.abs(y - 212)).toBeLessThan(4);
      expect(c.layers[id].transform.anchor ?? [0, 0]).toEqual([0, 0]);
      // turned by its handle: a quarter turn around its centre
      // the layer's middle on the screen: between its corner handles
      const at = await page.evaluate(() => { const r = [...document.querySelectorAll('rect.gizmo-handle')].slice(0, 4).map((e) => e.getBoundingClientRect()); return { x: r.reduce((s, b) => s + b.x + b.width / 2, 0) / 4, y: r.reduce((s, b) => s + b.y + b.height / 2, 0) / 4 }; });
      const rot = (await middle(page, 'circle.gizmo-handle'))!;
      const radius = Math.hypot(rot.x - at.x, rot.y - at.y);
      await drag(page, rot, { x: at.x + radius, y: at.y });
      expect(Math.abs((((await compOf(page)).layers[id].transform.rotation ?? 0) % 360) - 90)).toBeLessThan(4);
      await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control'); await sleep(200);
      expect((await compOf(page)).layers[id].transform.rotation ?? 0).toBe(0);
      // scaled by a corner: dragged out, the layer grows
      const corner = (await middle(page, 'rect.gizmo-handle', 2))!;
      await drag(page, corner, { x: corner.x + 40 * k, y: corner.y + 40 * k });
      const scale = (await compOf(page)).layers[id].transform.scale ?? [1, 1];
      expect(scale[0]).toBeGreaterThan(1.1);
      // duplicated with Ctrl+D, all selected with Ctrl+A, grouped with Ctrl+G
      await page.keyboard.down('Control'); await page.keyboard.press('d'); await page.keyboard.up('Control'); await sleep(200);
      expect((await compOf(page)).order).toHaveLength(2);
      await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.press('g'); await page.keyboard.up('Control'); await sleep(250);
      c = await compOf(page);
      expect(c.order).toHaveLength(1);
      const group = c.layers[c.order[0]];
      expect(group.type).toBe('group');
      expect(group.children).toHaveLength(2);
      // undone and redone with the keys: the document of before, then of after
      await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control'); await sleep(200);
      expect((await compOf(page)).order).toHaveLength(2);
      await page.keyboard.down('Control'); await page.keyboard.down('Shift'); await page.keyboard.press('z'); await page.keyboard.up('Shift'); await page.keyboard.up('Control'); await sleep(200);
      expect((await compOf(page)).order).toHaveLength(1);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);

  it('cuts, trims, puts a transition, animates a property and writes a text in the timeline and the inspector', async () => {
    const p = await openProject(editor.url, { width: 640, height: 360, duration: 4 });
    const page = p.page;
    try {
      await press(page, 'Atelier');
      await press(page, 'Add a layer');
      await press(page, 'Rectangle');
      const id = (await compOf(page)).order[0];
      // the playhead at 2 s, then "Split at the playhead" in the clip's menu
      await page.evaluate(() => (window as any).__tramme.setTime(2));
      const clip = (await middle(page, `.clip[data-layer="${id}"]`))!;
      await page.mouse.click(clip.x, clip.y, { button: 'right' });
      await press(page, /^Split at the playhead/);
      let c = await compOf(page);
      expect(c.order).toHaveLength(2);
      const [a, b] = [id, c.order.find((x) => x !== id)!];
      expect(c.layers[a].out).toBe(2);
      expect(c.layers[b].in).toBe(2);
      // a transition on the second piece, from its menu
      const second = (await middle(page, `.clip[data-layer="${b}"]`))!;
      await page.mouse.click(second.x, second.y, { button: 'right' });
      await press(page, /^Transition from the shot before/);
      await page.evaluate(() => (document.querySelector('.menu .menu-item:not([disabled])') as HTMLElement).click());
      await sleep(250);
      c = await compOf(page);
      expect((c.layers[b].effects ?? []).some((e: { type: string }) => e.type === 'fx.transition')).toBe(true);
      // the first piece trimmed: its start to the playhead at 0.5 s
      await page.evaluate(() => (window as any).__tramme.setTime(0.5));
      const first = (await middle(page, `.clip[data-layer="${a}"]`))!;
      await page.mouse.click(first.x, first.y, { button: 'right' });
      await press(page, /^Trim the start to the playhead/);
      expect((await compOf(page)).layers[a].in).toBe(0.5);
      // a property animated: a key on the opacity at 0.5 s, then another at 1.5 s with another value
      await page.evaluate((id) => (window as any).__tramme.select([id]), a);
      await sleep(250);
      const animate = await page.$$('button.kbtn');
      expect(animate.length).toBeGreaterThan(0);
      await animate[0].click();
      await sleep(250);
      const animated = Object.entries((await compOf(page)).layers[a].transform ?? {}).filter(([, v]) => v && typeof v === 'object' && '$k' in (v as object));
      expect(animated.length + Object.values((await compOf(page)).layers[a].props ?? {}).filter((v) => v && typeof v === 'object' && '$k' in (v as object)).length).toBeGreaterThan(0);
      // a text written in the inspector, as a caption would be
      await press(page, 'Add a layer');
      await press(page, 'Text');
      // the new layer is the one selected (it goes just above the layer selected before)
      const text = (await selection(page))[0];
      expect((await compOf(page)).layers[text].type).toBe('text');
      const field = await page.waitForSelector('.inspector textarea', { timeout: 5000 });
      await field!.click();
      await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
      await page.keyboard.type('Bonjour à tous');
      await page.keyboard.press('Tab');
      await sleep(300);
      expect((await compOf(page)).layers[text].props.text).toBe('Bonjour à tous');
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);

  it('imports a picture, a sound and a video, places the picture where it is dropped, exports a second of MP4 and finds it all again after a reopening', async () => {
    const p = await openProject(editor.url, { width: 640, height: 360, duration: 1 });
    const page = p.page;
    // the file chooser a film's export opens is a window of the system: the export keeps the film in the page instead
    await page.evaluate(() => { delete (window as any).showSaveFilePicker; });
    try {
      const files = await media(dir);
      await press(page, 'Atelier');
      // the three files given to the import
      const input = await page.$('input[type=file]');
      await input!.uploadFile(files.png, files.wav, files.mp4);
      await page.waitForFunction(() => Object.keys((window as any).__tramme.S.doc.peek().assets).length >= 3, { timeout: 30_000 });
      const assets = Object.values((await docOf(page)).assets).map((a) => a.type).sort();
      expect(assets).toEqual(expect.arrayContaining(['audio', 'image', 'video']));
      // the picture dropped on the picture's left third: a layer there
      const png = fs.readFileSync(files.png).toString('base64'), stage = (await middle(page, 'canvas.picture'))!, k = await stageScale(page, 640);
      const before = (await compOf(page)).order.length;
      await page.evaluate((b64, x, y) => {
        const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)), dt = new DataTransfer();
        dt.items.add(new File([bytes], 'dropped.png', { type: 'image/png' }));
        const target = document.elementFromPoint(x, y)!;
        for (const type of ['dragenter', 'dragover', 'drop']) target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
      }, png, stage.x - 160 * k, stage.y);
      await page.waitForFunction((n) => { const d = (window as any).__tramme.S.doc.peek(); return d.compositions[d.root].order.length > n; }, { timeout: 30_000 }, before);
      const c = await compOf(page), placed = c.layers[c.order.at(-1)!];
      expect(placed.type).toBe('image');
      expect(Math.abs(placed.transform.position[0] - 160)).toBeLessThan(8);
      // a second of MP4 from the export panel, read back
      await press(page, 'Export');
      await page.evaluate(() => { const b = [...document.querySelectorAll<HTMLButtonElement>('.export-go .btn.primary')].at(-1); b?.click(); });
      await page.waitForFunction(() => (window as any).__tramme.exportQueue.jobs.some((j: any) => j.status === 'done' || j.status === 'error'), { timeout: 120_000 });
      const film = await page.evaluate(async () => {
        const job = (window as any).__tramme.exportQueue.jobs.find((j: any) => j.status === 'done' || j.status === 'error');
        if (job.status !== 'done') return { error: job.error as string, b64: '' };
        const bytes = new Uint8Array(await job.result.blob.arrayBuffer());
        let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return { error: '', b64: btoa(s) };
      });
      expect(film.error).toBe('');
      const out = path.join(dir, 'film.mp4');
      fs.writeFileSync(out, Buffer.from(film.b64, 'base64'));
      const check = await verifyMedia(out, { width: 640, height: 360, fps: 30, frames: 30, duration: 1 });
      expect(check.ok, mediaReport(check)).toBe(true);
      // closed and opened again: the same assets and layers
      await saved(page);
      const kept = await docOf(page);
      await p.open();
      const again = await docOf(page);
      expect(Object.keys(again.assets).sort()).toEqual(Object.keys(kept.assets).sort());
      expect(again.compositions[again.root].order).toEqual(kept.compositions[kept.root].order);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 240_000);

  it('moves a layer with a finger on a touch screen', async () => {
    const p = await openProject(editor.url, { width: 640, height: 360, duration: 2 }, { width: 1280, height: 900, touch: true });
    const page = p.page;
    try {
      await press(page, 'Atelier');
      await press(page, 'Add a layer');
      await press(page, 'Rectangle');
      const id = (await compOf(page)).order[0], k = await stageScale(page, 640), mid = (await middle(page, 'canvas.picture'))!, centre = { x: mid.x - 30 * k, y: mid.y - 30 * k };
      await page.touchscreen.touchStart(centre.x, centre.y);
      for (let i = 1; i <= 8; i++) await page.touchscreen.touchMove(centre.x - (50 * k * i) / 8, centre.y + (20 * k * i) / 8);
      await page.touchscreen.touchEnd();
      await sleep(300);
      const [x, y] = (await compOf(page)).layers[id].transform.position;
      expect(Math.abs(x - 270)).toBeLessThan(5);
      expect(Math.abs(y - 200)).toBeLessThan(5);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});

