// Plan G2.2: the transition packs are read when first asked for, not with every project; the assistant hears
// of them in one line; their authors and licences enter the credits of a film that uses one.

import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { applyOps, type ToolContext, type TrammeDoc } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { newProject } from '@tramme/project';
import { assistantPackLines, reachedPacks, setPackLoader, TRANSITION_PACKS, wantedPacks, wantPacks, type PackEntry } from '../src/packs.ts';
import { SOUND_TOOLS } from '../src/sound.ts';
import { transitionPlan } from '../src/transitions.ts';

const root = new URL('../../../', import.meta.url);
const index: PackEntry[] = JSON.parse(readFileSync(new URL('plugins/index.json', root), 'utf8'));
const doc = (): TrammeDoc => newProject({ name: 'Lazy', width: 640, height: 360, fps: 25, duration: 6 }).doc;

describe('the transition packs, read when first asked for', () => {
  it('are left out of a project until asked for, or until the project holds a copy', async () => {
    expect(TRANSITION_PACKS.all.every((f) => index.find((p) => p.file === f)?.lazy)).toBe(true);
    const files = () => reachedPacks(index, doc()).map((p) => p.file);
    expect(files()).toContain('icons.js');
    expect(files().some((f) => f.startsWith('transitions'))).toBe(false);
    const held = doc();
    held.assets['transitions'] = { type: 'module', src: 'plugins/transitions.js' } as never;
    expect(reachedPacks(index, held).map((p) => p.file)).toContain('transitions.js');
    const load = vi.fn(async () => {});
    setPackLoader(load);
    await wantPacks(TRANSITION_PACKS.chosen);
    await wantPacks(TRANSITION_PACKS.chosen);
    expect(load).toHaveBeenCalledTimes(1);
    expect(files()).toEqual(expect.arrayContaining(['transitions.js']));
    expect(files()).not.toContain('transitions-all-1.js');
    await wantPacks(TRANSITION_PACKS.all);
    expect(load).toHaveBeenCalledTimes(2);
    expect(files()).toEqual(expect.arrayContaining(TRANSITION_PACKS.all));
    wantedPacks.value = new Set();
  });

  it('come to the assistant as one line each, not their hundreds of entries', () => {
    const lines = assistantPackLines(index);
    expect(lines.filter((l) => l.startsWith('glt.'))).toEqual([]);
    expect(lines.filter((l) => /^transitions(-all-\d)? \(/.test(l))).toHaveLength(3);
  });

  it('name their author and licence in the credits of a film that uses one', async () => {
    const mod = await import(new URL('plugins/transitions.js', root).href);
    const reg = builtinRegistry().use(mod, 'transitions.js');
    let d = doc();
    const c = d.compositions[d.root];
    c.layers = { a: { type: 'shape.rect', in: 0, out: 3, props: { size: [640, 360], fill: '#2EC4B6' } }, b: { type: 'shape.rect', in: 3, out: 6, props: { size: [640, 360], fill: '#FF4F79' } } } as never;
    c.order = ['a', 'b'];
    const plan = transitionPlan(d, d.root, 'b', { effect: 'glt.Cube' }, 1, undefined, reg);
    if ('error' in plan) throw new Error(plan.error);
    d = applyOps(d, plan.ops).doc;
    vi.stubGlobal('location', { href: 'http://x/' });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).endsWith('catalog.json') ? Response.json({ sounds: [] }) : Response.json([]))));
    const written = new Map<string, string>();
    const ctx = { doc: d, compId: d.root, registry: reg, readText: async () => null, writeFile: async (p: string, x: string) => { written.set(p, x); return p; } } as unknown as ToolContext;
    await SOUND_TOOLS.find((x) => x.name === 'credits')!.run({} as never, ctx);
    expect(written.get('assets/CREDITS.md')).toContain('- Cube: gl-transitions 3.9.0, gre, MIT');
    vi.unstubAllGlobals();
  });
});
