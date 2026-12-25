// tramme render --transparent (plan D20): the composition's background left out of a format that keeps
// it, the document left as it is; PNG pictures as one zip with --zip; an MP4 refused.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { DOCUMENT, MANIFEST, newProject } from '@tramme/project';
import { CHROME } from '../src/browser.ts';
import { FFMPEG } from '../src/media.ts';

it.skipIf(!CHROME)('renders without the background, and PNG pictures as a zip', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'render-transparent-'));
  const made = newProject({ name: 'Clear', width: 160, height: 90, fps: 10, duration: 0.5 });
  const comp = made.doc.compositions[made.doc.root];
  comp.background = '#203040';
  comp.layers = { dot: { type: 'shape.ellipse', transform: { position: [80, 45] }, props: { size: [40, 40], fill: '#F59E0B' } } } as never;
  comp.order = ['dot'];
  const doc = JSON.stringify(made.doc);
  fs.writeFileSync(path.join(dir, DOCUMENT), doc);
  fs.writeFileSync(path.join(dir, MANIFEST), JSON.stringify(made.manifest));
  const main = path.resolve(import.meta.dirname, '../src/main.ts');
  const run = (...args: string[]) => spawnSync(process.execPath, [main, 'render', dir, ...args], { encoding: 'utf8' });
  try {
    const webm = path.join(dir, 'clear.webm');
    const r = run('--format', 'webm', '--transparent', '--out', webm);
    expect(r.status, r.stderr).toBe(0);
    expect(spawnSync(FFMPEG, ['-hide_banner', '-i', webm], { encoding: 'utf8' }).stderr).toMatch(/alpha_mode\s*:\s*1/i);
    // the corner clear in the first frame: decoded with its alpha
    const dec = spawnSync(FFMPEG, ['-v', 'error', '-c:v', 'libvpx-vp9', '-i', webm, '-frames:v', '1', '-pix_fmt', 'rgba', '-f', 'rawvideo', '-'], { encoding: 'buffer' }), px = dec.stdout;
    expect(px.length, dec.stderr.toString()).toBe(160 * 90 * 4);
    expect(px[(2 * 160 + 2) * 4 + 3]).toBeLessThan(16);
    expect(px[(45 * 160 + 80) * 4 + 3]).toBeGreaterThan(247);
    expect(fs.readFileSync(path.join(dir, DOCUMENT), 'utf8')).toBe(doc);
    const zip = path.join(dir, 'pictures.zip');
    expect(run('--format', 'png', '--transparent', '--out', path.join(dir, 'pictures'), '--zip', zip).status).toBe(0);
    expect([...fs.readFileSync(zip).subarray(0, 2)]).toEqual([0x50, 0x4b]);
    expect(run('--format', 'mp4', '--transparent').stderr).toContain('--transparent goes with --format webm, mov, gif or png');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}, 180_000);
