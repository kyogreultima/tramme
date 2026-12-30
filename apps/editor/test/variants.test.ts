// Three variants of a layer (plan R6.2): found in a proposal, and one kept in the layer's place, the others left.
import { describe, expect, it } from 'vitest';
import { applyOps, type Layer, type Op, type TrammeDoc } from '@tramme/core';
import { keepVariantOps, variantSets } from '../src/variants.ts';

const doc = {
  schema: 'tramme/1', meta: { title: 'x' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'Main', width: 1280, height: 720, fps: 30, duration: 6, layers: {
    bg: { type: 'shape.rect', props: {} } as Layer, title: { type: 'text', name: 'Titre', props: { text: 'Bonjour', color: '#fff' } } as Layer,
  }, order: ['bg', 'title'] } },
} as unknown as TrammeDoc;
const variant = (n: number, color: string) => [
  { op: 'add', path: `/compositions/main/layers/title~v${n}`, value: { type: 'text', name: `Titre ${n}`, props: { text: 'Bonjour', color } } },
  { op: 'add', path: '/compositions/main/order/-', value: `title~v${n}` },
] as Op[];
const ops: Op[] = [{ op: 'add', path: '/tokens/warm', value: { type: 'color', value: '#e4572e' } }, ...variant(1, '#ff0'), ...variant(2, '@warm'), ...variant(3, '#0ff')];
const after = applyOps(doc, ops).doc;

describe('three variants', () => {
  it('are found in the proposal, in their order', () => {
    expect(variantSets(doc, after, 'main')).toEqual([{ of: 'title', name: 'Titre', variants: ['title~v1', 'title~v2', 'title~v3'] }]);
    expect(variantSets(doc, doc, 'main')).toEqual([]);
  });
  it('one is kept under the layer\'s id and name, with what it needs, the others left', () => {
    const kept = applyOps(doc, keepVariantOps(doc, after, 'main', 'title', 'title~v2', ops)).doc;
    const c = kept.compositions.main;
    expect(c.order).toEqual(['bg', 'title']);
    expect(Object.keys(c.layers).sort()).toEqual(['bg', 'title']);
    expect(c.layers.title).toMatchObject({ name: 'Titre', props: { color: '@warm' } });
    expect(kept.tokens.warm).toBeTruthy();
  });
});
