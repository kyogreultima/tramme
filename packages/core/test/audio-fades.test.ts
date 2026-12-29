import { describe, expect, it } from 'vitest';
import { audioClips, FADE_CURVES, fadeShape, gainAt, type TrammeDoc } from '../src/index.ts';

const doc = (layers: Record<string, unknown>, sequence = false): TrammeDoc => ({
  version: 1, meta: { title: 't' }, root: 'main',
  assets: { s: { type: 'audio', src: 's.wav' }, m: { type: 'audio', src: 'm.wav' } },
  compositions: { main: { name: 'main', width: 100, height: 100, fps: 30, duration: 20, ...(sequence ? { kind: 'sequence', tracks: [{ id: 'A1', kind: 'audio' }] } : {}), order: Object.keys(layers), layers } },
} as unknown as TrammeDoc);

describe('the shapes of a fade (plan M2)', () => {
  it('runs from silence to full in each shape, and climbs all the way', () => {
    for (const c of FADE_CURVES) {
      expect(fadeShape(0, c)).toBeCloseTo(0, 6);
      expect(fadeShape(1, c)).toBeCloseTo(1, 6);
      for (let u = 0.05; u < 1; u += 0.05) expect(fadeShape(u, c)).toBeGreaterThanOrEqual(fadeShape(u - 0.05, c) - 1e-9);
    }
  });

  it('gives each shape its own middle', () => {
    expect(fadeShape(0.5, 'linear')).toBeCloseTo(0.5, 6);
    expect(fadeShape(0.5, 'equalPower')).toBeCloseTo(Math.SQRT1_2, 6);
    expect(fadeShape(0.5, 'sCurve')).toBeCloseTo(0.5, 6);
    expect(fadeShape(0.25, 'sCurve')).toBeLessThan(0.25);
    // logarithmic: even in decibels, 30 dB down halfway through 60
    expect(20 * Math.log10(fadeShape(0.5, 'log'))).toBeCloseTo(-30, 1);
  });

  it('shapes a clip\'s fades as its prop says, straight without it', () => {
    const straight = audioClips(doc({ a: { type: 'audio', in: 0, out: 4, props: { audio: 's', fadeIn: 1, fadeOut: 1 } } }), 'main')[0];
    expect(straight.fadeCurve).toBeUndefined();
    expect(gainAt(straight, 0.5)).toBeCloseTo(0.5, 4);
    const power = audioClips(doc({ a: { type: 'audio', in: 0, out: 4, props: { audio: 's', fadeIn: 1, fadeOut: 1, fadeCurve: 'equalPower' } } }), 'main')[0];
    expect(power.fadeCurve).toBe('equalPower');
    expect(gainAt(power, 0.5)).toBeCloseTo(Math.SQRT1_2, 4);
    expect(gainAt(power, 3.5)).toBeCloseTo(Math.SQRT1_2, 4);
    const odd = audioClips(doc({ a: { type: 'audio', in: 0, out: 4, props: { audio: 's', fadeIn: 1, fadeCurve: 'nonsense' } } }), 'main')[0];
    expect(odd.fadeCurve).toBeUndefined();
  });
});

describe('two sounds that overlap on a track (plan M2)', () => {
  const layers = {
    a: { type: 'audio', track: 'A1', in: 0, out: 6, props: { audio: 's' } },
    b: { type: 'audio', track: 'A1', in: 5, out: 10, props: { audio: 'm' } },
  };

  it('cross at equal power over their overlap, keeping the level', () => {
    const clips = audioClips(doc(layers, true), 'main');
    const a = clips.find((c) => c.layerId === 'a')!, b = clips.find((c) => c.layerId === 'b')!;
    expect(a.cross?.out).toEqual([5, 6]);
    expect(b.cross?.in).toEqual([5, 6]);
    for (const t of [5.1, 5.5, 5.9]) expect(gainAt(a, t) ** 2 + gainAt(b, t) ** 2).toBeCloseTo(1, 3);
    expect(gainAt(a, 4.9)).toBeCloseTo(1, 4);
    expect(gainAt(b, 6.1)).toBeCloseTo(1, 4);
  });

  it('leaves alone sounds on two tracks, or in a plain composition', () => {
    const apart = audioClips(doc({ ...layers, b: { ...layers.b, track: 'A2' } }, true), 'main');
    expect(apart.every((c) => !c.cross)).toBe(true);
    expect(audioClips(doc(layers, false), 'main').every((c) => !c.cross)).toBe(true);
  });

  it('leaves clips that only touch as they are', () => {
    const touch = audioClips(doc({ ...layers, b: { ...layers.b, in: 6 } }, true), 'main');
    expect(touch.every((c) => !c.cross)).toBe(true);
  });
});
