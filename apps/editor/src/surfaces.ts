// Surfaces: textures and light drawn by the engine (a `shader` layer from a
// preset), free and deterministic: every preset is a pure function of the
// layer's time, its size and its settings, so a frame is the same wherever it
// is rendered. A surface under the content is a plate with a material; a
// surface over it is a pass of grain, light or glints. The colours follow the
// palette tokens when the project has them.

import { freshId } from './model.ts';
import { pointer, type Op, type ToolType } from '@tramme/core';
import { t } from './i18n/index.ts';

export type SurfaceKind = 'grain' | 'paper' | 'halftone' | 'gradient' | 'glow' | 'ribbons' | 'grid' | 'bokeh' | 'caustics'
  // the animated backgrounds (plan F6): each comes back to its first image after its loop
  | 'mesh' | 'aurora' | 'waves' | 'dots' | 'contours' | 'softNoise' | 'shapes' | 'cutout' | 'confetti' | 'rain' | 'snow' | 'bokehNight' | 'stars' | 'tunnel' | 'retro' | 'fluid' | 'stripes' | 'smoke' | 'window'
  // the overlays (plan F11): marks over the picture, in screen or multiply mode, looping too
  | 'dust' | 'scratches' | 'filmGrain' | 'flicker' | 'glints' | 'leaks' | 'paperOver' | 'haze' | 'sparks';

export interface Surface {
  code: string;
  blend: 'normal' | 'add' | 'screen' | 'multiply' | 'overlay';
  /** true: a plate under the content; false: a pass over it */
  under: boolean;
  /** an animated background that loops: p4 is the loop (s), after which it is back to its first image, and p2 a whole number of cycles in each loop */
  loop?: true;
  /** an overlay laid in screen mode (its marks lighten, in colour B) or in multiply mode (they darken, in this ink) */
  overlay?: { ink: string };
  /** p1 is the amount, p2 the speed, p3 and p4 are the preset's own (the halftone's cell, in px) */
  params: [number, number, number, number];
  /** the name of p3 when the preset reads it (the halftone's cell) */
  p3?: string;
  /** the colours of a project with no palette tokens: A, then B */
  colors: [string, string];
  line: string;
}

/** a hash and a value noise, shared by the presets that need them (functions of the position only) */
const NOISE = `float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

/** the loop of an animated background: turns() is a whole number at each end of the loop (p4, s) and at the start, so every pattern
 * moved by it, by a whole number of cells or around a circle, is back to its first image; orbit() and fbm() move on such circles */
const LOOP = `${NOISE}float turns() { return uTime / max(uParams.w, 0.01) * floor(max(uParams.y, 0.0) + 0.5); }
vec2 orbit(float ph, float r) { return r * vec2(cos(ph), sin(ph)); }
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }
`;

export const SURFACES: Record<SurfaceKind, Surface> = {
  grain: {
    blend: 'normal', under: false, params: [0.07, 1, 0, 0], colors: ['#FFFFFF', '#000000'],
    line: 'grain: a film grain over the whole frame, redrawn 24 times a second; the last pass over everything, kills the digital flatness',
    code: `${NOISE}vec4 shade(vec2 uv) {
  vec2 px = floor(uv * uSize);
  float n = hash(px + floor(uTime * 24.0 * max(uParams.y, 0.0)) * 17.31) - 0.5;
  vec3 c = n > 0.0 ? uColorA.rgb : uColorB.rgb;
  return vec4(c, clamp(abs(n) * 2.0 * uParams.x, 0.0, 1.0));
}`,
  },
  paper: {
    blend: 'normal', under: true, params: [1, 0, 0, 0], colors: ['#F1ECE2', '#1B1A17'],
    line: 'paper: a still paper plate with fibres and tooth, in the first colour; a warm ground under type and illustrations',
    code: `${NOISE}vec4 shade(vec2 uv) {
  vec2 p = uv * uSize;
  float f = vnoise(p * 0.012) * 0.6 + vnoise(p * 0.05) * 0.3;
  float fibres = vnoise(vec2(p.x * 0.6, p.y * 0.02)) * vnoise(vec2(p.x * 0.02, p.y * 0.6));
  float tooth = hash(floor(p / 2.0));
  float s = ((f - 0.45) * 0.10 + (fibres - 0.25) * 0.08 + (tooth - 0.5) * 0.03) * uParams.x;
  return vec4(uColorA.rgb + s, 1.0);
}`,
  },
  halftone: {
    blend: 'normal', under: true, params: [1, 1, 9, 0], p3: 'Cell', colors: ['#F4EFE6', '#C2410C'],
    line: 'halftone: a dot screen at 45 degrees whose dots swell slowly from the first colour to the second; print and editorial looks (p3 is the cell, in px)',
    code: `vec4 shade(vec2 uv) {
  float cell = max(uParams.z, 3.0);
  vec2 p = uv * uSize;
  vec2 q = mat2(0.7071, -0.7071, 0.7071, 0.7071) * p / cell;
  vec2 c = fract(q) - 0.5;
  float k = clamp(uv.y * 0.8 + 0.1 + 0.15 * sin(uTime * 0.3 * uParams.y + uv.x * 3.0), 0.0, 1.0);
  float rad = 0.5 * k * uParams.x;
  float dot = 1.0 - smoothstep(rad - 1.0 / cell, rad, length(c));
  return vec4(mix(uColorA.rgb, uColorB.rgb, k), dot);
}`,
  },
  gradient: {
    blend: 'normal', under: true, params: [0.7, 1, 0, 0], colors: ['#14213D', '#E5B965'],
    line: 'gradient: a mesh of soft blobs drifting between the two colours; a living plate under the content, never flat',
    code: `vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y;
  float t = uTime * 0.12 * uParams.y;
  vec2 q = vec2((uv.x - 0.5) * asp, uv.y - 0.5);
  vec2 a = vec2(0.35 * sin(t * 1.3) * asp, 0.35 * cos(t * 1.1));
  vec2 b = vec2(0.40 * cos(t * 0.9 + 2.0) * asp, 0.30 * sin(t * 1.4 + 1.0));
  vec2 c = vec2(0.30 * sin(t * 1.7 + 4.0) * asp, 0.40 * cos(t * 0.8 + 3.0));
  float wa = exp(-dot(q - a, q - a) * 4.0);
  float wb = exp(-dot(q - b, q - b) * 5.0);
  float wc = exp(-dot(q - c, q - c) * 6.0);
  float k = clamp((wa + wb * 0.6) * uParams.x, 0.0, 1.0);
  return vec4(mix(mix(uColorA.rgb, uColorB.rgb, k), uColorA.rgb, wc * 0.6), 1.0);
}`,
  },
  glow: {
    blend: 'add', under: false, params: [0.6, 1, 0, 0], colors: ['#000000', '#E5B965'],
    line: 'glow: two or three soft lights in the second colour drifting over the content; warmth and depth on a dark frame',
    code: `vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y;
  float t = uTime * 0.15 * uParams.y;
  vec2 q = vec2((uv.x - 0.5) * asp, uv.y - 0.5);
  vec2 a = vec2(0.30 * sin(t * 1.1) * asp, 0.28 * cos(t * 0.9));
  vec2 b = vec2(0.35 * cos(t * 0.7 + 2.0) * asp, 0.30 * sin(t * 1.2 + 1.0));
  vec2 c = vec2(0.25 * sin(t * 1.5 + 4.0) * asp, 0.35 * cos(t * 0.6 + 3.0));
  float g = exp(-dot(q - a, q - a) * 7.0) + 0.8 * exp(-dot(q - b, q - b) * 9.0) + 0.6 * exp(-dot(q - c, q - c) * 12.0);
  return vec4(uColorB.rgb, clamp(g * uParams.x, 0.0, 1.0));
}`,
  },
  ribbons: {
    blend: 'add', under: false, params: [0.7, 1, 0, 0], colors: ['#000000', '#8FB8FF'],
    line: 'ribbons: three thin bands of light bent by sine fields, travelling over the content; tech and flow',
    code: `vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y;
  float t = uTime * 0.25 * uParams.y;
  float a = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float y = 0.30 + 0.20 * fi + 0.07 * sin(uv.x * asp * 3.0 + t + fi * 2.0) + 0.04 * sin(uv.x * asp * 7.0 - t * 1.3 + fi);
    float d = abs(uv.y - y);
    a += exp(-d * d * 4000.0) + 0.25 * exp(-d * d * 300.0);
  }
  return vec4(uColorB.rgb, clamp(a * uParams.x * 0.5, 0.0, 1.0));
}`,
  },
  grid: {
    blend: 'normal', under: true, params: [0.5, 1, 0, 0], colors: ['#000000', '#6FA8FF'],
    line: 'grid: a perspective floor of fine lines fading to the horizon, travelling toward the viewer; a stage for a product or a title',
    code: `vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y;
  float h = 0.45;
  if (uv.y <= h) return vec4(0.0);
  float z = 1.0 / (uv.y - h);
  float gx = (uv.x - 0.5) * asp * z * 2.0;
  float gz = z + uTime * 0.5 * uParams.y;
  float lx = 1.0 - min(abs(fract(gx - 0.5) - 0.5) / fwidth(gx), 1.0);
  float lz = 1.0 - min(abs(fract(gz - 0.5) - 0.5) / fwidth(gz), 1.0);
  float fade = smoothstep(h, h + 0.35, uv.y);
  return vec4(uColorB.rgb, max(lx, lz) * fade * uParams.x);
}`,
  },
  bokeh: {
    blend: 'screen', under: false, params: [0.6, 1, 0, 0], colors: ['#FFFFFF', '#FFD9A0'],
    line: 'bokeh: out-of-focus discs of varied size and depth drifting up over the content; a shallow-focus night or a warm interior',
    code: `${NOISE}vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y;
  float a = 0.0;
  for (int l = 0; l < 3; l++) {
    float fl = float(l);
    float s = 3.0 + 2.5 * fl;
    vec2 p = vec2(uv.x * asp, uv.y + uTime * 0.025 * uParams.y * (1.0 + fl)) * s;
    vec2 id = floor(p);
    vec2 f = fract(p) - 0.5;
    float on = step(0.45, hash(id + fl * 13.7));
    vec2 off = (vec2(hash(id + 1.7 + fl), hash(id + 4.1 + fl)) - 0.5) * 0.5;
    float r = 0.12 + 0.2 * hash(id + 9.3);
    float disc = 1.0 - smoothstep(r - 0.04, r, length(f - off));
    a += disc * on * 0.25 / (1.0 + fl);
  }
  return vec4(mix(uColorA.rgb, uColorB.rgb, 0.7), clamp(a * uParams.x, 0.0, 1.0));
}`,
  },
  caustics: {
    blend: 'normal', under: true, params: [1, 1, 0, 0], colors: ['#0B3C5D', '#9FE3FF'],
    line: 'caustics: the light of water moving on a floor; a pool, a bathroom, a calm and cool plate',
    code: `vec4 shade(vec2 uv) {
  vec2 p = uv * vec2(uSize.x / uSize.y, 1.0) * 6.28318 - 250.0;
  float t = uTime * 0.5 * uParams.y;
  vec2 i = p;
  float c = 1.0;
  for (int n = 0; n < 4; n++) {
    float tt = t * (1.0 - 3.5 / float(n + 1));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / 0.005), p.y / (cos(i.y + tt) / 0.005)));
  }
  c /= 4.0;
  c = 1.17 - pow(c, 1.4);
  float k = clamp(pow(abs(c), 8.0) * uParams.x, 0.0, 1.0);
  return vec4(mix(uColorA.rgb, uColorB.rgb, k), 1.0);
}`,
  },
  mesh: {
    blend: 'normal', under: true, loop: true, params: [1, 1, 0, 0], colors: ['#1D2B53', '#FF6F91'],
    line: 'mesh: a mesh gradient of four colour points (the two colours, a lighter and a deeper one) wandering on loops; a rich, calm plate',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y, ph = 6.2831853 * turns();
  vec2 q = vec2(uv.x * asp, uv.y);
  vec3 a = uColorA.rgb, b = uColorB.rgb, c = mix(b, vec3(1.0), 0.3), d = mix(a, b, 0.5) * 0.8;
  vec2 p0 = vec2(0.2 * asp, 0.25) + orbit(ph, 0.12), p1 = vec2(0.8 * asp, 0.3) + orbit(1.0 - ph, 0.15);
  vec2 p2 = vec2(0.3 * asp, 0.8) + orbit(ph + 2.0, 0.1), p3 = vec2(0.75 * asp, 0.75) + orbit(4.0 - ph, 0.13);
  float w0 = 1.0 / pow(0.02 + dot(q - p0, q - p0), 2.0), w1 = 1.0 / pow(0.02 + dot(q - p1, q - p1), 2.0);
  float w2 = 1.0 / pow(0.02 + dot(q - p2, q - p2), 2.0), w3 = 1.0 / pow(0.02 + dot(q - p3, q - p3), 2.0);
  vec3 col = (a * w0 + b * w1 + c * w2 + d * w3) / (w0 + w1 + w2 + w3);
  return vec4(mix(a, col, clamp(uParams.x, 0.0, 1.0)), 1.0);
}`,
  },
  aurora: {
    blend: 'normal', under: true, loop: true, params: [1, 1, 0, 0], colors: ['#06121F', '#3DFFB0'],
    line: 'aurora: curtains of northern light swaying over a night sky in the first colour; wonder, calm, a night scene',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y, ph = 6.2831853 * turns();
  vec3 col = mix(uColorA.rgb * 0.55, uColorA.rgb, uv.y);
  for (int i = 0; i < 3; i++) {
    float fi = float(i), x = uv.x * asp * 1.5 + fi * 1.3;
    float y0 = 0.32 + 0.09 * fi + 0.08 * sin(x * 1.7 + ph + fi) + 0.08 * (fbm(vec2(x * 0.8, fi * 3.0) + orbit(ph, 0.6)) - 0.5);
    float up = y0 - uv.y;
    float band = smoothstep(-0.015, 0.0, up) * exp(-max(up, 0.0) * 7.0);
    float rays = 0.55 + 0.45 * vnoise(vec2(x * 14.0, fi * 7.0) + orbit(ph, 1.5));
    col += uColorB.rgb * band * rays * (0.7 - 0.18 * fi) * uParams.x;
  }
  return vec4(col, 1.0);
}`,
  },
  waves: {
    blend: 'normal', under: true, loop: true, params: [1, 1, 0, 0], colors: ['#0F2A44', '#5FD3C6'],
    line: 'waves: five layers of soft waves rolling across the lower frame, from the first colour to the second; sea, flow, a quiet opening',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y, ph = 6.2831853 * turns(), e = 1.5 / uSize.y;
  vec3 col = mix(uColorA.rgb * 0.8, uColorA.rgb, uv.y);
  for (int i = 0; i < 5; i++) {
    float fi = float(i), k = 1.0 + mod(fi, 2.0);
    float y = 0.36 + 0.12 * fi + 0.035 * sin(uv.x * asp * (3.0 + fi) + ph * k + fi * 1.9) + 0.012 * sin(uv.x * asp * (9.0 + fi) - ph * k);
    col = mix(col, mix(uColorA.rgb, uColorB.rgb, (fi + 1.0) / 5.0 * uParams.x), smoothstep(y - e, y + e, uv.y));
  }
  return vec4(col, 1.0);
}`,
  },
  dots: {
    blend: 'normal', under: true, loop: true, params: [1, 1, 0, 0], colors: ['#0B0E1A', '#7AA2FF'],
    line: 'dots: a floor of dots in perspective travelling toward the viewer under a glowing horizon; tech, space, a stage for a title',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y, lt = turns(), h = 0.42;
  vec3 col = uColorA.rgb + uColorB.rgb * 0.25 * exp(-abs(uv.y - h) * 12.0);
  if (uv.y > h) {
    float z = 1.0 / (uv.y - h), gx = (uv.x - 0.5) * asp * z * 3.0, gz = z * 3.0 + lt;
    vec2 c = vec2(fract(gx) - 0.5, fract(gz) - 0.5);
    float aa = max(fwidth(gx), fwidth(gz)) * 1.2;
    float d = 1.0 - smoothstep(0.16 - aa, 0.16 + aa, length(c));
    col = mix(col, uColorB.rgb, d * smoothstep(h, h + 0.3, uv.y) * uParams.x);
  }
  return vec4(col, 1.0);
}`,
  },
  contours: {
    blend: 'normal', under: true, loop: true, params: [1, 1, 0, 0], colors: ['#10161D', '#4FB3A6'],
    line: 'contours: the level lines of a slow-moving relief, like a topographic map; maps, data, outdoor and calm technical scenes',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y, ph = 6.2831853 * turns();
  vec2 q = vec2(uv.x * asp, uv.y) * 1.6;
  float v = (vnoise(q + orbit(ph, 0.35)) * 0.62 + vnoise(q * 2.1 + vec2(3.1, 7.4) - orbit(ph, 0.25)) * 0.28 + vnoise(q * 4.3 + vec2(9.2, 1.7) + orbit(ph, 0.2)) * 0.1) * 14.0;
  float d = abs(fract(v + 0.5) - 0.5), line = 1.0 - smoothstep(0.0, fwidth(v) * 1.2, d);
  float major = mod(floor(v + 0.5), 4.0) < 0.5 ? 1.0 : 0.55;
  return vec4(mix(uColorA.rgb, uColorB.rgb, line * major * uParams.x), 1.0);
}`,
  },
  softNoise: {
    blend: 'normal', under: true, loop: true, params: [1, 1, 0, 0], colors: ['#1E2A3A', '#5C7A99'],
    line: 'softNoise: a soft cloudy noise breathing between the two colours; the quietest moving plate, under text that must stay readable',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y, ph = 6.2831853 * turns();
  vec2 q = vec2(uv.x * asp, uv.y) * 1.5;
  float n = mix(fbm(q + orbit(ph, 0.4)), fbm(q * 1.3 + vec2(5.2, 1.3) - orbit(ph, 0.3)), 0.5);
  return vec4(mix(uColorA.rgb, uColorB.rgb, smoothstep(0.25, 0.75, n) * uParams.x), 1.0);
}`,
  },
  shapes: {
    blend: 'normal', under: true, loop: true, params: [1, 1, 0, 0], colors: ['#141B2D', '#F2C14E'],
    line: 'shapes: circles, squares and triangles rising and turning slowly; playful, children, education, a light tone',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y, lt = turns(), P = 5.0;
  vec2 p = vec2(uv.x * asp, uv.y) * P;
  p.y += lt * P;
  vec2 id = floor(p);
  id.y = mod(id.y, P);
  vec2 f = fract(p) - 0.5;
  float h1 = hash(id), h2 = hash(id + 3.1), h3 = hash(id + 7.7);
  vec2 g = f - (vec2(h2, h3) - 0.5) * 0.4;
  float ang = 6.2831853 * (h1 + lt * (h2 > 0.5 ? 1.0 : -1.0));
  g = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * g;
  float s = 0.12 + 0.08 * h3, d;
  if (h1 < 0.33) d = length(g) - s;
  else if (h1 < 0.66) d = max(abs(g.x), abs(g.y)) - s * 0.85;
  else { vec2 t = vec2(abs(g.x), g.y); d = max(t.x * 0.866 + t.y * 0.5, -t.y) - s * 0.5; }
  float aa = 1.5 * P / uSize.y;
  float fill = (1.0 - smoothstep(-aa, aa, d)) * step(0.35, hash(id + 11.3));
  return vec4(mix(uColorA.rgb, mix(uColorB.rgb, uColorA.rgb, h2 * 0.5), fill * uParams.x * 0.85), 1.0);
}`,
  },
  cutout: {
    blend: 'normal', under: true, loop: true, params: [1, 1, 0, 0], colors: ['#F4E9D8', '#D9644A'],
    line: 'cutout: layers of cut paper with soft shadows, swaying gently; handmade, crafts, children, a warm story',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y, ph = 6.2831853 * turns(), e = 1.0 / uSize.y;
  vec3 col = uColorA.rgb;
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float y = 0.3 + 0.13 * fi + 0.03 * sin(uv.x * asp * 2.5 + fi * 1.7 + ph) + 0.015 * sin(uv.x * asp * 6.0 - ph + fi);
    float sh = smoothstep(y - 0.035, y, uv.y) * (1.0 - step(y, uv.y));
    col *= 1.0 - 0.22 * sh;
    col = mix(col, mix(uColorA.rgb, uColorB.rgb, (fi + 1.0) / 5.0 * uParams.x), smoothstep(y - e, y + e, uv.y));
  }
  col += (hash(floor(uv * uSize / 2.0)) - 0.5) * 0.03;
  return vec4(col, 1.0);
}`,
  },
  confetti: {
    blend: 'normal', under: false, loop: true, params: [1, 1, 0, 0], colors: ['#F2C14E', '#E4572E'],
    line: 'confetti: slow confetti falling and flipping over the content, in the two colours; a celebration, a result, a launch',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y, lt = turns(), ph = 6.2831853 * lt, a = 0.0;
  vec3 c = vec3(0.0);
  for (int l = 0; l < 2; l++) {
    float fl = float(l), s = fl == 0.0 ? 4.0 : 7.0;
    vec2 p = vec2(uv.x * asp, uv.y) * s;
    p.y -= lt * s;
    vec2 id = floor(p);
    id.y = mod(id.y, s);
    float h = hash(id + fl * 5.3);
    vec2 f = fract(p) - 0.5 - (vec2(hash(id + 1.3), hash(id + 2.9)) - 0.5) * 0.5;
    f.x += 0.12 * sin(ph + h * 6.2831853);
    float ang = 6.2831853 * (h + lt * (h > 0.5 ? 1.0 : -1.0));
    f = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * f;
    float flip = abs(cos(6.2831853 * (2.0 * lt + h)));
    vec2 r = vec2(0.11 * max(flip, 0.15), 0.055);
    float aa = 1.5 * s / uSize.y;
    vec2 e = abs(f) - r;
    float piece = (1.0 - smoothstep(-aa, aa, max(e.x, e.y))) * step(0.55, hash(id + 5.0));
    c = mix(c, hash(id + 8.1) > 0.5 ? uColorA.rgb : uColorB.rgb, piece);
    a = max(a, piece);
  }
  return vec4(c, a * clamp(uParams.x, 0.0, 1.0));
}`,
  },
  rain: {
    blend: 'screen', under: false, loop: true, overlay: { ink: '#1F2A33' }, params: [0.8, 1, 0, 0], colors: ['#000000', '#BFD4E6'],
    line: 'rain: streaks of rain falling at a slant over the content, in three depths; a grey day, melancholy, a city at night',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y, lt = turns(), a = 0.0;
  for (int l = 0; l < 3; l++) {
    float fl = float(l), cols = 40.0 + 30.0 * fl, rows = 4.0, M = 3.0 + fl;
    vec2 p = vec2(uv.x * asp * cols + uv.y * cols * 0.12, uv.y * rows - lt * rows * M);
    vec2 id = floor(p);
    id.y = mod(id.y, rows * M);
    vec2 f = fract(p);
    float len = 0.25 + 0.3 * hash(id + 3.3), oy = hash(id + 1.0) * (1.0 - len);
    float wx = 1.2 * cols / uSize.y;
    float line = 1.0 - smoothstep(0.0, wx, abs(f.x - hash(id)));
    float v = (f.y - oy) / len;
    float streak = v * step(0.0, v) * step(v, 1.0);
    a += line * streak * step(0.6, hash(id + 2.0)) * (0.55 - 0.13 * fl);
  }
  return vec4(uColorB.rgb, clamp(a * uParams.x, 0.0, 1.0));
}`,
  },
  snow: {
    blend: 'normal', under: false, loop: true, params: [1, 1, 0, 0], colors: ['#FFFFFF', '#DDE8F5'],
    line: 'snow: flakes of three sizes drifting down and swaying over the content; winter, holidays, a cosy hush',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y, lt = turns(), ph = 6.2831853 * lt, a = 0.0;
  for (int l = 0; l < 3; l++) {
    float fl = float(l), s = fl == 0.0 ? 4.0 : (fl == 1.0 ? 7.0 : 11.0);
    vec2 p = vec2(uv.x * asp, uv.y) * s;
    p.y -= lt * s;
    vec2 id = floor(p);
    id.y = mod(id.y, s);
    float h = hash(id + fl * 9.1);
    vec2 f = fract(p) - 0.5 - (vec2(hash(id + 1.3), hash(id + 2.9)) - 0.5) * 0.5;
    f.x -= 0.2 * sin(ph * (1.0 + fl) + h * 6.2831853);
    float r = 0.05 + 0.05 * hash(id + 2.0);
    float disc = 1.0 - smoothstep(r * 0.4, r, length(f));
    a += disc * step(0.5, hash(id + 3.0)) * (1.0 - 0.25 * fl);
  }
  return vec4(uColorA.rgb, clamp(a * uParams.x, 0.0, 1.0));
}`,
  },
  bokehNight: {
    blend: 'normal', under: true, loop: true, params: [1, 1, 0, 0], colors: ['#0C1018', '#FFB86B'],
    line: 'bokehNight: a dark plate full of out-of-focus lights drifting up, warm around the second colour; city lights, an evening, a party',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y, lt = turns();
  vec3 col = mix(uColorA.rgb * 0.6, uColorA.rgb, uv.y);
  for (int l = 0; l < 3; l++) {
    float fl = float(l), s = fl == 0.0 ? 3.0 : (fl == 1.0 ? 5.0 : 8.0);
    vec2 p = vec2(uv.x * asp, uv.y) * s;
    p.y += lt * s;
    vec2 id = floor(p);
    id.y = mod(id.y, s);
    vec2 f = fract(p) - 0.5 - (vec2(hash(id + 1.7 + fl), hash(id + 4.1 + fl)) - 0.5) * 0.5;
    float r = 0.12 + 0.2 * hash(id + 9.3);
    float disc = (1.0 - smoothstep(r - 0.04, r, length(f))) * (0.75 + 0.25 * smoothstep(r * 0.5, r, length(f)));
    vec3 tint = mix(uColorB.rgb, mix(uColorB.rgb, vec3(1.0), 0.5), hash(id + 6.6));
    col += tint * disc * step(0.45, hash(id + fl * 13.7)) * 0.35 / (1.0 + fl) * uParams.x;
  }
  return vec4(col, 1.0);
}`,
  },
  stars: {
    blend: 'normal', under: true, loop: true, params: [1, 1, 0, 0], colors: ['#05070D', '#9DB8FF'],
    line: 'stars: a twinkling field of stars of three depths, drifting a little; space, night, dreams, a science opening',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y, ph = 6.2831853 * turns();
  vec3 col = mix(uColorA.rgb, uColorA.rgb * 0.5, uv.y) + uColorB.rgb * 0.06 * vnoise(vec2(uv.x * asp, uv.y) * 3.0);
  for (int l = 0; l < 3; l++) {
    float fl = float(l), s = 12.0 + 14.0 * fl;
    vec2 p = vec2(uv.x * asp, uv.y) * s + orbit(ph, 0.25 * (1.0 + fl));
    vec2 id = floor(p), f = fract(p) - 0.5 - (vec2(hash(id + fl), hash(id + 2.3 + fl)) - 0.5) * 0.7;
    float h = hash(id + 5.7 + fl), d = length(f) * uSize.y / s;
    float core = exp(-d * d / (0.5 + 1.5 * h));
    float tw = 0.6 + 0.4 * sin(ph * (1.0 + floor(h * 3.0)) + h * 6.2831853);
    col += mix(vec3(1.0), uColorB.rgb, hash(id + 8.8)) * core * tw * step(0.72, hash(id + 3.3 + fl)) * uParams.x;
  }
  return vec4(col, 1.0);
}`,
  },
  tunnel: {
    blend: 'normal', under: true, loop: true, params: [1, 1, 0, 0], colors: ['#07070F', '#9B6BFF'],
    line: 'tunnel: rings and spokes of light rushing toward the viewer down an endless tunnel; speed, a jump in time, an energetic intro',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y, lt = turns();
  vec2 q = vec2((uv.x - 0.5) * asp, uv.y - 0.5);
  float r = length(q) + 1e-4, a = atan(q.y, q.x) / 6.2831853;
  float z = 0.25 / r + lt * 2.0;
  float lr = 1.0 - smoothstep(0.0, 1.5 * 0.5 / (r * r * uSize.y), abs(fract(z * 2.0) - 0.5));
  float ls = 1.0 - smoothstep(0.0, 1.5 * 16.0 / (6.2831853 * r * uSize.y), abs(fract(a * 16.0 + lt) - 0.5));
  float fade = smoothstep(0.0, 0.35, r);
  vec3 col = mix(uColorA.rgb, uColorB.rgb, max(lr, ls * 0.6) * fade * uParams.x);
  return vec4(col + uColorB.rgb * 0.15 * exp(-r * 6.0), 1.0);
}`,
  },
  retro: {
    blend: 'normal', under: true, loop: true, params: [1, 1, 0, 0], colors: ['#1A0B2E', '#FF4F9A'],
    line: 'retro: a striped setting sun over a neon grid racing toward the viewer, 1980s style; games, music, nostalgia',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y, lt = turns(), h = 0.56;
  vec3 col = mix(uColorA.rgb, mix(uColorA.rgb, uColorB.rgb, 0.45), smoothstep(0.0, h, uv.y));
  vec2 sp = vec2((uv.x - 0.5) * asp, uv.y - 0.4);
  float sr = 0.2, yy = sp.y / sr;
  float sun = 1.0 - smoothstep(sr - 1.5 / uSize.y, sr, length(sp));
  float cut = yy > 0.05 ? step(0.12 + 0.3 * yy, fract(yy * 5.0 - lt)) : 1.0;
  col = mix(col, mix(mix(uColorB.rgb, vec3(1.0), 0.45), uColorB.rgb, clamp(yy * 0.5 + 0.5, 0.0, 1.0)), sun * cut * uParams.x);
  if (uv.y > h) {
    float z = 1.0 / (uv.y - h), gx = (uv.x - 0.5) * asp * z * 2.0, gz = z * 0.6 + lt;
    float lx = 1.0 - min(abs(fract(gx - 0.5) - 0.5) / fwidth(gx), 1.0);
    float lz = 1.0 - min(abs(fract(gz - 0.5) - 0.5) / fwidth(gz), 1.0);
    col = mix(uColorA.rgb * 0.7, uColorB.rgb, max(lx, lz) * smoothstep(h, h + 0.25, uv.y) * uParams.x);
  }
  return vec4(col, 1.0);
}`,
  },
  fluid: {
    blend: 'normal', under: true, loop: true, params: [1, 1, 0, 0], colors: ['#0E1B2B', '#47B5FF'],
    line: 'fluid: swirls of liquid colour folding into each other, like ink in water; art, beauty, a premium product',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y, ph = 6.2831853 * turns();
  vec2 q = vec2(uv.x * asp, uv.y) * 2.0, o = orbit(ph, 0.6);
  vec2 w = vec2(fbm(q + o), fbm(q + vec2(5.2, 1.3) - o));
  vec2 w2 = vec2(fbm(q + 4.0 * w + vec2(1.7, 9.2) + o * 0.5), fbm(q + 4.0 * w + vec2(8.3, 2.8) - o * 0.5));
  float n = fbm(q + 3.0 * w2);
  vec3 col = mix(uColorA.rgb, uColorB.rgb, clamp(n * n * 1.8 * uParams.x, 0.0, 1.0));
  return vec4(mix(col, mix(uColorB.rgb, vec3(1.0), 0.35), clamp((length(w2) - 0.7) * 0.6, 0.0, 1.0) * uParams.x * 0.5), 1.0);
}`,
  },
  stripes: {
    blend: 'normal', under: true, loop: true, params: [0.35, 1, 60, 0], p3: 'Width', colors: ['#F3EEE4', '#E07A5F'],
    line: 'stripes: diagonal stripes sliding slowly, the second colour faint on the first; a light, graphic plate (p3 is the stripe, in px)',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float lt = turns(), w = max(uParams.z, 4.0);
  vec2 p = uv * uSize;
  float s = fract((p.x + p.y) * 0.7071 / (2.0 * w) - lt), aa = 0.7071 / (2.0 * w);
  float band = smoothstep(0.5 - aa, 0.5 + aa, abs(s - 0.5) * 2.0);
  return vec4(mix(uColorA.rgb, mix(uColorA.rgb, uColorB.rgb, clamp(uParams.x, 0.0, 1.0)), band), 1.0);
}`,
  },
  smoke: {
    blend: 'normal', under: true, loop: true, params: [1, 1, 0, 0], colors: ['#0F1114', '#9AA3AD'],
    line: 'smoke: wisps of smoke curling slowly over a dark plate, denser below; mystery, drama, a product reveal',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y, ph = 6.2831853 * turns();
  vec2 q = vec2(uv.x * asp, uv.y) * 2.0, o = orbit(ph, 0.5);
  float n = fbm(q * 1.2 + o + vec2(fbm(q * 2.0 - o), fbm(q * 2.0 + o + 3.0)) * 1.2);
  float wisp = smoothstep(0.42, 0.85, n) * (0.35 + 0.65 * uv.y);
  return vec4(mix(uColorA.rgb, uColorB.rgb, wisp * uParams.x * 0.85), 1.0);
}`,
  },
  window: {
    blend: 'normal', under: true, loop: true, params: [1, 1, 0, 0], colors: ['#2B2621', '#FFD9A0'],
    line: 'window: sunlight through a window falling on a wall, with the shadows of leaves moving softly; home, morning, a gentle interview plate',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y, ph = 6.2831853 * turns();
  vec2 q = vec2(uv.x * asp, uv.y), d = q - vec2(0.55 * asp, 0.45);
  vec2 w = vec2(d.x - d.y * 0.45, d.y * 1.1);
  vec2 e = abs(w) - vec2(0.38, 0.34);
  float win = 1.0 - smoothstep(-0.02, 0.01, max(e.x, e.y));
  float bars = smoothstep(0.008, 0.02, abs(w.x)) * smoothstep(0.008, 0.02, abs(w.y));
  float leaves = smoothstep(0.38, 0.62, fbm(q * 4.0 + orbit(ph, 0.08)));
  float light = win * bars * (1.0 - 0.55 * leaves) * uParams.x;
  return vec4(uColorA.rgb * (0.8 + 0.25 * uv.x) + uColorB.rgb * light * 0.6, 1.0);
}`,
  },
  dust: {
    blend: 'screen', under: false, loop: true, overlay: { ink: '#2B241C' }, params: [0.8, 1, 0, 0], colors: ['#000000', '#F3EEDF'],
    line: 'dust: specks and hairs of dust that jump from frame to frame, as on a projected print; old film, a found footage feel',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y, b = floor(fract(turns()) * 48.0 + 0.5), a = 0.0;
  vec2 p = vec2(uv.x * asp, uv.y) * 7.0, id = floor(p), f = fract(p);
  float h = hash(id + b * 17.31);
  if (h > 0.86) {
    vec2 c = vec2(hash(id + b * 3.7), hash(id + b * 5.3));
    float r = (1.0 + 3.0 * hash(id + b * 9.1)) / uSize.y * 7.0;
    a = 1.0 - smoothstep(r * 0.5, r, length(f - c));
    // a hair: a thin bent line through the cell
    if (h > 0.97) { float y = c.y + 0.15 * sin((f.x - c.x) * 9.0 + h * 20.0); a = max(a, (1.0 - smoothstep(0.0, 1.6 / uSize.y * 7.0, abs(f.y - y))) * step(abs(f.x - c.x), 0.35)); }
  }
  return vec4(uColorB.rgb, clamp(a * uParams.x, 0.0, 1.0));
}`,
  },
  scratches: {
    blend: 'screen', under: false, loop: true, overlay: { ink: '#1E1A14' }, params: [0.7, 1, 0, 0], colors: ['#000000', '#F6F2E6'],
    line: 'scratches: thin vertical scratches running down the film, one long one wandering and short ones flashing; a worn print',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float lt = turns(), ph = 6.2831853 * lt, b = floor(fract(lt) * 48.0 + 0.5), a = 0.0, px = 1.0 / uSize.x;
  float x0 = 0.3 + 0.08 * sin(ph) + 0.01 * sin(ph * 7.0);
  a += (1.0 - smoothstep(0.0, 1.5 * px, abs(uv.x - x0))) * (0.55 + 0.45 * vnoise(vec2(uv.y * 40.0, b)));
  for (int i = 0; i < 3; i++) {
    float fi = float(i), on = step(0.55, hash(vec2(b, fi * 7.7)));
    float x = hash(vec2(b * 1.3, fi)), y0 = hash(vec2(fi, b * 2.1)) * 0.6, len = 0.2 + 0.5 * hash(vec2(b, fi + 3.0));
    a += on * (1.0 - smoothstep(0.0, px, abs(uv.x - x))) * step(y0, uv.y) * step(uv.y, y0 + len);
  }
  return vec4(uColorB.rgb, clamp(a * uParams.x, 0.0, 1.0));
}`,
  },
  filmGrain: {
    blend: 'screen', under: false, loop: true, overlay: { ink: '#000000' }, params: [0.18, 1, 0, 0], colors: ['#000000', '#FFFFFF'],
    line: 'filmGrain: a coarse film grain that comes back to its first frame at the end of the loop; texture over flat digital pictures',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float b = floor(fract(turns()) * 96.0 + 0.5);
  vec2 px = floor(uv * uSize / 1.5);
  float n = (hash(px + b * 13.17) + hash(px * 1.7 + b * 5.11)) * 0.5;
  return vec4(uColorB.rgb, clamp(abs(n - 0.5) * 2.0 * uParams.x, 0.0, 1.0));
}`,
  },
  flicker: {
    blend: 'screen', under: false, loop: true, overlay: { ink: '#1A1410' }, params: [0.25, 1, 0, 0], colors: ['#000000', '#FFF4E0'],
    line: 'flicker: the uneven light of a film projector, the frame brightening and dimming a little, more at its edges; old film, memories',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float lt = turns(), b = floor(fract(lt) * 48.0 + 0.5);
  float k = 0.35 + 0.65 * hash(vec2(b, 4.2));
  float edge = smoothstep(0.25, 0.75, length(uv - 0.5) * 1.3);
  return vec4(uColorB.rgb, clamp((0.4 + 0.6 * edge) * k * uParams.x, 0.0, 1.0));
}`,
  },
  glints: {
    blend: 'screen', under: false, loop: true, overlay: { ink: '#20242C' }, params: [0.7, 1, 0, 0], colors: ['#000000', '#BFD9FF'],
    line: 'glints: lens reflections, a row of soft ghosts and a streak crossing the frame as the light moves; tech, sun, a premium shot',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y, ph = 6.2831853 * turns(), a = 0.0;
  vec2 q = vec2((uv.x - 0.5) * asp, uv.y - 0.5), src = vec2(0.45 * asp * cos(ph), -0.28 + 0.1 * sin(ph));
  a += exp(-dot(q - src, q - src) * 60.0) * 0.9;
  a += exp(-abs(q.y - src.y) * 90.0) * exp(-abs(q.x - src.x) * 1.5) * 0.5;
  for (int i = 1; i < 5; i++) {
    float fi = float(i), t = -0.35 * fi;
    vec2 g = src * t;
    float r = 0.03 + 0.03 * mod(fi, 2.0);
    a += (1.0 - smoothstep(r * 0.7, r, length(q - g))) * 0.18;
  }
  return vec4(uColorB.rgb, clamp(a * uParams.x, 0.0, 1.0));
}`,
  },
  leaks: {
    blend: 'screen', under: false, loop: true, overlay: { ink: '#3A1E10' }, params: [0.95, 1, 0, 0], colors: ['#000000', '#FF8A3D'],
    line: 'leaks: warm light leaking in from the edges in soft waves of orange and red; film, summer, a nostalgic edit',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y, ph = 6.2831853 * turns();
  vec2 q = vec2(uv.x * asp, uv.y);
  vec2 a = vec2(-0.05 * asp, 0.2) + orbit(ph, 0.2), b = vec2(1.05 * asp, 0.85) + orbit(2.0 - ph, 0.18);
  float wa = exp(-dot(q - a, q - a) * 2.2), wb = exp(-dot(q - b, q - b) * 2.8);
  float n = 0.7 + 0.3 * fbm(q * 2.0 + orbit(ph, 0.5));
  vec3 c = mix(uColorB.rgb, mix(uColorB.rgb, vec3(1.0, 0.2, 0.1), 0.5), wb / (wa + wb + 1e-4));
  return vec4(c, clamp((wa + wb) * n * uParams.x, 0.0, 1.0));
}`,
  },
  paperOver: {
    blend: 'multiply', under: false, loop: true, overlay: { ink: '#C9BBA0' }, params: [0.6, 1, 0, 0], colors: ['#000000', '#F7F1E3'],
    line: 'paperOver: the fibres and tooth of paper over the picture, boiling slightly as hand-drawn frames do; collage, craft, stop motion',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float b = floor(fract(turns()) * 12.0 + 0.5);
  vec2 p = uv * uSize + vec2(hash(vec2(b, 1.0)), hash(vec2(b, 2.0))) * 40.0;
  float f = vnoise(p * 0.012) * 0.6 + vnoise(p * 0.05) * 0.3;
  float fibres = vnoise(vec2(p.x * 0.6, p.y * 0.02)) * vnoise(vec2(p.x * 0.02, p.y * 0.6));
  float tooth = hash(floor(p / 2.0));
  float s = clamp((f - 0.3) * 0.6 + fibres * 0.5 + (tooth - 0.5) * 0.25, 0.0, 1.0);
  return vec4(uColorB.rgb, clamp(s * uParams.x, 0.0, 1.0));
}`,
  },
  haze: {
    blend: 'screen', under: false, loop: true, overlay: { ink: '#2A2E33' }, params: [0.45, 1, 0, 0], colors: ['#000000', '#D8DEE6'],
    line: 'haze: smoke drifting over the picture, thin and slow; a stage, a concert, a mysterious reveal',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y, ph = 6.2831853 * turns();
  vec2 q = vec2(uv.x * asp, uv.y) * 1.6, o = orbit(ph, 0.45);
  float n = fbm(q + o + vec2(fbm(q * 1.7 - o), fbm(q * 1.7 + o + 4.0)) * 1.1);
  return vec4(uColorB.rgb, clamp(smoothstep(0.38, 0.85, n) * uParams.x, 0.0, 1.0));
}`,
  },
  sparks: {
    blend: 'screen', under: false, loop: true, overlay: { ink: '#2A1608' }, params: [0.9, 1, 0, 0], colors: ['#000000', '#FFB347'],
    line: 'sparks: embers rising and flickering over the picture; fire, a forge, energy, a celebration at night',
    code: `${LOOP}vec4 shade(vec2 uv) {
  float asp = uSize.x / uSize.y, lt = turns(), ph = 6.2831853 * lt, a = 0.0;
  for (int l = 0; l < 2; l++) {
    float fl = float(l), s = fl == 0.0 ? 5.0 : 9.0;
    vec2 p = vec2(uv.x * asp, uv.y) * s;
    p.y += lt * s * 2.0;
    vec2 id = floor(p);
    id.y = mod(id.y, s * 2.0);
    float h = hash(id + fl * 7.3);
    vec2 f = fract(p) - 0.5 - (vec2(hash(id + 1.1), hash(id + 2.2)) - 0.5) * 0.6;
    f.x += 0.15 * sin(ph * (1.0 + fl) + h * 6.2831853);
    float d = length(vec2(f.x, f.y * 0.5 - 0.05));
    float spark = (1.0 - smoothstep(0.0, 0.06 / (1.0 + fl), d)) + 0.4 * (1.0 - smoothstep(0.0, 0.03, abs(f.x))) * smoothstep(0.25, 0.0, f.y) * step(0.0, f.y);
    a += spark * step(0.7, h) * (0.6 + 0.4 * sin(ph * 3.0 + h * 40.0));
  }
  return vec4(uColorB.rgb, clamp(a * uParams.x, 0.0, 1.0));
}`,
  },
};

/** the names of a surface's settings p1 to p4 in the inspector, null where it does not read one */
export function surfaceNames(s: Surface): (string | null)[] {
  const speed = s.loop || /uParams\.y/.test(s.code);
  return ['Amount', speed ? (s.loop ? 'Cycles' : 'Speed') : null, s.p3 ?? null, s.loop ? 'Loop (s)' : null];
}

/** a surface as a shader layer covering a frame of this size, in the colours given (A, B); an animated background loops over its span, else the frame's duration, unless told its loop */
export function surfaceLayer(kind: SurfaceKind, size: { width: number; height: number; duration?: number }, colors: [string, string], opts: { amount?: number; speed?: number; name?: string; span?: { in: number; out: number }; loop?: number; mode?: 'screen' | 'multiply' } = {}): Record<string, unknown> {
  const s = SURFACES[kind], [p1, p2, p3, p4] = s.params;
  return {
    type: 'shader', name: opts.name ?? kind, ...(opts.span ? { in: +opts.span.in.toFixed(3), out: +opts.span.out.toFixed(3) } : {}),
    blend: s.overlay && opts.mode ? opts.mode : s.blend, transform: { position: [size.width / 2, size.height / 2] },
    props: { code: s.code, size: [size.width, size.height], colorA: colors[0], colorB: colors[1], p1: opts.amount ?? p1, p2: opts.speed ?? p2, p3, p4: s.loop ? +(opts.loop ?? (opts.span ? opts.span.out - opts.span.in : size.duration ?? 8)).toFixed(3) : p4, names: surfaceNames(s) },
  };
}

interface Input { kind?: SurfaceKind; colors?: [string, string]; amount?: number; speed?: number; at?: number; duration?: number; loop?: number; mode?: 'screen' | 'multiply'; name?: string }

const surface: ToolType<Input> = {
  name: 'surface', title: 'Surface', description: 'lays a texture, a light or an animated background drawn by the engine over or under the content (grain, paper, halftone, gradient, glow, light ribbons, grid, bokeh, caustics; and backgrounds that loop: mesh gradient, aurora, waves, dots, contours, soft noise, shapes, cut paper, confetti, rain, snow, night bokeh, stars, tunnel, retro grid, fluid, stripes, smoke, window light; and overlays in screen or multiply mode: dust, scratches, film grain, flicker, lens glints, light leaks, paper, haze, sparks, rain): a shader layer covering the frame, in the palette colours, free and the same on every render',
  input: {
    type: 'object',
    properties: {
      kind: { enum: Object.keys(SURFACES), title: 'Kind', description: 'which surface; none lists them all' },
      colors: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 2, title: 'Colours', description: 'the two colours (A, B); the palette tokens plate and accent by default, else the preset\'s own' },
      amount: { type: 'number', minimum: 0, title: 'Amount', description: "how strong: the preset's own by default (grain 0.02 to 0.12)" },
      speed: { type: 'number', minimum: 0, title: 'Speed', description: '1 by default, 0 stills it' },
      mode: { enum: ['screen', 'multiply'], title: 'Mode', description: 'an overlay: screen lightens with its marks (in its light colour), multiply darkens with them (in its ink); its own by default' },
      loop: { type: 'number', minimum: 0.5, title: 'Loop (s)', description: 'an animated background comes back to its first image after this time: the length of the layer by default' },
      at: { type: 'number', minimum: 0, title: 'Start (s)', description: 'the whole composition by default' },
      duration: { type: 'number', minimum: 0.1, title: 'Length (s)', description: 'to the end by default' },
      name: { type: 'string', title: 'Name' },
    },
  },
  ai: {
    when: 'every frame needs material: a surface under the content (paper, gradient, halftone, grid, caustics) and one over it (grain, glow, ribbons, bokeh), in the palette colours; a flat plate is unfinished',
    avoid: 'a loud surface behind text (keep the amount low); two surfaces of the same kind in one scene; a surface instead of an object the script names',
  },
  async run(a, ctx) {
    if (!a.kind) return { text: `Surfaces:\n${Object.values(SURFACES).map((s) => `- ${s.line}`).join('\n')}\nCall surface again with a kind.`, label: t('surface.list') };
    const s = SURFACES[a.kind];
    if (!s) throw new Error(`${a.kind}: no such surface (${Object.keys(SURFACES).join(', ')})`);
    const doc = ctx.doc, c = doc.compositions[ctx.compId];
    const token = (n: string) => doc.tokens?.[n]?.type === 'color';
    // an overlay keeps its own marks (dust is not in the brand's colour): its light one in screen mode, its ink in multiply mode
    const mode = s.overlay ? a.mode ?? (s.blend as 'screen' | 'multiply') : undefined;
    const [colorA, colorB] = a.colors ?? (s.overlay ? [s.colors[0], mode === 'multiply' ? s.overlay.ink : s.colors[1]] : [token('plate') ? '@plate' : s.colors[0], token('accent') ? '@accent' : s.colors[1]]);
    const id = freshId({ ...c.layers }, a.name ?? a.kind);
    const from = a.at ?? 0;
    const span = a.at !== undefined || a.duration !== undefined ? { in: from, out: Math.min(c.duration, from + (a.duration ?? c.duration)) } : undefined;
    const layer = surfaceLayer(a.kind, c, [colorA, colorB], { amount: a.amount, speed: a.speed, name: a.name, span, loop: a.loop, mode });
    const ops: Op[] = [
      { op: 'add', path: pointer('compositions', ctx.compId, 'layers', id), value: layer },
      { op: 'add', path: pointer('compositions', ctx.compId, 'order', s.under ? '0' : '-'), value: id },
    ];
    return {
      ops, label: t('surface.laid', { kind: a.kind }),
      text: `Surface "${a.kind}" laid as layer ${id}, ${s.under ? 'under the content' : 'over the content'} (${s.blend}), covering the ${c.width}×${c.height} frame in ${colorA} and ${colorB}${s.loop ? `, looping every ${(layer.props as { p4: number }).p4} s` : ''}. Look at it (check, a still): a surface is a texture, it stays quiet behind text.`,
    };
  },
};

export const SURFACE_TOOLS: ToolType[] = [surface as unknown as ToolType];
