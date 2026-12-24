// The editor builds the same from any folder (plan C22): started from apps/editor, its page names
// its real bundle, never "/undefined", and a build that misses a file says so instead of succeeding.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const EDITOR = path.resolve(import.meta.dirname, '..');

describe('the editor\'s build', () => {
  it('works when started from its own folder', () => {
    // beside the editor, as its own dist is (a folder far up the tree hid the fault)
    const dist = fs.mkdtempSync(path.join(EDITOR, '.dist-test-'));
    try {
      execFileSync(process.execPath, ['build.ts'], { cwd: EDITOR, env: { ...process.env, TRAMME_DIST: dist, TRAMME_NOMINIFY: '1' }, stdio: 'pipe' });
      const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
      const src = /<script type="module" src="\/([^"]+)"/.exec(html)![1];
      expect(src).not.toContain('undefined');
      expect(fs.existsSync(path.join(dist, src))).toBe(true);
    } finally { fs.rmSync(dist, { recursive: true, force: true }); }
  }, 240_000);
});
