import { describe, expect, it } from 'vitest';
import { createDynamics, defaultDynamics, dynamicsActive, dynamicsOf, staticCurveDb, type Dynamics } from '../src/index.ts';

const RATE = 48000;
const sine = (f: number, dB: number, seconds = 1) => Float32Array.from({ length: Math.round(RATE * seconds) }, (_, i) => Math.pow(10, dB / 20) * Math.sin((2 * Math.PI * f * i) / RATE));
/** the peak (dB) of the last quarter of a sound once processed in blocks of 128 */
function run(d: Dynamics, ...channels: Float32Array[]): { peakDb: number; most: number; out: Float32Array[] } {
  const p = createDynamics(RATE, d), out = channels.map((c) => c.slice());
  let most = 0;
  for (let i = 0; i < out[0].length; i += 128) most = Math.min(most, p.process(out.map((c) => c.subarray(i, i + 128))));
  const tail = out[0].subarray(Math.round(out[0].length * 0.75));
  let pk = 0;
  for (const x of tail) pk = Math.max(pk, Math.abs(x));
  return { peakDb: 20 * Math.log10(pk), most, out };
}
const withStage = <K extends keyof Dynamics>(k: K, v: Partial<Dynamics[K]>): Dynamics => { const d = defaultDynamics(); d[k] = { ...d[k], ...v, on: true }; return d; };

describe('the dynamics of a sound (plan M4)', () => {
  it('changes nothing with every stage off', () => {
    const d = defaultDynamics();
    expect(dynamicsActive(d)).toBe(false);
    const x = sine(440, -6, 0.1), { out } = run(d, x);
    expect(out[0]).toEqual(x);
  });

  it('compresses a steady sound to its static curve, the reduction reported', () => {
    const d = withStage('compressor', { threshold: -20, ratio: 4, knee: 0, attack: 5, release: 50 });
    const r = run(d, sine(1000, -6));
    expect(staticCurveDb(d, -6)).toBeCloseTo(-16.5, 6);
    expect(r.peakDb).toBeCloseTo(-16.5, 0);
    expect(r.most).toBeLessThan(-9);
    // makeup lifts it back, and a sound under the threshold passes as it is
    expect(run(withStage('compressor', { threshold: -20, ratio: 4, knee: 0, makeup: 6 }), sine(1000, -6)).peakDb).toBeCloseTo(-10.5, 0);
    expect(run(d, sine(1000, -30)).peakDb).toBeCloseTo(-30, 1);
  });

  it('mixes the compressed sound with the dry one (parallel compression)', () => {
    const d = withStage('compressor', { threshold: -20, ratio: 20, knee: 0, mix: 0.5 });
    const expected = staticCurveDb(d, -6);
    expect(expected).toBeGreaterThan(-12);
    expect(run(d, sine(1000, -6)).peakDb).toBeCloseTo(expected, 0);
  });

  it('closes a gate under its threshold and lowers an expanded quiet sound', () => {
    expect(run(withStage('gate', { threshold: -40, range: 30 }), sine(300, -55)).peakDb).toBeCloseTo(-85, 0);
    expect(run(withStage('gate', { threshold: -40, range: 30 }), sine(300, -20)).peakDb).toBeCloseTo(-20, 1);
    expect(run(withStage('expander', { threshold: -40, ratio: 2 }), sine(300, -50)).peakDb).toBeCloseTo(-60, 0);
  });

  it('takes the sibilance down without touching the voice under it', () => {
    const d = withStage('deesser', { frequency: 5000, threshold: -30, amount: 10 });
    expect(run(d, sine(8000, -10)).peakDb).toBeLessThan(-17);
    expect(run(d, sine(400, -10)).peakDb).toBeCloseTo(-10, 0);
  });

  it('never lets a sample past the limiter\'s ceiling', () => {
    const d = withStage('limiter', { ceiling: -3 });
    const loud = Float32Array.from(sine(200, 0), (x, i) => x * (i % 9000 < 300 ? 1.8 : 0.9));
    const { out, most } = run(d, loud, loud.map((x) => -x));
    const top = Math.pow(10, -3 / 20);
    for (const ch of out) for (const x of ch) expect(Math.abs(x)).toBeLessThanOrEqual(top + 1e-6);
    expect(most).toBeLessThan(-3);
  });

  it('reads a layer\'s settings in range, the older Compress amount as the compressor', () => {
    const d = dynamicsOf({ compressor: { ratio: 99, threshold: 'x' }, limiter: { on: true, ceiling: 3 } });
    expect(d.compressor).toMatchObject({ ratio: 20, threshold: -18, on: false });
    expect(d.limiter).toMatchObject({ on: true, ceiling: 0 });
    const old = dynamicsOf(undefined, 0.5);
    expect(old.compressor).toMatchObject({ on: true, threshold: -21, ratio: 7 });
    expect(dynamicsOf({ compressor: { on: false } }, 0.5).compressor.on).toBe(false);
  });

  it('runs from its own source, as the worklet runs it', () => {
    const made = new Function(`return ${createDynamics.toString()}`)() as typeof createDynamics;
    const d = withStage('compressor', { threshold: -20, ratio: 4, knee: 0 });
    const a = sine(1000, -6, 0.2), b = a.slice();
    createDynamics(RATE, d).process([a]);
    made(RATE, d).process([b]);
    expect(b).toEqual(a);
  });
});
