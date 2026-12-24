import { describe, expect, it } from 'vitest';
import { envFitSize, MAX_ENV_H, MAX_ENV_W } from '../src/gl3d.ts';

describe('environment texture sizing', () => {
  it('keeps standard 2K equirectangular maps untouched', () => {
    expect(envFitSize(2048, 1024)).toEqual({ width: 2048, height: 1024, scaled: false });
    expect(envFitSize(1024, 512)).toEqual({ width: 1024, height: 512, scaled: false });
  });

  it('downscales oversized 16K HDRIs while preserving aspect ratio', () => {
    expect(envFitSize(16384, 8192)).toEqual({ width: MAX_ENV_W, height: MAX_ENV_H, scaled: true });
    expect(envFitSize(4096, 2048)).toEqual({ width: MAX_ENV_W, height: MAX_ENV_H, scaled: true });
  });

  it('respects smaller hardware MAX_TEXTURE_SIZE limits', () => {
    expect(envFitSize(2048, 1024, 1024)).toEqual({ width: 1024, height: 512, scaled: true });
  });
});
