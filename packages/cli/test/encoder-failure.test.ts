import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { encoder } from '../src/media.ts';

describe('an ffmpeg that quits before the frames', () => {
  it('fails with what ffmpeg said, not the broken pipe it leaves', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tramme-enc-'));
    try {
      // a quality libx264 refuses: ffmpeg quits as it opens the output
      const enc = encoder({ format: 'mp4', W: 64, H: 64, fps: 30, frames: 30, out: path.join(dir, 'x.mp4'), crf: -5, quality: 'master' });
      const frame = Buffer.alloc(64 * 64 * 4);
      let error: Error | undefined;
      try { for (let i = 0; i < 30; i++) await enc.write(frame); await enc.end(); } catch (e) { error = e as Error; }
      expect(error?.message).toMatch(/^ffmpeg failed/);
      expect(error?.message).not.toMatch(/EPIPE|EOF/);
      expect(error?.message).toMatch(/libx264/);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
});
