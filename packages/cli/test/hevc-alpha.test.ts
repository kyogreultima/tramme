// HEVC with transparency (plan D9): a mov whose alpha Safari plays, from the Mac's VideoToolbox
// encoder; elsewhere the render says so before it starts and points to the formats that work there.
import { describe, expect, it } from 'vitest';
import { hevcAlphaWorks } from '../src/hardware.ts';
import { checkAlphaCodec } from '../src/jobs.ts';
import { encoderArgs } from '../src/media.ts';

const job = { format: 'mov' as const, W: 640, H: 360, fps: 30, frames: 30, out: '/tmp/x.mov', audio: '/tmp/a.wav' };

describe('HEVC with transparency', () => {
  it('encodes with VideoToolbox, the alpha kept, tagged for Safari, the sound in AAC', () => {
    const args = encoderArgs({ ...job, alphaCodec: 'hevc' });
    const at = (flag: string) => args[args.indexOf(flag) + 1];
    expect(at('-c:v')).toBe('hevc_videotoolbox');
    expect(at('-alpha_quality')).toBe('0.75');
    expect(at('-tag:v')).toBe('hvc1');
    expect(args).toContain('bgra');
    expect(at('-c:a')).toBe('aac');
    expect(args).toContain('+faststart');
    // without it, ProRes 4444 as before
    expect(encoderArgs(job)).toContain('prores_ks');
    expect(() => encoderArgs({ ...job, alphaCodec: 'hevc', depth: 10 })).toThrow(/8 bits/);
  });

  it('is refused before the render where no encoder writes it', async () => {
    expect(await hevcAlphaWorks('linux')).toBe(false);
    expect(await hevcAlphaWorks('win32')).toBe(false);
    await expect(checkAlphaCodec({ format: 'mov', alphaCodec: 'hevc' }, async () => false)).rejects.toThrow(/needs a Mac.*ProRes 4444.*VP9/);
    await expect(checkAlphaCodec({ format: 'mp4', alphaCodec: 'hevc' }, async () => true)).rejects.toThrow(/--format mov/);
    await expect(checkAlphaCodec({ format: 'mov', alphaCodec: 'hevc' }, async () => true)).resolves.toBeUndefined();
    await expect(checkAlphaCodec({ format: 'mov' }, async () => false)).resolves.toBeUndefined();
  });
});
