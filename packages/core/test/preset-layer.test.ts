// A relative preset fits any composition (plan C19): its position in shares of the width and height,
// its lengths in shares of the shorter side, turned into pixels for the composition it is added to.
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { builtinRegistry } from '@tramme/nodes';
import { presetLayerOf, type PresetType } from '../src/index.ts';

const reg = builtinRegistry();
const leak: PresetType = {
  name: 'leak', relative: true,
  layer: {
    type: 'shape.ellipse', blend: 'add',
    transform: { opacity: 0.5, position: { $v: [0.5, 0.25], $mod: [{ type: 'wiggle', freq: 0.25, amp: 0.1, seed: 7 }] } },
    props: { size: [1.2, 0.8], fill: { type: 'radial', center: [0, 0], radius: 0.6, stops: [[0, '#fff'], [1, 'rgba(255,255,255,0)']] } },
    effects: [{ id: 'glow', type: 'fx.glow', props: { color: '#fff', radius: 0.02, strength: 1 } }],
  },
};

describe('a relative preset', () => {
  it('sits at the same place of a portrait, a landscape and a small composition', () => {
    for (const [w, h] of [[1080, 1920], [1920, 1080], [640, 360]]) {
      const l = presetLayerOf(leak, { width: w, height: h }, reg), u = Math.min(w, h);
      const pos = l.transform!.position as unknown as { $v: number[]; $mod: { amp: number }[] };
      expect(pos.$v).toEqual([w * 0.5, h * 0.25]);
      expect(pos.$mod[0].amp).toBeCloseTo(u * 0.1);
      expect(l.props!.size).toEqual([u * 1.2, u * 0.8]);
      expect((l.props!.fill as { radius: number }).radius).toBeCloseTo(u * 0.6);
      expect(l.effects![0].props!.radius).toBeCloseTo(u * 0.02);
      expect(l.effects![0].props!.strength).toBe(1);
      expect(l.transform!.opacity).toBe(0.5);
    }
  });

  it('scales keyed positions and leaves a fixed preset as it is, centred when it has no position', () => {
    const keyed: PresetType = { name: 'k', relative: true, layer: { type: 'shape.rect', transform: { position: { $k: [{ t: 0, v: [0, 0.5] }, { t: 1, v: [1, 0.5] }] } }, props: { size: [0.1, 0.1] } } };
    expect((presetLayerOf(keyed, { width: 1000, height: 500 }, reg).transform!.position as unknown as { $k: { v: number[] }[] }).$k.map((k) => k.v)).toEqual([[0, 250], [1000, 250]]);
    const fixed: PresetType = { name: 'f', layer: { type: 'shape.rect', props: { size: [200, 100] } } };
    const l = presetLayerOf(fixed, { width: 1000, height: 500 }, reg);
    expect([l.transform!.position, l.props!.size]).toEqual([[500, 250], [200, 100]]);
  });

  it('is what every layer preset of the editor and the packs is', async () => {
    const { EDITOR_PRESETS } = await import('../../../apps/editor/src/presets.ts');
    const fromPacks = readdirSync(resolve(import.meta.dirname, '../../../plugins')).filter((f) => f.endsWith('.js'))
      .flatMap((f) => [...readFileSync(resolve(import.meta.dirname, '../../../plugins', f), 'utf8').matchAll(/\{ name: '([^']+)'[^\n]*?layer: \{/g)].map((m) => [f, m[1], m[0].includes('relative: true')] as const));
    expect(EDITOR_PRESETS.filter((p) => p.layer && !p.relative).map((p) => p.name)).toEqual([]);
    expect(fromPacks.length).toBeGreaterThan(10);
    expect(fromPacks.filter(([, , rel]) => !rel)).toEqual([]);
  });
});
