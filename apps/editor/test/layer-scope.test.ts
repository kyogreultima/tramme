// A message about one layer alone (plan R6.1): its proposals change that layer (and what it holds), or add new
// layers, compositions, media and colours; another layer, the composition's settings, an existing medium are refused.
import { describe, expect, it } from 'vitest';
import type { Layer, Op, TrammeDoc } from '@tramme/core';
import { outOfLayers } from '../src/ai/layer-scope.ts';

const doc = {
  schema: 'tramme/1', meta: { title: 'x' }, tokens: { accent: { type: 'color', value: '#f00' } }, assets: { photo: { type: 'image', src: 'a.jpg' } }, root: 'main',
  compositions: { main: { name: 'Main', width: 1280, height: 720, fps: 30, duration: 6, layers: {
    title: { type: 'text', props: { text: 'Bonjour' } } as Layer, other: { type: 'text', props: { text: 'Autre' } } as Layer,
    g: { type: 'group', children: ['inner'] } as Layer, inner: { type: 'shape.rect', props: {} } as Layer,
  }, order: ['title', 'other', 'g'] } },
} as unknown as TrammeDoc;
const scope = { comp: 'main', layers: ['title'], names: ['Titre'] };
const why = (op: Op, s = scope) => outOfLayers(op, s, doc);

describe('a message about one layer', () => {
  it('lets it change that layer and add new ones', () => {
    expect(why({ op: 'replace', path: '/compositions/main/layers/title/props/text', value: 'Salut' })).toBeNull();
    expect(why({ op: 'add', path: '/compositions/main/layers/title~1v1', value: {} } as Op)).toBeNull();
    expect(why({ op: 'add', path: '/compositions/main/layers/title~v2', value: {} })).toBeNull();
    expect(why({ op: 'add', path: '/compositions/main/order/-', value: 'title~v2' })).toBeNull();
    expect(why({ op: 'add', path: '/tokens/soft', value: { type: 'color', value: '#eee' } })).toBeNull();
    expect(why({ op: 'add', path: '/compositions/card', value: {} })).toBeNull();
  });
  it('refuses another layer, the order of the others, the composition and what existed', () => {
    expect(why({ op: 'replace', path: '/compositions/main/layers/other/props/text', value: 'x' })).toMatch(/about "Titre" only/);
    expect(why({ op: 'remove', path: '/compositions/main/order/1' })).toMatch(/only/);
    expect(why({ op: 'replace', path: '/compositions/main/duration', value: 9 })).toMatch(/only/);
    expect(why({ op: 'replace', path: '/tokens/accent/value', value: '#0f0' })).toMatch(/only/);
    expect(why({ op: 'replace', path: '/assets/photo/src', value: 'b.jpg' })).toMatch(/only/);
  });
  it('counts a group\'s layers as its own', () => {
    expect(why({ op: 'replace', path: '/compositions/main/layers/inner/props/fill', value: '#000' }, { comp: 'main', layers: ['g'], names: ['Groupe'] })).toBeNull();
    expect(why({ op: 'replace', path: '/compositions/main/layers/inner/props/fill', value: '#000' })).toMatch(/only/);
  });
});
