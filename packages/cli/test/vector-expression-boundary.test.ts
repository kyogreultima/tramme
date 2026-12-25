import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { newProject } from '@tramme/project';
import { CHROME } from '../src/browser.ts';

describe('CLI vector expression boundary', () => {
  it('refuses isolated checks off the render page', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tramme-vector-expression-'));
    try {
      const doc = newProject({ name: 'Expression', width: 64, height: 64, fps: 1, duration: 1 }).doc;
      doc.compositions.main.layers.rect = { type: 'shape.rect', transform: {}, props: { size: [64, 64], fill: { $expr: '"#ff0000"' } } } as never;
      doc.compositions.main.order = ['rect'];
      const file = path.join(dir, 'document.tramme.json');
      fs.writeFileSync(file, JSON.stringify(doc));
      // the picture checks run on the render page, where a render runs the expressions; --isolate keeps the code off it
      const check = spawnSync(process.execPath, ['packages/cli/src/main.ts', 'check', file, '--isolate'], {
        encoding: 'utf8', cwd: process.cwd(), timeout: 20_000,
      });
      expect(check.status).toBe(1);
      expect(check.stderr).toMatch(/run on the render page/);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }, 30_000);

  it.skipIf(!CHROME)('checks an expression-bearing project on the render page, never in this process', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tramme-check-expression-'));
    try {
      const doc = newProject({ name: 'Expression', width: 1080, height: 1920, fps: 1, duration: 2 }).doc;
      doc.compositions.main.layers.title = { type: 'text', transform: { position: [540, 960] }, props: { text: { $expr: '"Edge " + "title"' }, size: 20, align: 'center' } } as never;
      doc.compositions.main.order = ['title'];
      const file = path.join(dir, 'document.tramme.json');
      fs.writeFileSync(file, JSON.stringify(doc));
      const check = spawnSync(process.execPath, ['packages/cli/src/main.ts', 'check', file], { encoding: 'utf8', cwd: process.cwd(), timeout: 60_000 });
      expect(check.stderr).toBe('');
      expect(check.status).toBe(0);
      // the text is read where the expression gave it: too small for a phone
      expect(check.stdout).toContain('too small to read on a phone');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }, 90_000);

  it.skipIf(!CHROME)('converts an expression-bearing project in the render page sandbox', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tramme-vector-sandbox-'));
    try {
      const doc = newProject({ name: 'Expression', width: 64, height: 64, fps: 1, duration: 1 }).doc;
      doc.compositions.main.layers.rect = { type: 'shape.rect', transform: {}, props: { size: [64, 64], fill: { $expr: '"#ff" + "0000"' } } } as never;
      doc.compositions.main.order = ['rect'];
      const file = path.join(dir, 'document.tramme.json');
      fs.writeFileSync(file, JSON.stringify(doc));
      for (const format of ['svg', 'lottie']) {
        const out = path.join(dir, `out.${format}`);
        const run = spawnSync(process.execPath, ['packages/cli/src/main.ts', 'export', file, '--format', format, '--out', out, '--isolate'], { encoding: 'utf8', cwd: process.cwd(), timeout: 60_000 });
        expect(run.status, run.stderr).toBe(0);
        const text = fs.readFileSync(out, 'utf8');
        if (format === 'svg') expect(text.toLowerCase()).toMatch(/#ff0000|rgb\(255, ?0, ?0\)/);
        else expect(JSON.parse(text)).toMatchObject({ layers: expect.any(Array) });
      }
      // and compares it with its frame, the expression run by the render page (plan D16)
      const compare = spawnSync(process.execPath, ['packages/cli/src/main.ts', 'check-export', file, '--format', 'svg', '--t', '0.5', '--min', '30', '--out', path.join(dir, 'check')], { encoding: 'utf8', cwd: process.cwd(), timeout: 60_000 });
      expect(compare.status, compare.stderr).toBe(0);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }, 120_000);
});
