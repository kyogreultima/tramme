// Plan G2.1: the transition packs converted from gl-transitions 3.9.0 (scripts/packs/transitions.ts): each
// transition loads as a valid transition, keeps its author and licence, is named in both languages (the chosen
// ones), the two ends exact; the three left out are not there.

import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isTransitionType, Registry, type EffectType, type PluginModule } from '@tramme/core';

const root = new URL('../../../', import.meta.url);
const load = async (file: string) => await import(new URL(`plugins/${file}`, root).href) as PluginModule & { effects: EffectType[]; messages: { fr: Record<string, string> } };
const words = JSON.parse(readFileSync(new URL('scripts/packs/transitions-words.json', root), 'utf8')) as { families: { names: string[] }[] };

describe('the transition packs', () => {
  it('the chosen ones: 144 by family, each a transition, named in French too', async () => {
    const mod = await load('transitions.js');
    expect(mod.effects).toHaveLength(144);
    expect(mod.effects.map((e) => e.type)).toEqual(words.families.flatMap((f) => f.names.map((n) => `glt.${n}`)));
    const reg = new Registry().use(mod, 'transitions.js');
    for (const e of mod.effects) {
      expect(reg.hasEffect(e.type)).toBe(true);
      expect(isTransitionType(e.type)).toBe(true);
      expect(e.credit?.author, e.type).toBeTruthy();
      expect(['MIT', 'BSD 2 Clause', 'BSD 3 Clause']).toContain(e.credit?.licence);
      expect(mod.messages.fr[e.title], `${e.type} has no French title`).toBeTruthy();
      expect(mod.messages.fr[e.category], e.category).toBeTruthy();
      for (const [k, d] of Object.entries(e.props)) if (d.label) expect(mod.messages.fr[d.label], `${e.type} ${k}`).toBeTruthy();
      // the two ends exact, whatever the transition does between them
      expect(e.gl?.code).toContain('if (progress <= 0.0) return getFromColor(uv);');
      expect(e.gl?.code).toContain('if (progress >= 1.0) return getToColor(uv);');
    }
  });

  it('every other one in two files under a pack\'s limit, the three apart left out', async () => {
    const parts = await Promise.all(['transitions-all-1.js', 'transitions-all-2.js'].map(load));
    const types = parts.flatMap((m) => m.effects.map((e) => e.type));
    expect(types).toHaveLength(354);
    for (const f of ['transitions.js', 'transitions-all-1.js', 'transitions-all-2.js']) expect(statSync(new URL(`plugins/${f}`, root)).size).toBeLessThan(1024 * 1024);
    for (const n of ['DisplacementMap', 'LumaWipe', 'FlashFade']) expect(types).not.toContain(`glt.${n}`);
    const reg = new Registry();
    parts.forEach((m, i) => reg.use(m, `transitions-all-${i + 1}.js`));
    for (const m of parts) for (const e of m.effects) {
      expect(isTransitionType(e.type)).toBe(true);
      expect(e.credit?.licence).toBeTruthy();
      expect(m.messages.fr[e.title], `${e.type} has no French title`).toBeTruthy();
      for (const [k, d] of Object.entries(e.props)) if (d.label) expect(m.messages.fr[d.label], `${e.type} ${k}`).toBeTruthy();
    }
    // the two BSD ones keep their licence
    expect(parts.flatMap((m) => m.effects).concat((await load('transitions.js')).effects).filter((e) => e.credit?.licence.startsWith('BSD'))).toHaveLength(2);
  });
});
