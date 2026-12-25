import { describe, expect, it } from 'vitest';
import { effectModule, fromShadertoy, GLSL_EXAMPLES, glslError, glslTokens, isShadertoy, SHADERTOY_MARK, statedLicence } from '../src/glsl.ts';
import { glslParams } from '@tramme/nodes';
import { Registry } from '@tramme/core';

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

describe('Shadertoy code and an effect as a module (plan H15.3)', () => {
  const toy = `// MIT licence\nvoid mainImage(out vec4 fragColor, in vec2 fragCoord) {\n  vec2 uv = fragCoord / iResolution.xy;\n  fragColor = vec4(uv, 0.5 + 0.5 * sin(iTime), 1.0);\n}`;

  it('knows Shadertoy code and the licence its comments state', () => {
    expect(isShadertoy(toy)).toBe(true);
    expect(isShadertoy('vec4 effect(vec2 uv) { return vec4(1.0); }')).toBe(false);
    expect(statedLicence(toy)).toBe('MIT');
    expect(statedLicence('void mainImage(out vec4 c, in vec2 p) {}')).toBeNull();
  });

  it('turns it into an effect, or a shader layer, with its licence on the first line', () => {
    const fx = fromShadertoy(toy);
    expect(fx.startsWith(`${SHADERTOY_MARK}: its comments state MIT`)).toBe(true);
    expect(fx).toContain('vec4 effect(vec2 uv)'); expect(fx).toContain('#define iResolution vec3(uRes, 1.0)');
    expect(fx).toContain('return vec4(clamp(col.rgb, 0.0, 1.0), 1.0);');
    // one that reads the layer keeps its shape
    expect(fromShadertoy(toy.replace('vec4(uv,', 'texture(iChannel0, uv) + vec4(uv,'))).toContain('float a = texture(uImage, uv).a;');
    const sh = fromShadertoy('void mainImage(out vec4 c, in vec2 p) { c = vec4(1.0); }', 'shader');
    expect(sh).toContain('vec4 shade(vec2 uv)'); expect(sh).toContain('CC BY-NC-SA 3.0');
  });

  it('exports an effect as a plugin module that loads, its declared settings as real ones', async () => {
    const code = '// Warm tint\n// @param amount 0..1 = 0.6\nvec4 effect(vec2 uv) { vec4 c = texture(uImage, uv); return vec4(c.r * (1.0 + amount * 0.2), c.gb, c.a); }';
    const src = effectModule(code, 'Warm tint', glslParams(code));
    const mod = await import(`data:text/javascript,${encodeURIComponent(src)}`);
    expect(mod.meta).toMatchObject({ name: 'warm-tint', api: 1 });
    const reg = new Registry().use(mod, 'mine');
    const fx = reg.effect('warmtint.effect');
    expect(fx.props.amount).toMatchObject({ default: 0.6, min: 0, max: 1, label: 'amount' });
    expect(fx.gl!.code).toContain('#define amount u_amount');
  });
});
