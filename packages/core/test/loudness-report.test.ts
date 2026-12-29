import { describe, expect, it } from 'vitest';
import { loudnessReport, PLATFORM_TARGETS, platformVerdict } from '../src/index.ts';

const RATE = 48000;
/** a 1 kHz sine at `amp` for `seconds`, the same on both sides */
const sine = (amp: number, seconds: number) => { const x = Float32Array.from({ length: RATE * seconds }, (_, i) => amp * Math.sin((2 * Math.PI * 1000 * i) / RATE)); return [x, x.slice()]; };

describe('a mix against the platforms (plan M10)', () => {
  it('measures the integrated loudness, the loudest moments and the true peak', () => {
    // a 1 kHz sine peaking at -20 dBFS on both sides reads -20 LUFS (the ITU's own reference)
    const r = loudnessReport(sine(0.1, 5), RATE);
    expect(r.integrated).toBeCloseTo(-20, 1);
    expect(r.momentaryMax).toBeCloseTo(r.integrated, 0);
    expect(r.shortTermMax).toBeCloseTo(r.integrated, 0);
    expect(r.truePeak).toBeCloseTo(-20, 0);
  });

  it('says how far a mix is from each platform, and when its peaks go over', () => {
    const youtube = PLATFORM_TARGETS.find((p) => p.id === 'youtube')!, tv = PLATFORM_TARGETS.find((p) => p.id === 'tv')!;
    expect(platformVerdict({ integrated: -14.4, truePeak: -2 }, youtube)).toEqual({ level: 'ok', by: -0.4, peak: false });
    expect(platformVerdict({ integrated: -10, truePeak: 0.3 }, youtube)).toEqual({ level: 'loud', by: 4, peak: true });
    expect(platformVerdict({ integrated: -14, truePeak: -1.5 }, tv)).toMatchObject({ level: 'loud', by: 9 });
    expect(platformVerdict({ integrated: -30, truePeak: -10 }, youtube).level).toBe('quiet');
    expect(platformVerdict({ integrated: -Infinity, truePeak: -80 }, youtube).level).toBe('quiet');
  });
});
