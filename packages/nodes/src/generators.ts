// Generators (plan H10): pictures computed by the engine, each a layer with
// settings of its own names (a gradient's colours and angle, a noise's scale
// and evolution) drawn by the fragment shader of the `shader` layer. Every one
// is a pure function of the layer's time, its size and its settings, so a frame
// is the same wherever it is rendered; any of them can be the matte or the
// displacement map of another layer, like any layer.

import type { NodeType, PropDef, PropSchema } from '@tramme/core';
import { paintShader, rgba } from './shader.ts';

/** noise shared by the generators: a hash, value noise, gradient (Perlin) noise, simplex noise, cells (Worley) and a fractal sum; functions of the position only */
const LIB = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 hash2(vec2 p) { return vec2(hash(p), hash(p + 17.13)); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec2 grad(vec2 i) { float a = 6.2831853 * hash(i); return vec2(cos(a), sin(a)); }
float perlin(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(grad(i), f), b = dot(grad(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float c = dot(grad(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0)), d = dot(grad(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  return 0.5 + 0.7 * mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float simplex(vec2 p) {
  const float K1 = 0.366025404, K2 = 0.211324865;
  vec2 i = floor(p + (p.x + p.y) * K1), a = p - i + (i.x + i.y) * K2;
  vec2 o = a.x > a.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0), b = a - o + K2, c = a - 1.0 + 2.0 * K2;
  vec3 h = max(0.5 - vec3(dot(a, a), dot(b, b), dot(c, c)), 0.0);
  vec3 n = h * h * h * h * vec3(dot(a, grad(i)), dot(b, grad(i + o)), dot(c, grad(i + 1.0)));
  return 0.5 + 35.0 * (n.x + n.y + n.z);
}
/** the distances to the nearest and second nearest of points that wander in cells (their edges are where the two are equal) */
vec2 cells2(vec2 p, float t) {
  vec2 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(float(x), float(y)), h = hash2(i + o);
    float d = length(o + 0.5 + 0.45 * sin(t + 6.2831853 * h) - f);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return vec2(d1, d2);
}
float cells(vec2 p, float t) { return cells2(p, t).x; }
float fbm(vec2 p, int octaves) { float a = 0.5, s = 0.0, n = 0.0; for (int i = 0; i < 8; i++) { if (i >= octaves) break; s += a * perlin(p); n += a; p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s / max(n, 0.001); }
/** a pixel position, from the top left, turned by an angle (degrees) about the frame's middle */
vec2 turned(vec2 uv, float deg) { vec2 p = (uv - 0.5) * uSize; float a = radians(deg); return mat2(cos(a), sin(a), -sin(a), cos(a)) * p; }
/** a soft step one pixel wide at an edge, for a shape whose distance is in pixels */
float edge(float d) { return clamp(0.5 - d, 0.0, 1.0); }
`;

const GLSL_TYPE: Partial<Record<PropDef['type'], string>> = { number: 'float', vec2: 'vec2', color: 'vec4', enum: 'int', bool: 'bool' };

/** the props every generator has, after its own */
const FRAME: PropSchema = {
  size: { type: 'vec2', default: [1080, 1080], unit: 'px', label: 'Size' },
  resolution: { type: 'number', default: 1, min: 0.1, max: 2, step: 0.05, label: 'Resolution', description: 'GPU render size factor', animatable: false },
};

interface Spec { type: string; title: string; description: string; props: PropSchema; code: string }

/** a generator: its props become uniforms u_<name> (a number a float, a colour a vec4, a choice the int of its place, a switch a bool) its code reads */
export function generator({ type, title, description, props, code }: Spec): NodeType<Record<string, unknown> & { size: [number, number]; resolution: number }> {
  for (const n of Object.keys(FRAME)) if (n in props) throw new Error(`${type}: ${n} is a frame prop`);
  const schema: PropSchema = { ...props, ...FRAME };
  const own = Object.entries(props).filter(([, d]) => GLSL_TYPE[d.type]);
  const head = `#version 300 es
precision highp float;
uniform float uTime;
uniform vec2 uSize;
${own.map(([n, d]) => `uniform ${GLSL_TYPE[d.type]} u_${n};`).join('\n')}
out vec4 fragColor;
${LIB}`;
  return {
    type, title, category: 'Generative', description, props: schema,
    path({ size: [w, h] }) { const p = new Path2D(); p.rect(-w / 2, -h / 2, w, h); return p; },
    bounds: ({ size: [w, h] }) => ({ x: -w / 2, y: -h / 2, w, h }),
    render: {
      canvas2d(ctx, p, host) {
        paintShader(ctx, host, p.size, p.resolution, code, head, (gl, prog) => {
          for (const [n, d] of own) {
            const at = gl.getUniformLocation(prog, `u_${n}`), v = p[n];
            if (!at) continue;
            if (d.type === 'number') gl.uniform1f(at, Number(v) || 0);
            else if (d.type === 'vec2') gl.uniform2fv(at, v as [number, number]);
            else if (d.type === 'color') gl.uniform4fv(at, rgba(String(v)));
            else if (d.type === 'enum') gl.uniform1i(at, Math.max(0, (d.options ?? []).indexOf(v as string)));
            else gl.uniform1i(at, v ? 1 : 0);
          }
        });
      },
    },
  };
}

const color = (d: string, label: string, description?: string): PropDef => ({ type: 'color', default: d, label, ...(description ? { description } : {}) });
const num = (d: number, label: string, o: Partial<PropDef> = {}): PropDef => ({ type: 'number', default: d, label, ...o });
const angle = num(0, 'Angle', { unit: 'deg', step: 1 });
const speed = (d: number, description = 'how fast it moves, 0 stills it') => num(d, 'Speed', { step: 0.05, description });

export const genGradient = generator({
  type: 'gen.gradient', title: 'Gradient',
  description: 'a smooth blend of colours: straight across, round from a point, around a point, or a soft mesh of four colours that drifts',
  props: {
    kind: { type: 'enum', default: 'linear', options: ['linear', 'radial', 'conic', 'mesh'], label: 'Kind', animatable: false },
    colorA: color('#1C1917', 'Color A'),
    colorB: color('#E5B965', 'Color B'),
    colorC: color('#7A4E9C', 'Color C', 'the mesh\'s third corner'),
    colorD: color('#2E6F8E', 'Color D', 'the mesh\'s fourth corner'),
    angle,
    center: { type: 'vec2', default: [0.5, 0.5], label: 'Center', description: 'where a radial or conic gradient turns: 0, 0 the top left, 1, 1 the bottom right' },
    scale: num(1, 'Scale', { min: 0.05, step: 0.05, description: 'how far the blend reaches: 1 across the frame' }),
    shift: num(0, 'Shift', { step: 0.01, description: 'moves the blend along; animate it to flow' }),
    speed: speed(0.2, 'how fast the mesh drifts, 0 stills it'),
  },
  code: `vec3 blend(float k) { return mix(u_colorA.rgb, u_colorB.rgb, smoothstep(0.0, 1.0, clamp(k, 0.0, 1.0))); }
vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y;
  vec2 d = vec2((uv.x - u_center.x) * asp, uv.y - u_center.y);
  float a = radians(u_angle), k;
  if (u_kind == 0) k = dot(turned(uv, -u_angle) / uSize, vec2(1.0, 0.0)) / u_scale + 0.5 + u_shift;
  else if (u_kind == 1) k = length(d) / (0.7 * u_scale) + u_shift;
  else if (u_kind == 2) { float c = atan(d.y, d.x) - a; k = fract(c / 6.2831853 + u_shift); k = 1.0 - abs(2.0 * k - 1.0); }
  else {
    // four colours at points that circle slowly: each pixel takes them by closeness
    float t = uTime * u_speed * 6.2831853 + u_shift * 6.2831853;
    vec2 p[4]; p[0] = vec2(0.2, 0.2) + 0.15 * vec2(cos(t), sin(t * 1.3)); p[1] = vec2(0.8, 0.25) + 0.15 * vec2(sin(t * 0.9), cos(t));
    p[2] = vec2(0.25, 0.8) + 0.15 * vec2(cos(t * 1.1 + 2.0), sin(t)); p[3] = vec2(0.8, 0.8) + 0.15 * vec2(sin(t + 1.0), cos(t * 0.8));
    vec4 c[4]; c[0] = u_colorA; c[1] = u_colorB; c[2] = u_colorC; c[3] = u_colorD;
    vec3 sum = vec3(0.0); float wsum = 0.0;
    for (int i = 0; i < 4; i++) { vec2 q = (uv - p[i]) * vec2(asp, 1.0) / u_scale; float w = 1.0 / pow(dot(q, q) + 0.02, 1.6); sum += c[i].rgb * w; wsum += w; }
    return vec4(sum / wsum, 1.0);
  }
  return vec4(blend(k), mix(u_colorA.a, u_colorB.a, clamp(k, 0.0, 1.0)));
}`,
});

export const genNoise = generator({
  type: 'gen.noise', title: 'Noise',
  description: 'an organic texture that evolves: smooth Perlin or simplex noise, cells, or a fractal of finer and finer detail; a matte for a dissolve, a map for a heat haze',
  props: {
    kind: { type: 'enum', default: 'perlin', options: ['perlin', 'simplex', 'cells', 'fractal'], label: 'Kind', animatable: false },
    colorA: color('#000000', 'Color A', 'where the noise is low'),
    colorB: color('#FFFFFF', 'Color B', 'where it is high'),
    scale: num(160, 'Scale', { unit: 'px', min: 2, step: 1, description: 'the size of one blob' }),
    stretch: { type: 'vec2', default: [1, 1], label: 'Stretch', description: 'longer across (x) or down (y): 3, 1 draws streaks' },
    evolution: num(0.3, 'Evolution', { step: 0.05, description: 'how fast it changes, 0 stills it' }),
    drift: { type: 'vec2', default: [0, 0], unit: 'px', label: 'Drift', description: 'how it slides across, per second' },
    octaves: num(5, 'Detail', { min: 1, max: 8, step: 1, description: 'the fractal\'s layers of finer detail' }),
    contrast: num(1, 'Contrast', { min: 0, step: 0.05 }),
    seed: num(0, 'Seed', { step: 1, description: 'another noise of the same look' }),
  },
  code: `vec4 shade(vec2 uv) {
  vec2 p = ((uv - 0.5) * uSize - u_drift * uTime) / (u_scale * max(u_stretch, vec2(0.01))) + u_seed * 13.7;
  float t = uTime * u_evolution, n;
  // evolution: the noise of a plane that slides through a third direction, blended between two slices
  if (u_kind == 3) n = mix(fbm(p + floor(t) * 7.1, int(u_octaves)), fbm(p + (floor(t) + 1.0) * 7.1, int(u_octaves)), smoothstep(0.0, 1.0, fract(t)));
  else if (u_kind == 2) n = clamp(cells(p, t * 6.2831853), 0.0, 1.0);
  else if (u_kind == 1) n = mix(simplex(p + floor(t) * 7.1), simplex(p + (floor(t) + 1.0) * 7.1), smoothstep(0.0, 1.0, fract(t)));
  else n = mix(perlin(p + floor(t) * 7.1), perlin(p + (floor(t) + 1.0) * 7.1), smoothstep(0.0, 1.0, fract(t)));
  n = clamp((n - 0.5) * u_contrast + 0.5, 0.0, 1.0);
  return mix(u_colorA, u_colorB, n);
}`,
});

export const genStripes = generator({
  type: 'gen.stripes', title: 'Stripes',
  description: 'even bands of two colours at an angle, sliding along if it moves',
  props: {
    colorA: color('#1C1917', 'Color A'),
    colorB: color('#E5B965', 'Color B'),
    width: num(40, 'Width', { unit: 'px', min: 1, step: 1, description: 'one band of each colour together' }),
    ratio: num(0.5, 'Ratio', { min: 0, max: 1, step: 0.01, description: 'how much of each pair is colour B' }),
    angle: { ...angle, default: 45 },
    speed: speed(0, 'bands per second it slides, 0 stills it'),
  },
  code: `vec4 shade(vec2 uv) {
  float x = turned(uv, -u_angle).x / u_width - uTime * u_speed, f = fract(x) * u_width;
  float b = edge(abs(f - u_width * u_ratio * 0.5) - u_width * u_ratio * 0.5);
  b = max(b, edge(abs(f - u_width - u_width * u_ratio * 0.5) - u_width * u_ratio * 0.5));
  return mix(u_colorA, u_colorB, b);
}`,
});

export const genDots = generator({
  type: 'gen.dots', title: 'Dots',
  description: 'a pattern of round dots in rows, square or staggered, sliding if it moves',
  props: {
    colorA: color('#1C1917', 'Background'),
    colorB: color('#E5B965', 'Dots'),
    spacing: num(40, 'Spacing', { unit: 'px', min: 2, step: 1 }),
    radius: num(8, 'Radius', { unit: 'px', min: 0, step: 0.5 }),
    stagger: { type: 'bool', default: true, label: 'Staggered', description: 'every other row moved half a step, as on a honeycomb' },
    angle,
    speed: speed(0, 'steps per second it slides, 0 stills it'),
  },
  code: `vec4 shade(vec2 uv) {
  vec2 p = turned(uv, -u_angle) / u_spacing + 0.5 + vec2(uTime * u_speed, 0.0);
  if (u_stagger) p.x += 0.5 * mod(floor(p.y), 2.0);
  float d = length(fract(p) - 0.5) * u_spacing - u_radius;
  return mix(u_colorA, u_colorB, edge(d));
}`,
});

export const genGrid = generator({
  type: 'gen.grid', title: 'Grid',
  description: 'thin lines in a square grid, as on graph paper or a blueprint, sliding if it moves',
  props: {
    colorA: color('#14181F', 'Background'),
    colorB: color('#3B4A5C', 'Lines'),
    spacing: num(60, 'Spacing', { unit: 'px', min: 2, step: 1 }),
    thickness: num(1.5, 'Thickness', { unit: 'px', min: 0.25, step: 0.25 }),
    major: num(0, 'Major lines', { min: 0, step: 1, description: 'every n lines one thicker, as on graph paper; 0 none' }),
    angle,
    speed: speed(0, 'cells per second it slides, 0 stills it'),
  },
  code: `vec4 shade(vec2 uv) {
  vec2 p = turned(uv, -u_angle) + u_spacing * 0.5 + vec2(uTime * u_speed * u_spacing, 0.0);
  vec2 f = abs(fract(p / u_spacing + 0.5) - 0.5) * u_spacing;
  float l = edge(min(f.x, f.y) - u_thickness * 0.5);
  if (u_major >= 1.0) {
    vec2 g = abs(fract(p / (u_spacing * u_major) + 0.5) - 0.5) * u_spacing * u_major;
    l = max(l, edge(min(g.x, g.y) - u_thickness * 1.25));
  }
  return mix(u_colorA, u_colorB, l);
}`,
});

export const genChecker = generator({
  type: 'gen.checker', title: 'Checker',
  description: 'squares of two colours in turn, as on a chessboard, sliding if it moves',
  props: {
    colorA: color('#1C1917', 'Color A'),
    colorB: color('#E5B965', 'Color B'),
    square: num(60, 'Square', { unit: 'px', min: 1, step: 1 }),
    angle,
    speed: speed(0, 'squares per second it slides, 0 stills it'),
  },
  code: `vec4 shade(vec2 uv) {
  vec2 p = turned(uv, -u_angle) / u_square + vec2(uTime * u_speed, 0.0);
  // the distance to the nearest edge, signed by the square: soft one pixel wide
  vec2 f = (fract(p) - 0.5) * u_square;
  float s = mod(floor(p.x) + floor(p.y), 2.0) * 2.0 - 1.0, d = min(u_square * 0.5 - abs(f.x), u_square * 0.5 - abs(f.y));
  return mix(u_colorA, u_colorB, 0.5 + 0.5 * s * clamp(2.0 * d, 0.0, 1.0));
}`,
});

export const genWaves = generator({
  type: 'gen.waves', title: 'Waves',
  description: 'bands that ripple across in wavy lines, between two colours, rolling if it moves',
  props: {
    colorA: color('#0F2A3D', 'Color A'),
    colorB: color('#3FA7C9', 'Color B'),
    count: num(6, 'Bands', { min: 1, step: 1, description: 'how many bands from top to bottom' }),
    amplitude: num(30, 'Height', { unit: 'px', min: 0, step: 1, description: 'how high the waves rise' }),
    frequency: num(2, 'Waves', { min: 0, step: 0.25, description: 'how many waves across' }),
    angle,
    speed: speed(0.25, 'waves per second they roll, 0 stills them'),
  },
  code: `vec4 shade(vec2 uv) {
  vec2 p = turned(uv, -u_angle) + uSize * 0.5;
  float y = p.y + u_amplitude * sin(6.2831853 * (p.x / uSize.x * u_frequency - uTime * u_speed)) + 0.4 * u_amplitude * sin(6.2831853 * (p.x / uSize.x * u_frequency * 2.3 + uTime * u_speed * 0.7));
  float band = uSize.y / u_count, f = fract(y / band) * band;
  float b = edge(abs(f - band * 0.75) - band * 0.25);
  return mix(u_colorA, u_colorB, b);
}`,
});

export const genRays = generator({
  type: 'gen.rays', title: 'Sunburst',
  description: 'rays of two colours from a point, as a sunburst or a comic backdrop, turning if it moves',
  props: {
    colorA: color('#E5B965', 'Color A'),
    colorB: color('#F2D49B', 'Color B'),
    count: num(16, 'Rays', { min: 2, step: 1, description: 'how many rays of each colour' }),
    center: { type: 'vec2', default: [0.5, 0.5], label: 'Center', description: 'where the rays start: 0, 0 the top left, 1, 1 the bottom right' },
    softness: num(0, 'Softness', { min: 0, max: 1, step: 0.01, description: 'how softly one ray fades into the next' }),
    fade: num(0, 'Fade', { min: 0, max: 1, step: 0.01, description: 'how much the rays fade to colour A away from the centre' }),
    speed: speed(0.05, 'turns per second, 0 stills them'),
  },
  code: `vec4 shade(vec2 uv) {
  vec2 d = (uv - u_center) * uSize;
  float k = fract((atan(d.y, d.x) / 6.2831853 + uTime * u_speed) * u_count);
  // half of each pair is colour B; the edge one pixel wide at this distance unless softened
  float w = max(u_softness * 0.5, 0.7 / max(length(d) * 6.2831853 / u_count, 1.0));
  float b = smoothstep(0.5 - w, 0.5 + w, abs(k - 0.5) * 2.0);
  b *= 1.0 - u_fade * clamp(length(d) / length(uSize) * 1.6, 0.0, 1.0);
  return mix(u_colorA, u_colorB, 1.0 - b);
}`,
});

export const genClouds = generator({
  type: 'gen.clouds', title: 'Clouds',
  description: 'soft clouds drifting across a sky, with lit tops and shaded bellies',
  props: {
    colorA: color('#5B8FD1', 'Sky'),
    colorB: color('#FFFFFF', 'Clouds'),
    shade: color('#B8C4D6', 'Shade', 'the clouds\' undersides'),
    cover: num(0.5, 'Cover', { min: 0, max: 1, step: 0.01, description: 'how much of the sky is cloud' }),
    scale: num(320, 'Scale', { unit: 'px', min: 10, step: 1, description: 'the size of one cloud' }),
    softness: num(0.25, 'Softness', { min: 0.01, max: 1, step: 0.01 }),
    speed: num(30, 'Wind', { unit: 'px', step: 1, description: 'how far they drift each second' }),
    seed: num(0, 'Seed', { step: 1, description: 'another sky of the same look' }),
  },
  code: `float cloud(vec2 p) { return fbm(p, 6); }
vec4 shade(vec2 uv) {
  vec2 p = ((uv - 0.5) * uSize - vec2(u_speed * uTime, 0.0)) / u_scale + u_seed * 13.7;
  // the clouds turn slowly as they go, and their tops catch the light (their density a little higher up is lower)
  float n = cloud(p + vec2(0.0, uTime * 0.02)), up = cloud(p + vec2(0.0, uTime * 0.02) - vec2(0.0, 0.08));
  float edge0 = 1.0 - u_cover, a = smoothstep(edge0 - u_softness * 0.5, edge0 + u_softness * 0.5, n);
  vec3 c = mix(u_shade.rgb, u_colorB.rgb, clamp(0.5 + (n - up) * 6.0, 0.0, 1.0));
  return vec4(mix(u_colorA.rgb, c, a), 1.0);
}`,
});

export const genStars = generator({
  type: 'gen.stars', title: 'Stars',
  description: 'a night sky of stars of different sizes, twinkling, drifting if it moves',
  props: {
    colorA: color('#05070D', 'Sky'),
    colorB: color('#FFFFFF', 'Stars'),
    density: num(0.35, 'Density', { min: 0, max: 1, step: 0.01, description: 'how many of the places have a star' }),
    starSize: num(1.6, 'Star size', { unit: 'px', min: 0.3, step: 0.1 }),
    twinkle: num(0.5, 'Twinkle', { min: 0, max: 1, step: 0.01 }),
    drift: { type: 'vec2', default: [0, 0], unit: 'px', label: 'Drift', description: 'how far they slide each second (the near ones faster)' },
    seed: num(0, 'Seed', { step: 1, description: 'another sky of the same look' }),
  },
  code: `vec4 shade(vec2 uv) {
  float a = 0.0;
  // three layers of stars, far ones small and slow, near ones larger and faster
  for (int l = 0; l < 3; l++) {
    float fl = float(l), cell = 26.0 + 22.0 * fl, k = 0.5 + 0.5 * fl;
    vec2 p = (uv * uSize - u_drift * uTime * k) / cell + fl * 31.7 + u_seed * 7.3, i = floor(p);
    float h = hash(i);
    if (h > u_density) continue;
    vec2 at = (i + 0.2 + 0.6 * hash2(i + 3.1)) * cell;
    float r = u_starSize * k * (0.5 + hash(i + 9.4)), d = length(p * cell - at);
    float tw = 1.0 - u_twinkle * (0.5 + 0.5 * sin(uTime * (1.5 + 3.0 * hash(i + 5.5)) + 6.2831853 * h));
    a += (clamp(r + 0.5 - d, 0.0, 1.0) + 0.35 * exp(-d * d / (r * r * 6.0))) * tw * (0.55 + 0.45 * k);
  }
  return vec4(mix(u_colorA.rgb, u_colorB.rgb, clamp(a, 0.0, 1.0)), 1.0);
}`,
});

export const genWater = generator({
  type: 'gen.water', title: 'Water',
  description: 'the dancing light of water, as on the floor of a pool, in two colours',
  props: {
    colorA: color('#0B5E7A', 'Water'),
    colorB: color('#BDF3FF', 'Light'),
    scale: num(180, 'Scale', { unit: 'px', min: 10, step: 1, description: 'the size of one cell of light' }),
    sharpness: num(0.5, 'Sharpness', { min: 0, max: 1, step: 0.01, description: 'thin bright lines, or soft ones' }),
    speed: num(0.5, 'Speed', { step: 0.05, description: 'how fast the light moves, 0 stills it' }),
  },
  code: `vec4 shade(vec2 uv) {
  vec2 p = (uv - 0.5) * uSize / u_scale;
  float t = uTime * u_speed;
  // the light gathers along the edges of the cells of a warped surface: two of them, one turned, finer, added
  vec2 w = p + 0.35 * vec2(perlin(p * 0.7 + t * 0.25), perlin(p * 0.7 - t * 0.25 + 5.0));
  vec2 a = cells2(w, t * 2.0), b = cells2(mat2(0.8, 0.6, -0.6, 0.8) * w * 1.7 + 4.0, -t * 1.7);
  float lw = mix(0.35, 0.06, u_sharpness);
  float l = pow(1.0 - smoothstep(0.0, lw, a.y - a.x), 2.0) + 0.5 * pow(1.0 - smoothstep(0.0, lw, b.y - b.x), 2.0);
  return vec4(mix(u_colorA.rgb, u_colorB.rgb, clamp(l, 0.0, 1.0)), 1.0);
}`,
});

export const genFire = generator({
  type: 'gen.fire', title: 'Fire',
  description: 'flames rising from the bottom of the frame, from a hot core to dark tips; transparent above',
  props: {
    colorA: color('#3A0A00', 'Tips'),
    colorB: color('#FF6A00', 'Flame'),
    colorC: color('#FFF1A8', 'Core'),
    height: num(0.6, 'Height', { min: 0.05, max: 1.5, step: 0.01, description: 'how high the flames reach, part of the frame\'s height' }),
    scale: num(120, 'Scale', { unit: 'px', min: 10, step: 1, description: 'the size of the tongues of flame' }),
    turbulence: num(0.6, 'Turbulence', { min: 0, max: 1.5, step: 0.01 }),
    speed: num(1, 'Speed', { step: 0.05, description: 'how fast the flames rise, 0 stills them' }),
  },
  code: `vec4 shade(vec2 uv) {
  float t = uTime * u_speed;
  vec2 p = vec2((uv.x - 0.5) * uSize.x, (1.0 - uv.y) * uSize.y) / u_scale;
  // the noise climbs, bent sideways by a slower noise; the heat falls off with height
  vec2 q = p - vec2(0.0, t * 1.6);
  q.x += u_turbulence * (perlin(q * 0.5 + t * 0.2) - 0.5) * 2.0;
  float n = fbm(q, 5), y = (1.0 - uv.y) / u_height;
  float heat = clamp(n * 1.6 - y * 1.1 + 0.25, 0.0, 1.0);
  vec3 c = heat < 0.5 ? mix(u_colorA.rgb, u_colorB.rgb, heat * 2.0) : mix(u_colorB.rgb, u_colorC.rgb, (heat - 0.5) * 2.0);
  return vec4(c, smoothstep(0.02, 0.25, heat));
}`,
});

export const genElectric = generator({
  type: 'gen.electric', title: 'Electricity',
  description: 'arcs of lightning crackling across the frame, a bright core and a coloured glow; transparent around',
  props: {
    colorA: color('#7FB2FF', 'Glow'),
    colorB: color('#FFFFFF', 'Core'),
    count: num(3, 'Arcs', { min: 1, max: 8, step: 1 }),
    thickness: num(2, 'Thickness', { unit: 'px', min: 0.5, step: 0.25 }),
    glow: num(18, 'Glow', { unit: 'px', min: 0, step: 1 }),
    jitter: num(0.5, 'Jitter', { min: 0, max: 1, step: 0.01, description: 'how jagged the arcs are' }),
    angle,
    speed: num(12, 'Crackle', { min: 0, step: 1, description: 'how many times a second the arcs change shape' }),
  },
  code: `/** the height of arc i at x (part of the width, from the middle), in px: noise of a few scales, new at each tick */
float arc(float x, float tick, float fi) {
  float y = 0.0, a = 0.5;
  for (int o = 0; o < 5; o++) { y += a * (perlin(vec2(x * 3.0 * pow(2.0, float(o)), tick * 1.37 + fi * 11.3 + float(o) * 3.1)) - 0.5); a *= 0.5; }
  return (y * u_jitter * 1.6 + (fi - (u_count - 1.0) * 0.5) * 0.12) * uSize.y;
}
vec4 shade(vec2 uv) {
  vec2 p = turned(uv, -u_angle);
  float tick = floor(uTime * u_speed), core = 0.0, halo = 0.0;
  for (int i = 0; i < 8; i++) {
    if (float(i) >= u_count) break;
    float fi = float(i), x = p.x / uSize.x;
    // a jagged line across: noise of a few scales, new at each tick, pinned at both ends a little
    float y = arc(x, tick, fi), slope = arc(x + 1.0 / uSize.x, tick, fi) - y;
    float d = abs(p.y - y) / sqrt(1.0 + slope * slope);
    core += edge(d - u_thickness * 0.5);
    // the glow by the nearest of points along the arc (the slope alone misjudges it far from a jagged arc)
    float far = 1e4, st = max(u_glow, 2.0) / 4.0;
    for (int k = -6; k <= 6; k++) { float dx = float(k) * st; far = min(far, length(vec2(dx, p.y - arc(x + dx / uSize.x, tick, fi)))); }
    halo += exp(-far * far / max(u_glow * u_glow * 0.5, 0.01)) * 0.8;
  }
  float flick = 0.75 + 0.25 * hash(vec2(tick, 3.3));
  vec3 c = mix(u_colorA.rgb, u_colorB.rgb, clamp(core, 0.0, 1.0));
  return vec4(c, clamp((core + halo) * flick, 0.0, 1.0));
}`,
});

export const genPlasma = generator({
  type: 'gen.plasma', title: 'Plasma',
  description: 'flowing blobs of colour cycling through three colours, a classic demo look',
  props: {
    colorA: color('#1B0A3C', 'Color A'),
    colorB: color('#E0457B', 'Color B'),
    colorC: color('#F7C548', 'Color C'),
    scale: num(260, 'Scale', { unit: 'px', min: 10, step: 1 }),
    speed: speed(0.6),
  },
  code: `vec4 shade(vec2 uv) {
  vec2 p = (uv - 0.5) * uSize / u_scale;
  float t = uTime * u_speed;
  float v = sin(p.x * 2.0 + t) + sin(p.y * 2.3 - t * 1.3) + sin((p.x + p.y) * 1.7 + t * 0.7) + sin(length(p + vec2(sin(t * 0.5), cos(t * 0.4))) * 3.0);
  float k = 0.5 + 0.5 * sin(v * 1.2);
  vec3 c = k < 0.5 ? mix(u_colorA.rgb, u_colorB.rgb, k * 2.0) : mix(u_colorB.rgb, u_colorC.rgb, (k - 0.5) * 2.0);
  return vec4(c, 1.0);
}`,
});

export const GENERATORS = [genGradient, genNoise, genStripes, genDots, genGrid, genChecker, genWaves, genRays, genClouds, genStars, genWater, genFire, genElectric, genPlasma];
