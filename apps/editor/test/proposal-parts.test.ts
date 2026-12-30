// A proposal seen part by part (plan R3): each layer it adds, changes or removes, and the rest of the project;
// a part taken on its own, the parts left still a proposal.
import { describe, expect, it } from 'vitest';
import { applyOps, type Layer, type Op, type TrammeDoc } from '@tramme/core';
import { partOps, proposalParts, remainingOps } from '../src/proposal-parts.ts';

const doc = (): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'P' }, tokens: { accent: { type: 'color', value: '#ff0000' } }, assets: {}, root: 'main',
  compositions: { main: { name: 'Main', width: 1280, height: 720, fps: 30, duration: 6, layers: {
    a: { type: 'text', name: 'Titre', props: { text: 'Bonjour', size: 60 } } as Layer,
    b: { type: 'rect', name: 'Fond', props: { size: [100, 100], fill: '#000' } } as Layer,
    g: { type: 'group', name: 'Groupe', children: ['c'] } as Layer,
    c: { type: 'text', name: 'Dans le groupe', props: { text: 'x', size: 20 } } as Layer,
  }, order: ['a', 'b', 'g'] } },
} as unknown as TrammeDoc);

const ops: Op[] = [
  { op: 'replace', path: '/compositions/main/layers/a/props/text', value: 'Salut' },
  { op: 'remove', path: '/compositions/main/order/1' },
  { op: 'remove', path: '/compositions/main/layers/b' },
  { op: 'add', path: '/compositions/main/layers/n', value: { type: 'text', name: 'Nouveau', props: { text: 'Neuf', size: 40 } } },
  { op: 'add', path: '/compositions/main/order/-', value: 'n' },
  { op: 'replace', path: '/compositions/main/layers/c/props/text', value: 'y' },
  { op: 'replace', path: '/tokens/accent/value', value: '#00ff00' },
];

describe('a proposal part by part', () => {
  const before = doc(), after = applyOps(before, ops).doc, parts = proposalParts(before, after, 'main', ops);
  it('names what it does to each layer, then the rest of the project', () => {
    expect(parts.map((p) => `${p.id ?? 'rest'}:${p.state}`)).toEqual(['a:changed', 'c:changed', 'n:added', 'b:removed', 'rest:changed']);
    expect(parts.find((p) => p.id === 'n')!.name).toBe('Nouveau');
  });

  it('takes one part alone: the layer added, where it stands, nothing else', () => {
    const d = applyOps(before, partOps(before, after, 'main', parts.find((p) => p.id === 'n')!, ops)).doc;
    expect(d.compositions.main.order).toEqual(['a', 'b', 'g', 'n']);
    expect(d.compositions.main.layers.a).toEqual(before.compositions.main.layers.a);
    expect(d.tokens.accent.value).toBe('#ff0000');
    // a layer removed, alone
    const r = applyOps(before, partOps(before, after, 'main', parts.find((p) => p.id === 'b')!, ops)).doc;
    expect(r.compositions.main.layers.b).toBeUndefined();
    expect(r.compositions.main.order).toEqual(['a', 'g']);
    // the rest of the project alone
    expect(applyOps(before, partOps(before, after, 'main', parts.at(-1)!, ops)).doc.tokens.accent.value).toBe('#00ff00');
  });

  it('leaves the other parts as a proposal that still applies', () => {
    const taken = applyOps(before, partOps(before, after, 'main', parts[0], ops)).doc;
    const open = parts.slice(1).filter((p) => p.id !== 'b');
    const left = remainingOps(taken, after, 'main', open, ops);
    const end = applyOps(taken, left).doc;
    expect(end.compositions.main.layers.a.props!.text).toBe('Salut');
    expect(end.compositions.main.layers.n).toBeTruthy();
    expect(end.compositions.main.layers.c.props!.text).toBe('y');
    // the part left out stays as it was
    expect(end.compositions.main.layers.b).toEqual(before.compositions.main.layers.b);
    expect(end.tokens.accent.value).toBe('#00ff00');
  });
});
