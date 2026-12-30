// tramme render --data (plan P8.4): a film per row of a table, each row's file in place of the stand-in named
// like its column, the files named from a pattern and the row's columns, the document left as it is.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { DOCUMENT, MANIFEST, newProject } from '@tramme/project';
import { CHROME } from '../src/browser.ts';
import { FFMPEG } from '../src/media.ts';

it.skipIf(!CHROME)('renders a film per row of a CSV, each with its own picture', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'render-rows-'));
  const made = newProject({ name: 'Offer', width: 160, height: 90, fps: 10, duration: 0.5 });
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  for (const [name, c] of [['grey', 'gray'], ['red', 'red'], ['blue', 'blue']]) spawnSync(FFMPEG, ['-v', 'error', '-f', 'lavfi', '-i', `color=c=${c}:s=16x16`, '-frames:v', '1', path.join(dir, 'assets', `${name}.png`)]);
  made.doc.assets = { photo: { type: 'image', src: 'assets/grey.png', name: 'photo' }, red: { type: 'image', src: 'assets/red.png', name: 'Red' }, blue: { type: 'image', src: 'assets/blue.png', name: 'Blue' } } as never;
  const comp = made.doc.compositions[made.doc.root];
  comp.background = '#000000';
  comp.layers = { p: { type: 'image', transform: { position: [80, 45] }, props: { image: 'photo', size: [160, 90] } } } as never;
  comp.order = ['p'];
  const doc = JSON.stringify(made.doc);
  fs.writeFileSync(path.join(dir, DOCUMENT), doc);
  fs.writeFileSync(path.join(dir, MANIFEST), JSON.stringify(made.manifest));
  fs.writeFileSync(path.join(dir, 'clients.csv'), 'name;photo\nBen;Red\nChloé;blue.png\n');
  const main = path.resolve(import.meta.dirname, '../src/main.ts');
  const out = path.join(dir, 'versions');
  try {
    const r = spawnSync(process.execPath, [main, 'render', dir, '--data', path.join(dir, 'clients.csv'), '--out', out, '--name', 'offer-{name}', '--format', 'mp4'], { encoding: 'utf8' });
    expect(r.status, r.stderr + r.stdout).toBe(0);
    expect(fs.readdirSync(out).sort()).toEqual(['offer-Ben.mp4', 'offer-Chloé.mp4']);
    // the middle of each film's first frame: its row's colour
    const centre = (file: string) => { const px = spawnSync(FFMPEG, ['-v', 'error', '-i', path.join(out, file), '-frames:v', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], { encoding: 'buffer' }).stdout; const i = (45 * 160 + 80) * 3; return [px[i], px[i + 1], px[i + 2]]; };
    const [ben, chloe] = [centre('offer-Ben.mp4'), centre('offer-Chloé.mp4')];
    expect(ben[0]).toBeGreaterThan(200); expect(ben[2]).toBeLessThan(60);
    expect(chloe[2]).toBeGreaterThan(200); expect(chloe[0]).toBeLessThan(60);
    expect(fs.readFileSync(path.join(dir, DOCUMENT), 'utf8')).toBe(doc);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}, 240_000);
