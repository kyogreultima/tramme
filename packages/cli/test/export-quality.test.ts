import { describe, expect, it } from 'vitest';
import { encoderArgs, type EncoderJob } from '../src/media.ts';

const job = (over: Partial<EncoderJob> = {}): EncoderJob => ({ format: 'mp4', W: 1920, H: 1080, fps: 30, frames: 60, out: 'film.mp4', ...over });
const after = (args: string[], flag: string) => args[args.indexOf(flag) + 1];

describe('the two qualities of an export', () => {
  it('encodes fast by default: the quick preset, for the web and social networks', () => {
    const args = encoderArgs(job());
    expect(after(args, '-preset')).toBe('veryfast');
    expect(after(args, '-crf')).toBe('18');
  });

  it('encodes a master with the slow preset, the best picture for its size', () => {
    const args = encoderArgs(job({ quality: 'master' }));
    expect(after(args, '-preset')).toBe('slow');
    expect(after(args, '-crf')).toBe('16');
  });

  it('keeps a CRF given by hand at either quality', () => {
    expect(after(encoderArgs(job({ crf: 22 })), '-crf')).toBe('22');
    expect(after(encoderArgs(job({ crf: 12, quality: 'master' })), '-crf')).toBe('12');
  });

  it('ignores hardware when a software CRF is requested', () => {
    const hardware = { name: 'h264_nvenc', args: [], pixFmt: 'yuv420p' };
    expect(after(encoderArgs(job({ hardware, crf: 22 })), '-c:v')).toBe('libx264');
  });

  it('follows the quality for VP9 and 10-bit H.265 too', () => {
    expect(after(encoderArgs(job({ format: 'webm', out: 'film.webm' })), '-cpu-used')).toBe('4');
    expect(after(encoderArgs(job({ format: 'webm', out: 'film.webm', quality: 'master' })), '-cpu-used')).toBe('2');
    expect(after(encoderArgs(job({ depth: 10, quality: 'master' })), '-preset')).toBe('slow');
  });
});

describe('a quality named as in the editor (plan D3)', () => {
  it('encodes at its bitrate in place of the CRF, held within two seconds of buffer, its sound at its rate', () => {
    const args = encoderArgs(job({ level: 'light', audio: 'mix.wav' }));
    expect(args).not.toContain('-crf');
    expect(after(args, '-b:v')).toBe('4000000');
    expect(after(args, '-maxrate')).toBe('6000000');
    expect(after(args, '-bufsize')).toBe('8000000');
    expect(after(args, '-b:a')).toBe('96k');
    expect(args.filter((a) => a === '-b:a')).toHaveLength(1);
    // 720p: the bitrate follows the pixels to the power 0.75
    expect(Number(after(encoderArgs(job({ level: 'normal', W: 1280, H: 720 })), '-b:v'))).toBe(Math.round(8e6 * (4 / 9) ** 0.75));
  });

  it('a CRF given by hand wins; a quality leaves the hardware encoder aside; VP9 and H.265 at their own rates', () => {
    expect(after(encoderArgs(job({ level: 'light', crf: 20 })), '-crf')).toBe('20');
    const hardware = { name: 'h264_nvenc', args: [], pixFmt: 'yuv420p' };
    expect(after(encoderArgs(job({ hardware, level: 'high' })), '-c:v')).toBe('libx264');
    expect(after(encoderArgs(job({ format: 'webm', out: 'film.webm', level: 'normal' })), '-b:v')).toBe(String(Math.round(8e6 * 0.6)));
    expect(after(encoderArgs(job({ depth: 10, level: 'max' })), '-b:v')).toBe(String(Math.round(26e6 * 0.6)));
  });
});
