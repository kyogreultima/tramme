import { describe, expect, it } from 'vitest';
import { encoderArgs, type EncoderJob } from '../src/media.ts';

const job = (over: Partial<EncoderJob> = {}): EncoderJob => ({ format: 'mp4', W: 1920, H: 1080, fps: 30, frames: 60, out: 'film.mp4', depth: 10, ...over });
const after = (args: string[], flag: string) => args[args.indexOf(flag) + 1];

describe('an HDR export on the command line', () => {
  it('tags a PQ film BT.2020 and SMPTE 2084, with the HDR10 metadata', () => {
    const args = encoderArgs(job({ hdr: 'pq' }));
    expect(after(args, '-color_primaries')).toBe('bt2020');
    expect(after(args, '-color_trc')).toBe('smpte2084');
    expect(after(args, '-colorspace')).toBe('bt2020nc');
    expect(after(args, '-vf')).toBe('scale=out_color_matrix=bt2020nc:out_range=tv');
    const x265 = after(args, '-x265-params');
    expect(x265).toContain('hdr10=1');
    expect(x265).toContain('master-display=');
    expect(x265).toContain('max-cll=203,203');
  });

  it('tags an HLG film ARIB STD-B67, without the PQ metadata', () => {
    const args = encoderArgs(job({ hdr: 'hlg' }));
    expect(after(args, '-color_trc')).toBe('arib-std-b67');
    expect(after(args, '-x265-params')).not.toContain('master-display');
  });

  it('tags ProRes and VP9 the same way', () => {
    expect(after(encoderArgs(job({ format: 'mov', out: 'film.mov', hdr: 'pq' })), '-color_trc')).toBe('smpte2084');
    expect(after(encoderArgs(job({ format: 'webm', out: 'film.webm', hdr: 'hlg' })), '-color_trc')).toBe('arib-std-b67');
  });

  it('refuses HDR at 8 bits, or in a format that cannot carry it', () => {
    expect(() => encoderArgs(job({ hdr: 'pq', depth: 8 }))).toThrow(/10 bits/);
    expect(() => encoderArgs(job({ format: 'png', out: 'frames', hdr: 'pq' }))).toThrow(/10 bits/);
  });

  it('keeps SDR exports in BT.709', () => {
    expect(after(encoderArgs(job()), '-color_trc')).toBe('bt709');
    expect(after(encoderArgs(job()), '-vf')).toBe('scale=out_color_matrix=bt709:out_range=tv');
  });
});
