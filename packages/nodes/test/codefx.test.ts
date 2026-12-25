import { describe, expect, it } from 'vitest';
import { codeSource, glslParams } from '../src/codefx.ts';
import { builtinRegistry } from '../src/index.ts';

describe('an effect written by hand (plan H15)', () => {
  it('reads the settings its comments declare, in order, the first eight', () => {
    const code = `// @param force 0..2 = 0.5\n//@param tint = 3\n// @param edge -1..1\n// @param force 9\n// @param uTime 1\n// @param mix 0..1\nvec4 effect(vec2 uv) { return texture(uImage, uv); }`;
    expect(glslParams(code)).toEqual([{ name: 'force', min: 0, max: 2, value: 0.5 }, { name: 'tint', value: 3 }, { name: 'edge', min: -1, max: 1, value: -1 }]);
    expect(glslParams(Array.from({ length: 10 }, (_, i) => `// @param p${i} = ${i}`).join('\n'))).toHaveLength(8);
  });

  it('compiles each setting to its slot, its declared value while the slot holds none, and numbers the code from its first line', () => {
    const src = codeSource('// @param force 0..2 = 0.5\nvec4 effect(vec2 uv) { return vec4(force); }');
    expect(src).toContain('#define force (u_p1 < -1e29 ? 0.5 : u_p1)');
    expect(src.split('\n').indexOf('#line 1')).toBe(1);
  });

  it('shows the declared settings by their names in the inspector, and leaves the other slots out', () => {
    const fx = builtinRegistry().effect('fx.code');
    const s = fx.schemaOf!({ code: '// @param force 0..2 = 0.5\n// @param glow = 1' } as never);
    expect(Object.keys(s)).toEqual(['code', 'p1', 'p2']);
    expect(s.p1).toMatchObject({ label: 'force', min: 0, max: 2, default: 0.5 });
    expect(s.p2).toMatchObject({ label: 'glow', default: 1 });
  });
});
