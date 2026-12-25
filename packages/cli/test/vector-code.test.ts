import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { newProject } from '@tramme/project';
import { CHROME } from '../src/browser.ts';

// plan D16: layers drawn by code reach the vector files, recorded as shapes or drawn as pictures by the render page
describe.skipIf(!CHROME)('vector exports of layers drawn by code', () => {
  const project = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tramme-vector-code-'));
    const doc = newProject({ name: 'Code', width: 320, height: 180, fps: 10, duration: 1 }).doc;
    doc.compositions.main.background = '#101418';
    doc.compositions.main.layers = {
      sparks: { type: 'particles', name: 'Sparks', transform: { position: [160, 150] }, props: { rate: 30, preroll: 1, speed: 160 } },
      ball: { type: 'shape.ellipse', name: 'Ball', transform: { position: { $k: [{ t: 0, v: [40, 60] }, { t: 1, v: [280, 60] }] } }, props: { size: [40, 40], fill: '#2ec4b6' } },
    } as never;
    doc.compositions.main.order = ['sparks', 'ball'];
    const file = path.join(dir, 'document.tramme.json');
    fs.writeFileSync(file, JSON.stringify(doc));
    return { dir, file };
  };
  const cli = (args: string[]) => spawnSync(process.execPath, ['packages/cli/src/main.ts', ...args], { encoding: 'utf8', cwd: process.cwd(), timeout: 120_000 });

  it('an SVG matches the frame, particles included', () => {
    const { dir, file } = project();
    try {
      const run = cli(['check-export', file, '--format', 'svg', '--t', '0.5', '--min', '30', '--out', path.join(dir, 'check')]);
      expect(run.status, run.stderr + run.stdout).toBe(0);
      expect(run.stdout).not.toContain('left out');
      const svg = fs.readFileSync(path.join(dir, 'check', 'document_svg_0.500.svg'), 'utf8');
      // the sparks as vector shapes, not a picture
      expect(svg).toMatch(/<g id="sparks"[^>]*>.*<path /s);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }, 180_000);

  it('a Lottie file carries them as pictures, an animated SVG refuses them, by name', () => {
    const { dir, file } = project();
    try {
      const out = path.join(dir, 'film.lottie.json');
      const run = cli(['export', file, '--format', 'lottie', '--out', out]);
      expect(run.status, run.stderr).toBe(0);
      expect(run.stdout).toMatch(/"Sparks" \(particles\) comes as \d+ pictures in Lottie/);
      const lottie = JSON.parse(fs.readFileSync(out, 'utf8'));
      expect(lottie.assets.filter((a: { p?: string }) => a.p?.startsWith('data:image/png')).length).toBeGreaterThan(1);
      const animated = cli(['export', file, '--format', 'svg', '--animated', '--out', path.join(dir, 'film.svg')]);
      expect(animated.status).toBe(1);
      expect(animated.stderr).toContain('"Sparks" (particles) is drawn by code');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }, 180_000);
});
