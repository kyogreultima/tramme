// An effect written by hand (plan H15): GLSL that defines `vec4 effect(vec2 uv)`, as the built-in effects do,
// its settings declared in comments (`// @param force 0..1 = 0.5`), up to eight, shown by their names in the
// inspector and read by those names in the code. The code is compiled once per source; a compile error names the
// line of the code as written.

import type { EffectType, PropSchema } from '@tramme/core';

export interface GlslParam { name: string; min?: number; max?: number; value: number }

/** how many settings a code may declare */
export const CODE_PARAMS = 8;

const PARAM = /^[ \t]*\/\/[ \t]*@param[ \t]+([A-Za-z_]\w*)(?:[ \t]+(-?\d*\.?\d+)[ \t]*\.\.[ \t]*(-?\d*\.?\d+))?(?:[ \t]*=[ \t]*(-?\d*\.?\d+))?/gm;
const RESERVED = /^(u[A-Z]|u_|gl_)/;
/** names a setting may not take: GLSL's own words and functions (a setting is a macro, it would replace them) */
const GLSL_WORDS = new Set('abs acos asin atan ceil clamp cos cross degrees distance dot exp exp2 faceforward floor fract inversesqrt length log log2 max min mix mod normalize pow radians reflect refract round sign sin smoothstep sqrt step tan texture textureSize transpose inverse determinant float int bool vec2 vec3 vec4 mat2 mat3 mat4 sampler2D if else for while return break continue discard const in out inout uniform true false void effect'.split(' '));

/** the settings a code declares, in order: `// @param name min..max = value` (the range and the value may be left out), the first eight */
export function glslParams(code: string): GlslParam[] {
  const out: GlslParam[] = [], seen = new Set<string>();
  for (const m of code.matchAll(PARAM)) {
    const [, name, lo, hi, v] = m;
    if (seen.has(name) || RESERVED.test(name) || GLSL_WORDS.has(name)) continue;
    seen.add(name);
    const min = lo === undefined ? undefined : Number(lo), max = hi === undefined ? undefined : Number(hi);
    out.push({ name, ...(min !== undefined ? { min, max } : {}), value: v !== undefined ? Number(v) : min ?? 0 });
    if (out.length === CODE_PARAMS) break;
  }
  return out;
}

/** what a slot holds while no value was given it: the setting then reads the value its declaration gives */
export const UNSET = -1e30;

/** the code as it compiles: each declared setting named for its slot (its declared value while the slot holds none), then the code numbered from its first line */
export function codeSource(code: string): string {
  const num = (v: number) => (Number.isInteger(v) ? `${v}.0` : String(v));
  const defs = glslParams(code).map((p, i) => `#define ${p.name} (u_p${i + 1} < -1e29 ? ${num(p.value)} : u_p${i + 1})`).join('\n');
  return `${defs}\n#line 1\n${code}`;
}

export const DEFAULT_EFFECT_CODE = `// uv: 0..1 over the picture; uImage: the layer (premultiplied); uTime: seconds
// @param amount 0..1 = 1
vec4 effect(vec2 uv) {
  vec4 c = texture(uImage, uv);
  // the colours turned to their opposites, as much as amount says
  return vec4(mix(c.rgb, c.a - c.rgb, amount), c.a);
}`;

const slots: PropSchema = Object.fromEntries(Array.from({ length: CODE_PARAMS }, (_, i) => [`p${i + 1}`, { type: 'number', default: UNSET, step: 0.01, label: `p${i + 1}`, group: 'Settings' }]));

export const codeEffect: EffectType<{ code: string } & Record<string, number>> = {
  type: 'fx.code', title: 'GLSL effect', category: 'Effects', stage: 'layer',
  description: 'an effect of your own, written in GLSL: the code defines vec4 effect(vec2 uv), and declares its settings in comments (// @param force 0..1 = 0.5)',
  props: {
    code: { type: 'text', default: DEFAULT_EFFECT_CODE, label: 'GLSL code', animatable: false, format: 'code' },
    ...slots,
  },
  // the declared settings by their names, ranges and values; the slots no setting takes left out
  schemaOf(p) {
    const params = glslParams(String(p.code ?? ''));
    const out: PropSchema = { code: codeEffect.props.code };
    params.forEach((q, i) => { out[`p${i + 1}`] = { type: 'number', default: q.value, step: q.min !== undefined && q.max !== undefined ? Math.max(0.001, (q.max - q.min) / 100) : 0.01, label: q.name, group: 'Settings', ...(q.min !== undefined ? { min: Math.min(q.min, q.max!), max: Math.max(q.min, q.max!) } : {}) }; });
    return out;
  },
  canvas2d: { reach: () => Infinity },
  gl: { code: (p) => codeSource(String(p.code ?? DEFAULT_EFFECT_CODE)) },
};
