// Nested compositions (plan L12.1): an instance's composition made its own, swapped for another (never one holding the
// composition it sits in), and a composition whose duration follows its content.

import { describe, expect, it } from 'vitest';
import { applyOps, validate, type TrammeDoc } from '@tramme/core';
import { editorRegistry } from '../src/vocabulary.ts';
import { timeCurveOps, timeCurveSamples, contentLength, fitContentOps, heldComps, innerToParent, invert, makeUniqueOps, parentTimeOf, swapCompOps, swappableComps, withFitContent } from '../src/nesting.ts';

const doc = (): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'n' }, root: 'main', tokens: {}, assets: {},
  compositions: {
    main: { name: 'Main', width: 100, height: 100, fps: 10, duration: 10, order: ['i1', 'i2'], layers: { i1: { type: 'comp', props: { comp: 'card' } }, i2: { type: 'comp', in: 2, out: 5, props: { comp: 'card' } } } },
    card: { name: 'Card', width: 100, height: 100, fps: 10, duration: 3, order: ['t', 'logo'], layers: { t: { type: 'text', out: 2, props: { text: 'Hi' } }, logo: { type: 'comp', props: { comp: 'badge' } } } },
    badge: { name: 'Badge', width: 100, height: 100, fps: 10, duration: 2, order: [], layers: {} },
    other: { name: 'Other', width: 100, height: 100, fps: 10, duration: 4, order: [], layers: {} },
  },
} as unknown as TrammeDoc);

describe('nested compositions (plan L12.1)', () => {
  it('knows which compositions a composition holds, however deep', () => {
    expect([...heldComps(doc(), 'main')].sort()).toEqual(['badge', 'card']);
    expect(swappableComps(doc(), 'card', 'badge')).toEqual(['other']);
    expect(swappableComps(doc(), 'main', 'card').sort()).toEqual(['badge', 'other']);
  });
  it('makes an instance own its composition', () => {
    const r = makeUniqueOps(doc(), 'main', 'i2', (n) => `${n} (copy)`)!;
    const d = applyOps(doc(), r.ops).doc;
    expect(r.id).toBe('card-copy');
    expect(d.compositions.main.layers.i2.props!.comp).toBe('card-copy');
    expect(d.compositions.main.layers.i1.props!.comp).toBe('card');
    expect(d.compositions['card-copy'].name).toBe('Card (copy)');
    expect(d.compositions['card-copy'].layers).toEqual(d.compositions.card.layers);
    expect(validate(d, editorRegistry())).toEqual([]);
  });
  it('swaps an instance for another composition, never one that holds it', () => {
    const d = applyOps(doc(), swapCompOps(doc(), 'main', 'i1', 'other')).doc;
    expect(d.compositions.main.layers.i1.props!.comp).toBe('other');
    expect(swapCompOps(doc(), 'card', 'logo', 'main')).toEqual([]);
  });
  it('keeps a composition as long as its content when it follows it', () => {
    expect(contentLength(doc().compositions.main)).toBe(5);
    const d0 = applyOps(doc(), [{ op: 'add', path: '/compositions/main/fitContent', value: true }]).doc;
    expect(fitContentOps(d0)).toEqual([{ op: 'replace', path: '/compositions/main/duration', value: 5 }]);
    const ops = withFitContent(d0, [{ op: 'replace', path: '/compositions/main/layers/i2/out', value: 7.5 }]);
    expect(applyOps(d0, ops).doc.compositions.main.duration).toBe(7.5);
    // without the flag, nothing is added
    const plain = [{ op: 'replace', path: '/compositions/main/layers/i2/out', value: 7.5 }] as const;
    expect(withFitContent(doc(), [...plain])).toEqual(plain);
  });
});

describe('opened in place (plan L12.2)', () => {
  it('finds the moment of the holding composition that shows a moment inside', () => {
    // the instance i2 runs from 2 s at speed 2: inside 1.6 s is shown at 2.8 s
    const timing = (t: number) => (t - 2) * 2;
    expect(parentTimeOf(doc(), 'main', 'i2', 1.6, timing)).toBe(2.8);
    expect(parentTimeOf(doc(), 'main', 'i2', 50, timing)).toBeNull();
  });
  it('maps the inner picture into the holding one, and back', () => {
    const n = innerToParent({ a: 0.5, b: 0, c: 0, d: 0.5, e: 300, f: 200 }, 100, 60);
    expect(n).toEqual({ a: 0.5, b: 0, c: 0, d: 0.5, e: 275, f: 185 });
    const back = invert(n)!;
    expect([back.a * 275 + back.c * 185 + back.e, back.b * 275 + back.d * 185 + back.f]).toEqual([0, 0]);
    expect(invert({ a: 0, b: 0, c: 0, d: 0, e: 1, f: 1 })).toBeNull();
  });
});

describe('speed and freeze by a curve (plan L12.3)', () => {
  // i2 runs from 2 s to 5 s, its inner time from 0 at 1 s a second
  const inner = (t: number) => t - 2;
  it('freezes the inner time from the playhead', () => {
    const d = applyOps(doc(), timeCurveOps(doc(), 'main', 'i2', 3, { kind: 'freeze' }, inner)).doc;
    expect(d.compositions.main.layers.i2.props!.remap).toEqual({ $k: [{ t: 2, v: 0, ease: 'linear' }, { t: 3, v: 1, ease: 'linear' }, { t: 5, v: 1, ease: 'linear' }] });
    expect(validate(d, editorRegistry())).toEqual([]);
  });
  it('slows down or speeds up from the playhead, keeping what came before', () => {
    let d = applyOps(doc(), timeCurveOps(doc(), 'main', 'i2', 3, { kind: 'speed', factor: 2 }, inner)).doc;
    expect((d.compositions.main.layers.i2.props!.remap as { $k: { t: number; v: number }[] }).$k.map((k) => [k.t, k.v])).toEqual([[2, 0], [3, 1], [5, 5]]);
    // then frozen from 4 s: the keys before 4 s stay
    const bent = (t: number) => (t <= 3 ? t - 2 : 1 + (t - 3) * 2);
    d = applyOps(d, timeCurveOps(d, 'main', 'i2', 4, { kind: 'freeze' }, bent)).doc;
    expect((d.compositions.main.layers.i2.props!.remap as { $k: { t: number; v: number }[] }).$k.map((k) => [k.t, k.v])).toEqual([[2, 0], [3, 1], [4, 3], [5, 3]]);
    d = applyOps(d, timeCurveOps(d, 'main', 'i2', 4, { kind: 'none' }, bent)).doc;
    expect(d.compositions.main.layers.i2.props!.remap).toBeUndefined();
    expect(timeCurveOps(doc(), 'main', 'i2', 6, { kind: 'freeze' }, inner)).toEqual([]);
  });
  it('samples the inner time along the clip for its preview', () => {
    expect(timeCurveSamples((t) => Math.min(1, t - 2), 2, 5, 3, 3)).toEqual([[0, 0], [1 / 3, 1 / 3], [2 / 3, 1 / 3], [1, 1 / 3]]);
  });
});
