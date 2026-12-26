// Nested compositions (plan L12.1): an instance's composition made its own, swapped for another (never one holding the
// composition it sits in), and a composition whose duration follows its content.

import { describe, expect, it } from 'vitest';
import { applyOps, validate, type TrammeDoc } from '@tramme/core';
import { editorRegistry } from '../src/vocabulary.ts';
import { contentLength, fitContentOps, heldComps, makeUniqueOps, swapCompOps, swappableComps, withFitContent } from '../src/nesting.ts';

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
