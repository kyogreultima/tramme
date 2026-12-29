import { describe, expect, it } from 'vitest';
import { animatedType, frameIndexAt } from '../src/animated-picture.ts';

describe('an animated picture as a video (plan N2)', () => {
  it('shows each frame for its own length, looping', () => {
    // three frames: 0.1 s, 0.5 s, 0.2 s
    const starts = [0, 0.1, 0.6], total = 0.8;
    expect([0, 0.05, 0.1, 0.59, 0.6, 0.79].map((t) => frameIndexAt(starts, total, t))).toEqual([0, 0, 1, 1, 2, 2]);
    // past its end it starts again
    expect([0.8, 0.95, 1.45, 8.45].map((t) => frameIndexAt(starts, total, t))).toEqual([0, 1, 2, 1]);
    expect(frameIndexAt([], 0, 3)).toBe(0);
  });

  it('tells its type by its first bytes', () => {
    const b = (s: string, at = 0) => { const a = new Uint8Array(16); for (let i = 0; i < s.length; i++) a[at + i] = s.charCodeAt(i); return a; };
    expect(animatedType(b('GIF89a'))).toBe('image/gif');
    const webp = b('RIFF'); webp.set(b('WEBP').subarray(0, 4), 8);
    expect(animatedType(webp)).toBe('image/webp');
    const png = b('\x89PNG');
    expect(animatedType(png)).toBe('image/png');
    expect(animatedType(b('ftyp', 4))).toBe('image/avif');
    expect(animatedType(b('nothing'))).toBeNull();
  });
});
