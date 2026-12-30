// The help on hover (plan S9.3): every property of every kind of layer and effect, and of the transform, has a sentence
// (its own description, one kept by its name, one of its colour family, or one made of its label), and every effect has
// one; most of them have a small animated example, a valid film of two seconds.

import { describe, expect, it } from 'vitest';
import { TRANSFORM_SCHEMA, type PropDef } from '@tramme/core';
import { tr } from '../src/i18n/index.ts';
import { effectExample, propExample } from '../src/prop-example.ts';
import { effectHelpText, propHelpText } from '../src/prop-help.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();
const rows = () => [
  ...Object.entries(TRANSFORM_SCHEMA).map(([name, def]) => ({ owner: { kind: 'transform' as const, type: 'transform' }, name, def })),
  ...reg.listNodes().flatMap((n) => Object.entries(n.props).map(([name, def]) => ({ owner: { kind: 'node' as const, type: n.type }, name, def }))),
  ...reg.listEffects().flatMap((e) => Object.entries(e.props).map(([name, def]) => ({ owner: { kind: 'effect' as const, type: e.type }, name, def }))),
].filter((r) => !(r.def as PropDef).hidden);

describe('the help on hover', () => {
  it('has a sentence for every property and every effect', () => {
    const all = rows();
    expect(all.length).toBeGreaterThan(1000);
    for (const r of all) {
      const text = propHelpText(r.owner, r.name, r.def as PropDef, tr((r.def as PropDef).label) || r.name);
      expect(text.length, `${r.owner.type}.${r.name}`).toBeGreaterThan(8);
      expect(text, `${r.owner.type}.${r.name}`).not.toMatch(/\{\w+\}|propHelp\./);
    }
    for (const e of reg.listEffects()) expect(effectHelpText(e.type, e), e.type).not.toMatch(/propHelp\.|^\s*$/);
  });

  it('says what a colour control does by its family', () => {
    const def: PropDef = { type: 'number', default: 0 };
    expect(propHelpText({ kind: 'effect', type: 'fx.selectiveColor' }, 'redsCyan', def, 'x')).toBe('How much cyan is added to, or taken from, the reds.');
    expect(propHelpText({ kind: 'effect', type: 'fx.channelMixer' }, 'redFromBlue', def, 'x')).toBe('How much of the blue channel goes into the red channel.');
    expect(propHelpText({ kind: 'effect', type: 'fx.colorBalance' }, 'shadowsBlue', def, 'x')).toBe('Shifts the shadows towards blue.');
    // a name whose meaning differs for an owner: the label speaks
    expect(propHelpText({ kind: 'node', type: 'text.counter' }, 'lineHeight', { type: 'number', default: 1, min: 0.5, max: 3, unit: 'em', label: 'Window height' }, 'Window height')).toBe('Window height: a number, from 0.5 to 3 em.');
  });

  it('shows most of them in a small animated film, each a valid document', () => {
    const all = rows().filter((r) => ['number', 'vec2', 'color', 'paint', 'bool', 'enum'].includes((r.def as PropDef).type) && (r.def as PropDef).animatable !== false);
    const made = all.filter((r) => propExample(reg, r.owner, r.name, r.def as PropDef));
    // every transform property has one
    expect(made.filter((r) => r.owner.kind === 'transform').length).toBe(Object.keys(TRANSFORM_SCHEMA).filter((k) => !(TRANSFORM_SCHEMA[k] as PropDef).hidden && ['number', 'vec2'].includes(TRANSFORM_SCHEMA[k].type)).length);
    expect(made.length / all.length).toBeGreaterThan(0.85);
    const effects = reg.listEffects().filter((e) => effectExample(reg, e.type));
    expect(effects.length / reg.listEffects().length).toBeGreaterThan(0.9);
  }, 120_000);
});
