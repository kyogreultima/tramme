// Every simulation keeps nothing from one frame to the next (plan E5, A8 widened): each node that
// simulates, the editor's and the packs', given frozen states (deep), steps without changing them,
// and the same frames give the same state, whatever was stepped before.

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Host, NodeType } from '@tramme/core';
import { builtinRegistry } from '../src/index.ts';

const PLUGINS = path.resolve(import.meta.dirname, '../../../plugins');
const packNodes: [string, NodeType<any>][] = [];
for (const f of fs.readdirSync(PLUGINS).filter((x) => x.endsWith('.js')).sort()) {
  const mod = await import(pathToFileURL(path.join(PLUGINS, f)).href) as { nodes?: NodeType<any>[] };
  for (const n of mod.nodes ?? []) if (n.simulate) packNodes.push([`${n.type} (${f})`, n]);
}
const nodes: [string, NodeType<any>][] = [...builtinRegistry().listNodes().filter((n) => n.simulate).map((n) => [n.type, n] as [string, NodeType<any>]), ...packNodes];

const host = (t: number): Host => ({ layerId: 'l', layerIn: 0, t, frame: Math.round(t * 30), fps: 30, width: 1920, height: 1080, duration: 10, layer: () => ({ props: {}, transform: { anchor: [0, 0], position: [960, 540], scale: [1, 1], rotation: 0, opacity: 1 }, in: 0, out: 10 }), data: () => undefined } as unknown as Host);
const defaults = (n: NodeType<any>) => Object.fromEntries(Object.entries(n.props).map(([k, d]) => [k, structuredClone((d as { default: unknown }).default)]));
/** frozen to the bottom; typed arrays cannot be frozen, so a copy of each is checked after the step instead */
const freeze = (x: unknown): unknown => { if (x && typeof x === 'object' && !ArrayBuffer.isView(x) && !Object.isFrozen(x)) { Object.freeze(x); Object.values(x).forEach(freeze); } return x; };
const typed = (x: unknown, out: unknown[] = []): unknown[] => { if (ArrayBuffer.isView(x)) out.push(x); else if (x && typeof x === 'object') Object.values(x).forEach((v) => typed(v, out)); return out; };
const json = (s: unknown) => JSON.stringify(s, (_k, v) => (ArrayBuffer.isView(v) ? Array.from(v as unknown as ArrayLike<number>) : v));

describe('every simulation', () => {
  it('there are some, the packs\' included', () => {
    expect(nodes.length).toBeGreaterThanOrEqual(4);
    expect(packNodes.length).toBeGreaterThan(0);
  });

  it.each(nodes)('%s never changes the state it is given', (_name, node) => {
    const sim = node.simulate!, p = defaults(node);
    let s = freeze(sim.init(p as never, host(0)));
    for (let f = 1; f <= 12; f++) {
      const arrays = typed(s), before = arrays.map((a) => Array.from(a as ArrayLike<number>));
      const next = sim.step(s, p as never, 1 / 30, host(f / 30));
      arrays.forEach((a, i) => expect(Array.from(a as ArrayLike<number>), `a typed array of the state changed at frame ${f}`).toEqual(before[i]));
      s = freeze(next);
    }
  });

  it.each(nodes)('%s gives the same state for the same frames, whatever ran before', (_name, node) => {
    const sim = node.simulate!, p = defaults(node);
    const run = (frames: number) => { let s = sim.init(p as never, host(0)); for (let f = 1; f <= frames; f++) s = sim.step(s, p as never, 1 / 30, host(f / 30)); return s; };
    const a = json(run(30));
    run(50); // another run in between: nothing shared
    expect(json(run(30))).toBe(a);
    expect(a).not.toMatch(/NaN|null,null/);
  });
});
