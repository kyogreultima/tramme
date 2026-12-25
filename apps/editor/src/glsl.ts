// GLSL as the code editor shows it (plan H15.2): the code cut into coloured pieces, a compile error read back to the
// line of the code as written, and examples to start from — for an effect written by hand and for a shader layer.

import { m } from './i18n/index.ts';

export type GlslToken = { kind: 'comment' | 'directive' | 'number' | 'keyword' | 'type' | 'builtin' | 'uniform' | 'param' | 'plain'; text: string };

const KEYWORDS = new Set('if else for while do return break continue discard const in out inout uniform precision highp mediump lowp struct true false'.split(' '));
const TYPES = new Set('void bool int uint float vec2 vec3 vec4 ivec2 ivec3 ivec4 bvec2 bvec3 bvec4 mat2 mat3 mat4 sampler2D sampler3D'.split(' '));
const BUILTINS = new Set('abs acos asin atan ceil clamp cos cross degrees distance dot exp exp2 floor fract inversesqrt length log log2 max min mix mod normalize pow radians reflect refract round sign sin smoothstep sqrt step tan texture textureSize transpose inverse determinant dFdx dFdy fwidth'.split(' '));
const TOKEN = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|(^[ \t]*#[^\n]*)|(\b\d*\.?\d+(?:[eE][+-]?\d+)?\b)|([A-Za-z_]\w*)|(\s+|[^\sA-Za-z_\d/#]+|[/#])/gm;

/** the code cut into coloured pieces, joined back they are the code itself */
export function glslTokens(code: string): GlslToken[] {
  const out: GlslToken[] = [];
  for (const mm of code.matchAll(TOKEN)) {
    const [text, comment, directive, num, word] = mm;
    if (comment) {
      // a declared setting stands out in its comment
      const at = comment.search(/@param\b/);
      if (at >= 0) { out.push({ kind: 'comment', text: comment.slice(0, at) }, { kind: 'param', text: comment.slice(at) }); continue; }
      out.push({ kind: 'comment', text });
    } else if (directive) out.push({ kind: 'directive', text });
    else if (num) out.push({ kind: 'number', text });
    else if (word) out.push({ kind: KEYWORDS.has(word) ? 'keyword' : TYPES.has(word) ? 'type' : BUILTINS.has(word) ? 'builtin' : /^(u[A-Z]\w*|u_\w+|uv)$/.test(word) ? 'uniform' : 'plain', text });
    else out.push({ kind: 'plain', text });
  }
  return out;
}

/** the line and the words of a GLSL compile error, as the code was written (null when it names no line) */
export function glslError(message: string | undefined | null): { line: number; message: string } | null {
  const mm = message ? /ERROR:\s*\d+:(\d+):\s*([^\n]*)/.exec(message) : null;
  return mm ? { line: Number(mm[1]), message: mm[2].replace(/^'([^']*)'\s*:\s*/, '$1: ').trim() } : null;
}

/** examples to start from: for an effect (vec4 effect(vec2 uv), reading uImage) and for a shader layer (vec4 shade(vec2 uv)) */
export const GLSL_EXAMPLES: Record<'effect' | 'shader', { title: string; code: string }[]> = {
  effect: [
    { title: m('glsl.exampleDuotone'), code: `// two colours from the picture's brightness
// @param amount 0..1 = 1
vec4 effect(vec2 uv) {
  vec4 c = texture(uImage, uv);
  vec3 rgb = c.a > 0.0 ? c.rgb / c.a : vec3(0.0);
  float y = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 duo = mix(vec3(0.10, 0.05, 0.30), vec3(1.00, 0.75, 0.35), y);
  return vec4(mix(rgb, duo, amount) * c.a, c.a);
}` },
    { title: m('glsl.exampleRipple'), code: `// rings of water spreading from the middle
// @param strength 0..30 = 8
// @param rings 1..40 = 12
// @param speed 0..10 = 2
vec4 effect(vec2 uv) {
  vec2 d = uv - 0.5;
  float r = length(d * vec2(uRes.x / uRes.y, 1.0));
  vec2 push = normalize(d + 1e-6) * sin(r * rings * 6.2832 - uTime * speed) * strength / uRes;
  return texture(uImage, uv + push);
}` },
    { title: m('glsl.examplePixels'), code: `// the picture in square cells
// @param cell 2..80 = 12
vec4 effect(vec2 uv) {
  vec2 px = cell * uScale / uRes;
  return texture(uImage, (floor(uv / px) + 0.5) * px);
}` },
  ],
  shader: [
    { title: m('glsl.exampleWaves'), code: `// soft waves between the two colours
vec4 shade(vec2 uv) {
  float w = sin(uv.x * 6.2832 * uParams.x + uTime * uParams.y);
  float k = smoothstep(0.0, 1.0, uv.y + 0.12 * w);
  return vec4(mix(uColorA.rgb, uColorB.rgb, k), 1.0);
}` },
    { title: m('glsl.exampleRings'), code: `// rings spreading from the middle
vec4 shade(vec2 uv) {
  vec2 d = (uv - 0.5) * vec2(uSize.x / uSize.y, 1.0);
  float k = 0.5 + 0.5 * sin(length(d) * 40.0 * max(uParams.x, 0.1) - uTime * 3.0 * uParams.y);
  return vec4(mix(uColorA.rgb, uColorB.rgb, k), 1.0);
}` },
    { title: m('glsl.exampleGrid'), code: `// a glowing grid that scrolls
vec4 shade(vec2 uv) {
  vec2 g = abs(fract(uv * uSize / 60.0 + vec2(0.0, uTime * 0.2 * uParams.y)) - 0.5);
  float line = 1.0 - smoothstep(0.0, 0.04, min(g.x, g.y));
  return vec4(mix(uColorA.rgb, uColorB.rgb, line), 1.0);
}` },
  ],
};

// ── Shadertoy, and an effect as a module (plan H15.3) ──────────

/** the mark a converted code carries on its first line: the editor keeps its licence note in view while it is there */
export const SHADERTOY_MARK = '// From Shadertoy';

/** code of the Shadertoy kind: it draws with mainImage(out vec4, in vec2) */
export const isShadertoy = (code: string) => /\bvoid\s+mainImage\s*\(\s*out\s+vec4\s+\w+\s*,\s*(in\s+)?vec2\s+\w+\s*\)/.test(code) && !/\bvec4\s+effect\s*\(/.test(code);

/** the licence a code states in its comments, when it states one */
export function statedLicence(code: string): string | null {
  const comments = (code.match(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g) ?? []).join('\n');
  const known: [RegExp, string][] = [[/\bCC0\b|public domain/i, 'CC0'], [/\bMIT\b/, 'MIT'], [/\bApache\b/i, 'Apache'], [/\bBSD\b/, 'BSD'], [/\bCC[ -]BY[ -]NC[ -]SA\b|Creative Commons Attribution-NonCommercial-ShareAlike/i, 'CC BY-NC-SA'], [/\bCC[ -]BY[ -]SA\b/i, 'CC BY-SA'], [/\bCC[ -]BY\b/i, 'CC BY'], [/\bGPL\b/, 'GPL']];
  for (const [re, name] of known) if (re.test(comments)) return name;
  return null;
}

/**
 * A Shadertoy code turned into an effect: its inputs named for the effect's (iTime the layer's clock, iResolution
 * its size, iChannel0 the layer itself, the mouse at rest), and an effect(uv) that calls its mainImage at the
 * pixel. A code that reads iChannel0 keeps the layer's shape; one that does not paints the whole frame.
 */
export function fromShadertoy(code: string, into: 'effect' | 'shader' = 'effect'): string {
  const readsLayer = into === 'effect' && /\biChannel0\b/.test(code);
  const licence = statedLicence(code);
  return `${SHADERTOY_MARK}: ${licence ? `its comments state ${licence}` : 'licensed CC BY-NC-SA 3.0 unless its author says otherwise'}; credit its author
${into === 'effect' ? `#define iTime uTime
#define iResolution vec3(uRes, 1.0)
#define iChannel0 uImage
#define iFrame int(uFrame)` : `#define iTime uTime
#define iResolution vec3(uSize, 1.0)
#define iFrame int(uTime * 30.0)`}
#define iTimeDelta (1.0 / 30.0)
#define iMouse vec4(0.0)
${code.trim()}
${into === 'effect' ? `vec4 effect(vec2 uv) {
  vec4 col = vec4(0.0);
  mainImage(col, uv * uRes);
  ${readsLayer ? 'float a = texture(uImage, uv).a;\n  return vec4(clamp(col.rgb, 0.0, 1.0) * a, a);' : 'return vec4(clamp(col.rgb, 0.0, 1.0), 1.0);'}
}` : `vec4 shade(vec2 uv) {
  vec4 col = vec4(0.0);
  // the layer's uv runs down, Shadertoy's pixels up
  mainImage(col, vec2(uv.x, 1.0 - uv.y) * uSize);
  return vec4(clamp(col.rgb, 0.0, 1.0), 1.0);
}`}`;
}

/** a name fit for a module and its effect type: lower case, letters, digits and dashes */
const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 40) || 'my-effect';

/** an effect written by hand as a plugin module of its own: its declared settings as real settings, by their names */
export function effectModule(code: string, title: string, params: { name: string; min?: number; max?: number; value: number }[]): string {
  const name = slug(title), lit = (v: unknown) => JSON.stringify(v);
  const props = params.map((p) => `    ${p.name}: { type: 'number', default: ${p.value}, step: 0.01, label: ${lit(p.name)}${p.min !== undefined ? `, min: ${Math.min(p.min, p.max!)}, max: ${Math.max(p.min, p.max!)}` : ''} },`).join('\n');
  const defs = params.map((p) => `#define ${p.name} u_${p.name}`).join('\n');
  const source = `${defs}${defs ? '\n' : ''}${code}`;
  return `// ${title}: an effect written in Tramme's GLSL editor, as a plugin module.
// Add it to a project from the Code section: its effect is then in the menu.

export const meta = { id: ${lit(`mine/${name}`)}, name: ${lit(name)}, version: '1.0.0', description: ${lit(`${title}: an effect written by hand`)}, api: 1 };

export const effects = [{
  type: ${lit(`${name.replace(/-/g, '')}.effect`)}, title: ${lit(title)}, category: 'Effects', stage: 'layer',
  description: ${lit(`${title}: an effect written by hand`)},
  props: {
${props}
  },
  gl: { code: ${lit(source)} },
}];
`;
}
