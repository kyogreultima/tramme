// GLSL passes for effects, on one shared WebGL2 canvas. An effect writes
//   vec4 effect(vec2 uv)
// reading uImage (the picture it applies to: a layer drawn alone, or the
// whole frame), uRes (its size in pixels), uScale (pixels per composition
// pixel: sizes in props are composition pixels), uTime, uLayerTime (the time
// since the in point of the layer it applies to), and one uniform per
// property of its schema, declared here from the schema: u_<name> as float
// (number, bool, enum: the rank of the option), vec2, vec4 (colour, 0..1
// straight) or sampler2D (a layer, drawn alone at the same instant); a LUT
// asset (assetType 'lut') as sampler3D u_<name> with u_<name>_size,
// u_<name>_min and u_<name>_max (its table's size and domain); a tone curve
// (a path prop of format 'curve' or 'hue-curve') as sampler2D u_<name>, 256
// values in red. Programs are compiled once per source.
// The effects of one layer run as a chain (glChain): the layer is uploaded
// once, each pass writes to a half-float target the next one reads, and only
// the last writes 8 bits again (dithered when an effect asks): a grade, then
// curves, then a LUT lose nothing between them.

import { applyHomography, curveTable, noteGpuLoss, homography, invertHomography, parseColor, type Lut3D, type PathValue, type PropSchema, type Quad } from '@tramme/core';

const VERT = `#version 300 es
out vec2 vUv;
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

/** a curve read as a 1D table: a tone curve, or a curve over the hues */
const isCurve = (format: string | undefined) => format === 'curve' || format === 'hue-curve';

/** the declarations a schema gives a fragment */
export function uniformsOf(schema: PropSchema): string {
  return Object.entries(schema).map(([k, d]) => {
    const n = `u_${k.replace(/\W/g, '_')}`;
    if (d.type === 'number' || d.type === 'bool' || d.type === 'enum') return `uniform float ${n};`;
    if (d.type === 'vec2') return `uniform vec2 ${n};`;
    if (d.type === 'color') return `uniform vec4 ${n};`;
    // a layer, and whether one is named (a mask left out acts as all white, by the effect's choice)
    if (d.type === 'layer') return `uniform sampler2D ${n}; uniform float ${n}_set;${d.reads === 'frames' ? ` uniform vec3 ${n}_grid;` : ''}`;
    if (d.type === 'asset' && d.assetType === 'lut') return `uniform highp sampler3D ${n}; uniform float ${n}_size; uniform vec3 ${n}_min; uniform vec3 ${n}_max;`;
    if (d.type === 'path' && isCurve(d.format)) return `uniform sampler2D ${n};`;
    if (d.type === 'json' && d.glPoints) return `uniform vec2 ${n}[${d.glPoints}]; uniform float ${n}_count;`;
    return '';
  }).filter(Boolean).join('\n');
}

/**
 * The GLSL the effects share, included by name (`#include <blur>`): written
 * once, so a blur, a noise or a colour space is the same in every effect.
 */
export const GLSL_LIBRARY: Record<string, string> = {
  // one of the frames of a layer prop that reads 'frames' (plan H11): number i (0 the first the effect asked for), at uv,
  // kept inside its cell (half a texel in, so a neighbour never bleeds); transparent past the last
  frames: `
vec4 frameOf(sampler2D s, vec3 grid, float i, vec2 uv) {
  i = floor(i + 0.5);
  if (i < 0.0 || i >= grid.z) return vec4(0.0);
  vec2 h = 0.5 * grid.xy / vec2(textureSize(s, 0));
  vec2 cell = vec2(mod(i, grid.x), grid.y - 1.0 - floor(i / grid.x));
  return texture(s, (cell + clamp(uv, h, 1.0 - h)) / grid.xy);
}`,
  // a gaussian along one direction, `sigma` in pixels of `res` (the texture read; transparent past its edges): up to 64 taps a
  // side, one a pixel for a deviation up to 21 px, spread wider (each read bilinear) beyond
  blur: `
bool insideUv(vec2 p) { return all(greaterThanEqual(p, vec2(0.0))) && all(lessThanEqual(p, vec2(1.0))); }
vec4 blur1d(sampler2D img, vec2 uv, vec2 dir, float sigma, vec2 res) {
  if (sigma < 0.3) return texture(img, uv);
  float n = min(64.0, ceil(3.0 * sigma)), stepPx = 3.0 * sigma / n;
  vec4 sum = texture(img, uv); float total = 1.0;
  for (int i = 1; i <= 64; ++i) {
    if (float(i) > n) break;
    float x = float(i) * stepPx, w = exp(-0.5 * x * x / (sigma * sigma));
    vec2 o = dir * x / res;
    if (insideUv(uv + o)) sum += texture(img, uv + o) * w;
    if (insideUv(uv - o)) sum += texture(img, uv - o) * w;
    total += 2.0 * w;
  }
  return sum / total;
}`,
  noise: `
float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float valueNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}`,
  color: `
vec3 srgbToLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 linearToSrgb(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 linearToOklab(vec3 c) {
  vec3 l = vec3(0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b, 0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b, 0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b);
  l = pow(max(l, 0.0), vec3(1.0 / 3.0));
  return vec3(0.2104542553 * l.x + 0.7936177850 * l.y - 0.0040720468 * l.z, 1.9779984951 * l.x - 2.4285922050 * l.y + 0.4505937099 * l.z, 0.0259040371 * l.x + 0.7827717662 * l.y - 0.8086757660 * l.z);
}
vec3 oklabToLinear(vec3 c) {
  vec3 l = vec3(c.x + 0.3963377774 * c.y + 0.2158037573 * c.z, c.x - 0.1055613458 * c.y - 0.0638541728 * c.z, c.x - 0.0894841775 * c.y - 1.2914855480 * c.z);
  l = l * l * l;
  return vec3(4.0767416621 * l.x - 3.3077115913 * l.y + 0.2309699292 * l.z, -1.2684380046 * l.x + 2.6097574011 * l.y - 0.3413193965 * l.z, -0.0041960863 * l.x - 0.7034186147 * l.y + 1.7076147010 * l.z);
}`,
  // the layer's distance field by jump flooding (plan H3): each pixel keeps the offset (its pixels, exact in half
  // floats) to the nearest pixel inside the layer (xy) and to the nearest outside it (zw)
  jfa: `
const float JFA_NONE = 30000.0;
// read exactly at a pixel: no filtering may mix an offset with its neighbour's
ivec2 jfaPixel(vec2 uv, vec2 res) { return ivec2(clamp(floor(uv * res), vec2(0.0), res - 1.0)); }
vec4 jfaSeed(sampler2D img, vec2 uv) { return texture(img, uv).a >= 0.5 ? vec4(0.0, 0.0, JFA_NONE, JFA_NONE) : vec4(JFA_NONE, JFA_NONE, 0.0, 0.0); }
vec4 jfaStep(sampler2D img, vec2 uv, vec2 res, float s) {
  ivec2 p = jfaPixel(uv, res), size = ivec2(res);
  vec4 best = texelFetch(img, p, 0);
  float di = dot(best.xy, best.xy), dout = dot(best.zw, best.zw);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    if (x == 0 && y == 0) continue;
    ivec2 o = ivec2(x, y) * int(s), q = p + o;
    if (q.x < 0 || q.y < 0 || q.x >= size.x || q.y >= size.y) continue;
    vec4 c = texelFetch(img, q, 0);
    if (c.x < JFA_NONE * 0.5) { vec2 v = c.xy + vec2(o); float d = dot(v, v); if (d < di) { di = d; best.xy = v; } }
    if (c.z < JFA_NONE * 0.5) { vec2 v = c.zw + vec2(o); float d = dot(v, v); if (d < dout) { dout = d; best.zw = v; } }
  }
  return best;
}
// the signed distance to the layer's edge in pixels of the picture: negative inside; across the edge, its coverage
float jfaDistance(sampler2D field, sampler2D layer, vec2 uv) {
  vec2 res = vec2(textureSize(field, 0));
  vec4 f = texelFetch(field, jfaPixel(uv, res), 0); float a = texture(layer, uv).a;
  float dIn = f.x < JFA_NONE * 0.5 ? length(f.xy) : JFA_NONE, dOut = f.z < JFA_NONE * 0.5 ? length(f.zw) : JFA_NONE;
  float d = a >= 0.5 ? 0.5 - dOut : dIn - 0.5;
  return abs(d) < 1.0 ? 0.5 - a : d;
}
float jfaBand(float d, float lo, float hi) { return clamp(d - lo + 0.5, 0.0, 1.0) * clamp(hi - d + 0.5, 0.0, 1.0); }`,
  sdf: `
float sdCircle(vec2 p, float r) { return length(p) - r; }
float sdBox(vec2 p, vec2 half) { vec2 d = abs(p) - half; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float sdRoundBox(vec2 p, vec2 half, float r) { return sdBox(p, half - r) - r; }`,
};

/** the code with each `#include <name>` replaced by that part of the library, once; an unknown name fails to compile, said by name */
/** the line a character of the code is on, as a `#line` directive above it numbers it (1 the first after it) */
function lineOf(code: string, at: number): number {
  const before = code.slice(0, at), mark = before.lastIndexOf('\n#line ');
  const from = mark >= 0 ? mark + 1 : 0, first = mark >= 0 ? Number(/^#line (\d+)/.exec(before.slice(from))?.[1] ?? 1) : 1;
  return first + (before.slice(from).split('\n').length - (mark >= 0 ? 2 : 1));
}

export function withIncludes(code: string): string {
  const seen = new Set<string>();
  // code that numbers its own lines (a code effect: plan H15) keeps its numbers after what an include brings
  const numbered = /^#line /m.test(code);
  return code.replace(/^[ \t]*#include\s*<([\w-]+)>[ \t]*$/gm, (_, name: string, at: number) => {
    if (!Object.hasOwn(GLSL_LIBRARY, name)) throw new Error(`unknown GLSL include <${name}> (${Object.keys(GLSL_LIBRARY).join(', ')})`);
    const next = numbered ? `\n#line ${lineOf(code, at) + 1}` : '';
    if (seen.has(name)) return next.slice(1);
    seen.add(name);
    return GLSL_LIBRARY[name] + next;
  });
}

/**
 * What an effect reads of where it runs (plan B27): the composition's aspect (width over height),
 * the frame's index, the layer's duration (the composition's for a finishing effect), a seed stable
 * for the layer (from its id), and the layer's box in this picture (x0, y0, x1, y1 in its pixels, y
 * down): uBox has it in uv (x0, y0, x1, y1, y up as uv runs), so a sweep or a gleam keys to the layer,
 * not the whole picture.
 */
export interface LayerInfo { in?: number; aspect?: number; frame?: number; duration?: number; seed?: number; box?: [number, number, number, number] }

/** a seed in [0, 1) from a layer's id: the same layer, the same seed, frame after frame */
export function seedOf(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

/**
 * The whole fragment program of an effect. uDither (set on the last pass of a
 * chain written to 8 bits) adds less than one step of noise, so a smooth
 * gradient pushed by a grade does not band. uSource is the effect's input,
 * for the later passes of an effect in several.
 */
export const fragmentOf = (code: string, schema: PropSchema) => `#version 300 es
precision highp float;
in vec2 vUv; out vec4 fragColor;
uniform sampler2D uImage; uniform sampler2D uSource; uniform vec2 uRes; uniform float uScale; uniform float uTime; uniform float uLayerTime; uniform float uDither;
uniform float uAspect; uniform float uFrame; uniform float uDuration; uniform float uSeed; uniform vec4 uBox;
${uniformsOf(schema)}
${withIncludes(code)}
void main() {
  vec4 c = effect(vUv);
  if (uDither > 0.5 && c.a > 0.0) c.rgb = clamp(c.rgb + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0, 0.0, c.a);
  fragColor = c;
}`;

interface GL { canvas: OffscreenCanvas | HTMLCanvasElement; gl: WebGL2RenderingContext; programs: Map<string, WebGLProgram | Error>; vao: WebGLVertexArrayObject; textures: WebGLTexture[]; float?: boolean; targets?: { fb: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number }[] }
let shared: GL | null = null;

/** a canvas for WebGL2, where the platform makes one (null in a bare runtime) */
function glCanvas(): OffscreenCanvas | HTMLCanvasElement | null {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(4, 4);
  if (typeof document !== 'undefined') return document.createElement('canvas');
  return null;
}

/** a context given back after a loss holds none of its programs and textures: it is forgotten, the next use makes another */
export function forgetWhenLost(canvas: OffscreenCanvas | HTMLCanvasElement, forget: () => void) {
  (canvas as Partial<EventTarget>).addEventListener?.('webglcontextlost', () => { noteGpuLoss(); forget(); });
}

function context(): GL {
  if (shared && !shared.gl.isContextLost()) return shared;
  const canvas = glCanvas();
  const gl = canvas?.getContext('webgl2', { premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }) as WebGL2RenderingContext | null;
  if (!canvas || !gl) throw new Error('WebGL2 unavailable for GPU effects');
  const made: GL = shared = { canvas, gl, programs: new Map(), vao: gl.createVertexArray()!, textures: [] };
  forgetWhenLost(canvas, () => { if (shared === made) shared = null; });
  return made;
}

/** a compiled program, or the compile error (kept, so a broken effect is not compiled each frame) */
export function program(g: { gl: WebGL2RenderingContext; programs: Map<string, WebGLProgram | Error> }, frag: string, vert = VERT): WebGLProgram {
  const hit = g.programs.get(frag);
  if (hit instanceof Error) throw hit;
  if (hit) return hit;
  const { gl } = g;
  const mk = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`GLSL: ${gl.getShaderInfoLog(s)?.trim()}`);
    return s;
  };
  try {
    const p = gl.createProgram()!;
    gl.attachShader(p, mk(gl.VERTEX_SHADER, vert));
    gl.attachShader(p, mk(gl.FRAGMENT_SHADER, frag));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`GLSL: ${gl.getProgramInfoLog(p)}`);
    g.programs.set(frag, p);
    return p;
  } catch (e) {
    g.programs.set(frag, e as Error);
    throw e;
  }
}

/** sets the uniforms of a schema's values; layer props are bound by the caller as textures (returned by name) */
export function setUniforms(gl: WebGL2RenderingContext, p: WebGLProgram, schema: PropSchema, props: Record<string, unknown>, firstUnit: number, textureOf: (name: string, value: unknown) => WebGLTexture | null, lutOf: (name: string, value: unknown) => Lut3D | null = () => null) {
  let unit = firstUnit;
  for (const [k, d] of Object.entries(schema)) {
    // a points list: as many as it holds (at most glPoints), and how many
    if (d.type === 'json' && d.glPoints) {
      const n = `u_${k.replace(/\W/g, '_')}`, pts = (Array.isArray(props[k]) ? props[k] as unknown[] : []).filter((q): q is number[] => Array.isArray(q) && q.length >= 2).slice(0, d.glPoints);
      const loc = gl.getUniformLocation(p, `${n}[0]`) ?? gl.getUniformLocation(p, n);
      if (loc && pts.length) gl.uniform2fv(loc, pts.flatMap((q) => [Number(q[0]) || 0, Number(q[1]) || 0]));
      gl.uniform1f(gl.getUniformLocation(p, `${n}_count`), pts.length);
      continue;
    }
    const loc = gl.getUniformLocation(p, `u_${k.replace(/\W/g, '_')}`);
    if (!loc) continue;
    const v = props[k];
    if (d.type === 'number') gl.uniform1f(loc, Number(v) || 0);
    else if (d.type === 'bool') gl.uniform1f(loc, v ? 1 : 0);
    else if (d.type === 'enum') gl.uniform1f(loc, Math.max(0, d.options?.indexOf(String(v)) ?? 0));
    else if (d.type === 'vec2') { const a = (v as number[]) ?? [0, 0]; gl.uniform2f(loc, a[0], a[1]); }
    else if (d.type === 'color') { let c = [0, 0, 0, 0]; try { const [r, g, b, a] = parseColor(String(v)); c = [r / 255, g / 255, b / 255, a]; } catch { /* left transparent */ } gl.uniform4fv(loc, c); }
    else if (d.type === 'layer') {
      // the unit first: making the texture binds it to the active unit
      gl.activeTexture(gl.TEXTURE0 + unit);
      const tex = textureOf(k, v);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(loc, unit++);
      // set when a picture came: a layer named, or one the renderer fills itself (PropDef.reads)
      gl.uniform1f(gl.getUniformLocation(p, `u_${k.replace(/\W/g, '_')}_set`), tex ? 1 : 0);
      // the frames side by side: their columns, rows and count (plan H11)
      if (d.reads === 'frames') gl.uniform3fv(gl.getUniformLocation(p, `u_${k.replace(/\W/g, '_')}_grid`), (props[`${k}:grid`] as number[] | undefined) ?? [1, 1, 0]);
    } else if (d.type === 'path' && isCurve(d.format)) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, curveTexture(gl, ((v as PathValue | undefined)?.v ?? []) as number[][]));
      gl.uniform1i(loc, unit++);
    } else if (d.type === 'asset' && d.assetType === 'lut') {
      const n = `u_${k.replace(/\W/g, '_')}`, lut = lutOf(k, v);
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_3D, lut ? lutTexture(gl, lut) : null);
      gl.uniform1i(loc, unit++);
      gl.uniform1f(gl.getUniformLocation(p, `${n}_size`), lut?.size ?? 0);
      gl.uniform3fv(gl.getUniformLocation(p, `${n}_min`), lut?.domainMin ?? [0, 0, 0]);
      gl.uniform3fv(gl.getUniformLocation(p, `${n}_max`), lut?.domainMax ?? [1, 1, 1]);
    }
  }
}

/** a tone curve as a 256 × 1 texture of half floats (red), the last ones kept by their points */
const CURVES = new WeakMap<WebGL2RenderingContext, Map<string, WebGLTexture>>();
function curveTexture(gl: WebGL2RenderingContext, points: number[][]): WebGLTexture {
  let made = CURVES.get(gl);
  if (!made) CURVES.set(gl, (made = new Map()));
  const key = JSON.stringify(points);
  let t = made.get(key);
  if (t) { made.delete(key); made.set(key, t); return t; }
  t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, 256, 1, 0, gl.RED, gl.FLOAT, curveTable(points, 256));
  for (const [k, val] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, val);
  made.set(key, t);
  // an animated curve makes a new one each frame: the oldest go
  for (const [old, tex] of made) { if (made.size <= 64) break; gl.deleteTexture(tex); made.delete(old); }
  return t;
}

/** a LUT's table as a 3D texture (half floats, which WebGL2 always filters), made once per context */
const LUTS = new WeakMap<WebGL2RenderingContext, WeakMap<Lut3D, WebGLTexture>>();
function lutTexture(gl: WebGL2RenderingContext, lut: Lut3D): WebGLTexture {
  let made = LUTS.get(gl);
  if (!made) LUTS.set(gl, (made = new WeakMap()));
  let t = made.get(lut);
  if (t) return t;
  t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_3D, t);
  // an array upload refuses the flips and premultiplication the pictures' uploads leave set
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB16F, lut.size, lut.size, lut.size, 0, gl.RGB, gl.FLOAT, lut.data);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_3D, k, v);
  made.set(lut, t);
  return t;
}

function texture(gl: WebGL2RenderingContext, src: TexImageSource): WebGLTexture {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

// ── a picture warped onto a quad ─────────────────────────────

/** the largest texture side the graphics card takes (a layer drawn flat at its own size stays under it) */
export function maxTextureSize(): number {
  const { gl } = context();
  return gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
}

/** the pixels a quad covers, whole ones (`scale`: canvas pixels per unit of the quad) */
export function warpBox(to: Quad, scale: number): { x: number; y: number; w: number; h: number } {
  const xs = to.map((p) => p[0] * scale), ys = to.map((p) => p[1] * scale);
  const x = Math.floor(Math.min(...xs)), y = Math.floor(Math.min(...ys));
  return { x, y, w: Math.ceil(Math.max(...xs)) - x, h: Math.ceil(Math.max(...ys)) - y };
}

const WARP = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 fragColor;
uniform sampler2D uImage; uniform vec2 uRes; uniform vec2 uSrc; uniform mat3 uInv; uniform float uSide;
void main() {
  vec3 s = uInv * vec3(gl_FragCoord.x, uRes.y - gl_FragCoord.y, 1.0);
  // behind the horizon: the inverse's own sign says which side is in front (its scale may flip it)
  if (s.z * uSide <= 0.0) { fragColor = vec4(0.0); return; }
  vec2 uv = vec2(s.x / s.z / uSrc.x, 1.0 - s.y / s.z / uSrc.y);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { fragColor = vec4(0.0); return; }
  fragColor = texture(uImage, uv);
}`;

/**
 * A picture drawn through the projective map of `from` (in the picture's
 * pixels) onto `to` (in `ctx`'s), both times `scale`: one pass on the shared
 * WebGL2 canvas, premultiplied, read through mipmaps and anisotropic
 * filtering where the card has it, so a floor seen at a grazing angle stays
 * clean. The picture may be any size (a layer drawn flat at its own size).
 * It is drawn into `ctx` with the alpha, the blend and the filter `ctx` holds.
 */
export function warpQuad(ctx: CanvasRenderingContext2D, source: CanvasImageSource, from: Quad, to: Quad, scale = 1): void {
  const g = context(), { gl } = g, { width: w, height: h } = ctx.canvas;
  const sc = (q: Quad) => q.map((p) => [p[0] * scale, p[1] * scale]) as Quad;
  // three corners on a line (a pin animated through a flat state): seen edge-on, nothing to draw
  let hom: number[];
  try { hom = homography(sc(from), sc(to)); } catch { return; }
  const sw = (source as { width?: number }).width || w, sh = (source as { height?: number }).height || h;
  // where the whole picture lands: only that box is drawn
  const src = [[0, 0], [sw, 0], [sw, sh], [0, sh]] as [number, number][];
  const lands = src.map((p) => applyHomography(hom, p)) as Quad;
  // a corner of the picture past the horizon (the margin around a floor seen at a grazing angle) lands nowhere: the whole frame may show it
  const w0 = (p: number[]) => hom[6] * p[0] + hom[7] * p[1] + hom[8], side = Math.sign(w0(sc(from)[0]));
  const finite = src.every((p) => Math.sign(w0(p)) === side) && lands.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  const box = finite ? warpBox(lands, 1) : { x: 0, y: 0, w, h };
  const x0 = Math.max(0, box.x), y0 = Math.max(0, box.y), x1 = Math.min(w, box.x + box.w), y1 = Math.min(h, box.y + box.h);
  if (x1 <= x0 || y1 <= y0) return;
  if (g.canvas.width !== w || g.canvas.height !== h) { g.canvas.width = w; g.canvas.height = h; }
  const p = program(g, WARP);
  const image = texture(gl, source as TexImageSource);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  try {
    const inv = invertHomography(hom);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, image);
    gl.uniform1i(gl.getUniformLocation(p, 'uImage'), 0);
    gl.uniform2f(gl.getUniformLocation(p, 'uRes'), w, h);
    gl.uniform2f(gl.getUniformLocation(p, 'uSrc'), sw, sh);
    const t0 = sc(to)[0];
    gl.uniform1f(gl.getUniformLocation(p, 'uSide'), Math.sign(inv[6] * t0[0] + inv[7] * t0[1] + inv[8]) || 1);
    // column-major
    gl.uniformMatrix3fv(gl.getUniformLocation(p, 'uInv'), false, [inv[0], inv[3], inv[6], inv[1], inv[4], inv[7], inv[2], inv[5], inv[8]]);
    gl.bindVertexArray(g.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(g.canvas as CanvasImageSource, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
    ctx.restore();
  } finally {
    gl.deleteTexture(image);
  }
}

// ── the nodes' WebGL2 service ────────────────────────────────

interface GLState { canvas: OffscreenCanvas | HTMLCanvasElement; gl: WebGL2RenderingContext; width: number; height: number; programs: Map<string, WebGLProgram | Error>; program(frag: string, vert?: string): WebGLProgram; texture(src: TexImageSource): WebGLTexture }
/** one node type's context, kept from frame to frame (its uploaded meshes, its programs) */
const nodes = new Map<string, GLState>();

/**
 * The WebGL2 service of one node type: its own canvas and context (a lost
 * context is made again, and the node's `load` may run again), the programs
 * cached per source. Sized by the caller to the area to fill.
 */
export function nodeContext(key: string): import('@tramme/core').NodeGL {
  const has = nodes.get(key);
  if (has && !has.gl.isContextLost()) return has;
  const canvas = glCanvas();
  const gl = canvas?.getContext('webgl2', { premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' }) as WebGL2RenderingContext | null;
  if (!canvas || !gl) throw new Error('WebGL2 unavailable for this node');
  const state: GLState = { canvas, gl, width: 1, height: 1, programs: new Map(), program: (frag, vert) => program(state, frag, vert), texture: (src) => texture(gl, src) };
  nodes.set(key, state);
  forgetWhenLost(canvas, () => { if (nodes.get(key) === state) nodes.delete(key); });
  return state;
}

/**
 * Sets the picture a node draws next, in canvas pixels. The canvas only
 * grows: the layers of one type at different sizes share it without
 * reallocating its buffers every frame (each draws its corner, from the
 * bottom left).
 */
export function resizeNode(g: import('@tramme/core').NodeGL, w: number, h: number) {
  g.width = Math.max(1, w); g.height = Math.max(1, h);
  if (g.canvas.width < g.width || g.canvas.height < g.height) {
    g.canvas.width = Math.max(g.canvas.width, g.width);
    g.canvas.height = Math.max(g.canvas.height, g.height);
  }
}

/** one effect of a chain: its fragment, its values, the pictures of its layer props (canvases of the frame's size) */
export interface GlStep {
  code: string;
  schema: PropSchema;
  props: Record<string, unknown>;
  layers?: Record<string, CanvasImageSource | null>;
  /** the effect smooths its 8-bit result with a step of noise (grades) */
  dither?: boolean;
  /** this pass runs at this fraction of the size (an effect's pass at half or a quarter) */
  scale?: number;
  /** the first pass of an effect: its input is uSource for it and the passes after it, until the next effect's first */
  starts?: boolean;
}

/** an effect's GLSL as steps of a chain: its passes, or its one code */
export function effectSteps(gl: { code?: string | ((props: never) => string); passes?: { code: string; scale?: number | ((props: never) => number) }[]; dither?: boolean }, schema: PropSchema, props: Record<string, unknown>, layers?: Record<string, CanvasImageSource | null>): GlStep[] {
  const code = typeof gl.code === 'function' ? gl.code(props as never) : gl.code;
  const passes = gl.passes?.length ? gl.passes : code ? [{ code }] : [];
  // a pass's size may depend on the settings (a large blur at half size: plan H2)
  return passes.map((p, i) => ({ code: p.code, schema, props, layers, dither: gl.dither && i === passes.length - 1, scale: typeof p.scale === 'function' ? (p.scale as (x: unknown) => number)(props) : p.scale, starts: i === 0 }));
}

interface PassTarget { fb: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number }

/** a target of this size the chain may write, none of `busy` (what it still reads): half floats where the GPU renders to them, kept from frame to frame */
function targetOf(g: GL, w: number, h: number, busy: WebGLTexture[]): PassTarget {
  const { gl } = g;
  g.targets ??= [];
  const free = g.targets.find((t) => t.w === w && t.h === h && !busy.includes(t.tex));
  if (free) return free;
  // the ones of other sizes are let go first, so a chain at a new size does not pile them up
  if (g.targets.length >= 6) { const old = g.targets.findIndex((t) => (t.w !== w || t.h !== h) && !busy.includes(t.tex)); if (old >= 0) { const [t] = g.targets.splice(old, 1); gl.deleteFramebuffer(t.fb); gl.deleteTexture(t.tex); } }
  g.float ??= !!gl.getExtension('EXT_color_buffer_float');
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, g.float ? gl.RGBA16F : gl.RGBA8, w, h);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const fb = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const t = { fb, tex, w, h };
  g.targets.push(t);
  return t;
}

/** the last pass of a chain run smaller is carried back to the frame's size by this one */
const PASS_THROUGH = 'vec4 effect(vec2 uv) { return texture(uImage, uv); }';

/**
 * Runs effects' fragments over the pixels of a 2D canvas, in place, one after
 * the other: the canvas is read once as premultiplied sRGB, the passes hand
 * their result to each other in half floats, and the canvas gets the last
 * one's. A pass may run smaller (GlStep.scale); each effect's passes read its
 * input as uSource. A step whose program does not compile is left out and
 * reported to `onError` (by its index); the others still run.
 */
export function glChain(ctx: CanvasRenderingContext2D, steps: GlStep[], t: number, scale: number, layer: number | LayerInfo = 0, lutOf: (name: string, value: unknown) => Lut3D | null = () => null, onError?: (index: number, err: Error) => void) {
  const g = context(), { gl } = g, { width: w, height: h } = ctx.canvas;
  if (g.canvas.width !== w || g.canvas.height !== h) { g.canvas.width = w; g.canvas.height = h; }
  const info: LayerInfo = typeof layer === 'number' ? { in: layer } : layer, layerIn = info.in ?? 0;
  // the layer's box in uv as the passes sample it: x across, y up (its bottom edge first)
  const [bx0, by0, bx1, by1] = info.box ?? [0, 0, w, h];
  const runs: { step: GlStep; p: WebGLProgram }[] = [];
  steps.forEach((step, i) => {
    try { runs.push({ step, p: program(g, fragmentOf(step.code, step.schema)) }); } catch (e) { if (!onError) throw e; onError(i, e as Error); }
  });
  if (!runs.length) return;
  // a chain that ends on a smaller pass is carried back to full size
  if ((runs[runs.length - 1].step.scale ?? 1) !== 1) runs.push({ step: { code: PASS_THROUGH, schema: {}, props: {} }, p: program(g, fragmentOf(PASS_THROUGH, {})) });
  const made: WebGLTexture[] = [];
  const dither = runs.some((r) => r.step.dither);
  try {
    const image = texture(gl, ctx.canvas as TexImageSource);
    made.push(image);
    let src = image, source = image;
    runs.forEach(({ step, p }, i) => {
      if (step.starts) source = src;
      const last = i === runs.length - 1, k = step.scale ?? 1;
      const pw = last ? w : Math.max(1, Math.round(w * k)), ph = last ? h : Math.max(1, Math.round(h * k));
      const target = last ? null : targetOf(g, pw, ph, [src, source]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target?.fb ?? null);
      gl.viewport(0, 0, pw, ph);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src);
      gl.uniform1i(gl.getUniformLocation(p, 'uImage'), 0);
      gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, source);
      gl.uniform1i(gl.getUniformLocation(p, 'uSource'), 15);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform2f(gl.getUniformLocation(p, 'uRes'), pw, ph);
      gl.uniform1f(gl.getUniformLocation(p, 'uTime'), t);
      gl.uniform1f(gl.getUniformLocation(p, 'uLayerTime'), t - layerIn);
      gl.uniform1f(gl.getUniformLocation(p, 'uScale'), scale * (last ? 1 : k));
      gl.uniform1f(gl.getUniformLocation(p, 'uDither'), last && dither ? 1 : 0);
      gl.uniform1f(gl.getUniformLocation(p, 'uAspect'), info.aspect ?? w / h);
      gl.uniform1f(gl.getUniformLocation(p, 'uFrame'), info.frame ?? 0);
      gl.uniform1f(gl.getUniformLocation(p, 'uDuration'), info.duration ?? 0);
      gl.uniform1f(gl.getUniformLocation(p, 'uSeed'), info.seed ?? 0);
      gl.uniform4f(gl.getUniformLocation(p, 'uBox'), bx0 / w, 1 - by1 / h, bx1 / w, 1 - by0 / h);
      setUniforms(gl, p, step.schema, step.props, 1, (key) => {
        const pic = step.layers?.[key];
        if (!pic) return null;
        const tex = texture(gl, pic as TexImageSource);
        made.push(tex);
        return tex;
      }, lutOf);
      gl.bindVertexArray(g.vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (target) src = target.tex;
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'copy';
    ctx.globalAlpha = 1;
    ctx.filter = 'none';
    ctx.drawImage(g.canvas as CanvasImageSource, 0, 0);
    ctx.restore();
  } finally {
    for (const tex of made) gl.deleteTexture(tex);
  }
}

/** the graphics contexts this module holds now (its effects', each node's): what a loss of the graphics card takes, for its checks */
export function liveContexts(): WebGL2RenderingContext[] {
  return [...(shared ? [shared.gl] : []), ...[...nodes.values()].map((n) => n.gl)];
}
