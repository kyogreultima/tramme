import { describe, expect, it } from 'vitest';
import { GLSL_EXAMPLES, glslError, glslTokens } from '../src/glsl.ts';
import { glslParams } from '@tramme/nodes';

describe('GLSL in the code editor (plan H15.2)', () => {
  it('cuts the code into coloured pieces that join back into it', () => {
    const code = '// @param force 0..1 = 0.5\n#include <blur>\nvec4 effect(vec2 uv) {\n  return texture(uImage, uv) * 2.0 * force; /* done */\n}';
    const toks = glslTokens(code);
    expect(toks.map((x) => x.text).join('')).toBe(code);
    const kind = (text: string) => toks.find((x) => x.text === text)?.kind;
    expect(kind('vec4')).toBe('type'); expect(kind('return')).toBe('keyword'); expect(kind('texture')).toBe('builtin');
    expect(kind('uImage')).toBe('uniform'); expect(kind('2.0')).toBe('number'); expect(kind('#include <blur>')).toBe('directive');
    expect(toks.find((x) => x.kind === 'param')?.text).toBe('@param force 0..1 = 0.5');
  });

  it('reads the line and the words of a compile error', () => {
    expect(glslError("effect fx.code: GLSL: ERROR: 0:3: 'nothing' : undeclared identifier")).toEqual({ line: 3, message: 'nothing: undeclared identifier' });
    expect(glslError('shader : ERROR: 0:12: syntax error')).toEqual({ line: 12, message: 'syntax error' });
    expect(glslError('a picture that failed to load')).toBeNull();
  });

  it('has examples for an effect and for a shader layer, each with what it needs', () => {
    for (const x of GLSL_EXAMPLES.effect) expect(x.code).toContain('vec4 effect(vec2 uv)');
    for (const x of GLSL_EXAMPLES.shader) expect(x.code).toContain('vec4 shade(vec2 uv)');
    expect(GLSL_EXAMPLES.effect.some((x) => glslParams(x.code).length >= 2)).toBe(true);
  });
});
