// The property types a plugin may give its settings: what the engine knows, the two names older
// packs used for them (integer, array) read as such, anything else refused with where it is.
import { describe, expect, it } from 'vitest';
import { PROP_TYPES, Registry } from '../src/index.ts';

const node = (props: Record<string, unknown>) => ({ meta: { name: 'p', api: 1 }, nodes: [{ type: 'p.n', title: 'N', category: 't', props, render: { canvas2d() {} } }] }) as never;

describe('the property types of a plugin', () => {
  it('reads integer as a number of step 1 and array as JSON', () => {
    const r = new Registry().use(node({ count: { type: 'integer', default: 3 }, list: { type: 'array', default: [] } }), 'p.js');
    expect(r.node('p.n').props).toMatchObject({ count: { type: 'number', step: 1 }, list: { type: 'json' } });
  });

  it('refuses a type it does not know, naming the plugin, the node and the setting', () => {
    expect(() => new Registry().use(node({ size: { type: 'length', default: 4 } }), 'p.js')).toThrow('plugin p.js, node p.n: setting size, type "length" unknown');
  });

  it('checks effects and modifiers the same way', () => {
    expect(() => new Registry().use({ effects: [{ type: 'p.fx', title: 'Fx', category: 't', props: { k: { type: 'float', default: 1 } } }] } as never, 'p.js')).toThrow(/effect p\.fx: setting k/);
    expect(() => new Registry().use({ modifiers: [{ type: 'p.m', title: 'M', params: { k: { type: 'float', default: 1 } }, apply: (v: unknown) => v }] } as never, 'p.js')).toThrow(/modifier p\.m: setting k/);
  });

  it('lists every type the engine draws', () => {
    expect([...PROP_TYPES].sort()).toEqual(['assets', 'asset', 'bool', 'color', 'comp', 'ease', 'enum', 'json', 'layer', 'number', 'paint', 'path', 'string', 'text', 'vec2'].sort());
  });
});
