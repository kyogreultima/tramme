// Keeping a project tidy (plan L9.1): colour labels, notes and discreet layers in the format, set on several layers at
// once, and the discreet layers (with what they hold) left out of the lists while hidden.

import { describe, expect, it } from 'vitest';
import { applyOps, validate, type TrammeDoc } from '@tramme/core';
import { editorRegistry } from '../src/vocabulary.ts';
import { flatTree } from '../src/model.ts';
import { hasShy, layersFieldOps, withoutShy } from '../src/tidy.ts';
import { trackChangeOps } from '../src/ui/timeline/tracks.ts';

const doc = (): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 't' }, root: 'm', tokens: {}, assets: {},
  compositions: { m: { name: 'M', width: 100, height: 100, fps: 10, duration: 10, order: ['g', 'a', 'b'], tracks: [{ id: 'v1', kind: 'video' }], layers: {
    g: { type: 'group', children: ['inner'] }, inner: { type: 'shape.rect', props: {} }, a: { type: 'shape.rect', props: {} }, b: { type: 'text', props: { text: 'Hi' } },
  } } },
} as unknown as TrammeDoc);
const C = (d: TrammeDoc) => d.compositions.m;

describe('tidy (plan L9.1)', () => {
  it('labels, notes and marks layers discreet, in the format', () => {
    let d = applyOps(doc(), [...layersFieldOps(C(doc()), 'm', ['a', 'b'], 'color', '#22C55E'), ...layersFieldOps(C(doc()), 'm', ['a'], 'note', ' check the timing '), ...layersFieldOps(C(doc()), 'm', ['g'], 'shy', true)]).doc;
    d = applyOps(d, trackChangeOps(C(d), 'm', 'v1', { color: '#3B82F6' })).doc;
    expect([C(d).layers.a.color, C(d).layers.b.color, C(d).layers.a.note, C(d).layers.g.shy, C(d).tracks![0].color]).toEqual(['#22C55E', '#22C55E', 'check the timing', true, '#3B82F6']);
    expect(validate(d, editorRegistry())).toEqual([]);
    expect(layersFieldOps(C(d), 'm', ['a'], 'color', '#22C55E')).toEqual([]);
    d = applyOps(d, [...layersFieldOps(C(d), 'm', ['a', 'b'], 'color', undefined), ...layersFieldOps(C(d), 'm', ['a'], 'note', ''), ...layersFieldOps(C(d), 'm', ['g'], 'shy', false)]).doc;
    expect([C(d).layers.a.color, C(d).layers.a.note, C(d).layers.g.shy]).toEqual([undefined, undefined, undefined]);
    expect(hasShy(C(d))).toBe(false);
  });
  it('leaves the discreet layers and what they hold out of the lists while hidden', () => {
    const d = applyOps(doc(), layersFieldOps(C(doc()), 'm', ['g'], 'shy', true)).doc;
    expect(withoutShy(flatTree(C(d)), true).map((i) => i.id)).toEqual(['b', 'a']);
    expect(withoutShy(flatTree(C(d)), false).map((i) => i.id)).toEqual(['b', 'a', 'g', 'inner']);
  });
});
