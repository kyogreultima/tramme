// Finishing effects applied by the compositor to the whole frame, after the
// sub-frames are averaged in linear light. Their props animate like any other.

import { parseColor, type EffectType } from '@tramme/core';
import { WHEEL_GLSL } from './grading.ts';

export const vignette: EffectType = {
  type: 'look.vignette', title: 'Vignette', category: 'Finishing', stage: 'finish',
  description: 'darkens the edges of the frame: of the background colour only, or of the whole picture, layers and footage too',
  props: {
    amount: { type: 'number', default: 0.18, label: 'Intensity', min: 0, max: 1, step: 0.01 },
    over: { type: 'enum', default: 'background', options: ['background', 'picture'], label: 'Darkens', animatable: false, description: 'background: the composition\'s colour plate only, under the layers (as documents made before had it); picture: the whole frame, a full-frame video included' },
  },
  // added from the menu, it darkens the whole picture: what a vignette is expected to do
  added: { over: 'picture', amount: 0.45 },
};

export const grain: EffectType = {
  type: 'look.grain', title: 'Grain', category: 'Finishing', stage: 'finish',
  // what the menu sets, so that it shows at once (plan H1)
  added: { amount: 0.05 },
  props: {
    amount: { type: 'number', default: 0.012, label: 'Intensity', min: 0, max: 0.2, step: 0.001 },
    seed: { type: 'number', default: 1, label: 'Seed', step: 1, description: 'one seed per frame; fixing it gives a static grain' },
  },
};

export const bloom: EffectType = {
  type: 'look.bloom', title: 'Glow', category: 'Finishing', stage: 'finish',
  // what the menu sets, so that it shows at once (plan H1)
  added: { amount: 0.8, threshold: 0.6 },
  props: {
    amount: { type: 'number', default: 0, label: 'Intensity', min: 0, max: 2, step: 0.01 },
    threshold: { type: 'number', default: 0.85, label: 'Threshold', min: 0, max: 1, step: 0.01 },
  },
};

export const exposure: EffectType = {
  type: 'look.exposure', title: 'Exposure', category: 'Finishing', stage: 'finish',
  // what the menu sets, so that it shows at once (plan H1)
  added: { value: 1.3 },
  props: { value: { type: 'number', default: 1, label: 'Factor', min: 0, step: 0.01, unit: 'x' } },
};

// ── layer effects: the layer is drawn alone, then composited through these ──

// Blur, shadow and glow run on the graphics card, in passes (GLSL_LIBRARY's gaussian): the same picture in
// every browser (Safari's canvas had no filter), the same as Chrome's filters gave (their radius is the
// gaussian's deviation), and a glow whose intensity goes smoothly from 0 to 8.

/**
 * GLSL that sums a gaussian of `value(p)` (a float read at uv p) along `dir`
 * into `out`, the deviation `sigma` in pixels of uRes: the taps of the
 * library's blur1d, for a value made from several textures.
 */
function gauss(out: string, value: (p: string) => string, dir: string, sigma: string): string {
  return `
  float ${out} = 0.0;
  {
    float sg = ${sigma};
    if (sg < 0.3) ${out} = ${value('uv')};
    else {
      float n = min(64.0, ceil(3.0 * sg)), stepPx = 3.0 * sg / n, total = 1.0;
      ${out} = ${value('uv')};
      for (int i = 1; i <= 64; ++i) {
        if (float(i) > n) break;
        float x = float(i) * stepPx, w = exp(-0.5 * x * x / (sg * sg));
        vec2 o = ${dir} * x / uRes;
        if (insideUv(uv + o)) ${out} += ${value('(uv + o)')} * w;
        if (insideUv(uv - o)) ${out} += ${value('(uv - o)')} * w;
        total += 2.0 * w;
      }
      ${out} /= total;
    }
  }`;
}

/** three deviations hold all but a thousandth of a gaussian */
const reachOf = (sigma: number) => Math.ceil(3 * Math.max(0, sigma)) + 2;

export const blur: EffectType<{ radius: number }> = {
  type: 'fx.blur', title: 'Blur', category: 'Effects', stage: 'layer',
  props: { radius: { type: 'number', default: 12, min: 0, step: 0.5, unit: 'px', label: 'Radius' } },
  canvas2d: { filter: (p, k) => (p.radius > 0 ? `blur(${p.radius * k}px)` : ''), reach: (p, k) => reachOf(p.radius * k) },
  // across then down; a large one read at half (over 24 px) or a quarter (over 96 px) of the size, which it cannot tell (plan H2)
  gl: { passes: [['1.0, 0.0'], ['0.0, 1.0']].map(([d]) => ({ code: `#include <blur>\nvec4 effect(vec2 uv) { return blur1d(uImage, uv, vec2(${d}), u_radius * uScale, uRes); }`, scale: (p: { radius: number }) => (p.radius > 96 ? 0.25 : p.radius > 24 ? 0.5 : 1) as 1 | 0.5 | 0.25 })) },
};

/** a place given in fractions of the layer's box (0, 0 its top left), in pixels of the picture */
/** a point folded into one wedge of `segments` round the origin, turned by `turn` (rad): a kaleidoscope */
const KALEIDO = `vec2 kaleido(vec2 p, float segments, float turn) {
  float seg = 6.28318531 / max(2.0, floor(segments + 0.5)), r = length(p), a = mod(atan(p.y, p.x) - turn, seg);
  if (a > seg * 0.5) a = seg - a;
  return r * vec2(cos(a + turn), sin(a + turn));
}`;

const BOX_POINT = `vec2 boxPoint(vec2 f) { return vec2(mix(uBox.x, uBox.z, f.x), mix(uBox.w, uBox.y, f.y)) * uRes; }`;
/** a place in the picture as fractions of the layer's box, its height the unit (x scaled by the box's shape) */
const BOX_PLACE = `vec2 boxPlace(vec2 uv) { vec2 s = (uBox.zw - uBox.xy) * uRes; return vec2((uv.x - uBox.x) / max(uBox.z - uBox.x, 1e-6) * (s.x / max(s.y, 1e-6)), (uBox.w - uv.y) / max(uBox.w - uBox.y, 1e-6)); }`;

// ── the layer styles (plan H3) ──

/**
 * A style read from the layer's distance field: a pass that seeds it, eleven jumps (256 px down to 1, then 2 and 1), then `final`,
 * which reads the field as uImage and the layer as uSource (`#include <jfa>`: jfaDistance, jfaBand)
 */
const fieldPasses = (final: string) => [
  { code: `#include <jfa>\nvec4 effect(vec2 uv) { return jfaSeed(uImage, uv); }` },
  // and two more jumps of 2 and 1 px, which mend the few places the first round got wrong (JFA+2)
  ...[256, 128, 64, 32, 16, 8, 4, 2, 1, 2, 1].map((s) => ({ code: `#include <jfa>\nvec4 effect(vec2 uv) { return jfaStep(uImage, uv, uRes, ${s.toFixed(1)}); }` })),
  { code: `#include <jfa>\n${final}` },
];
/** a straight colour uniform made premultiplied */
const PREMUL = `vec4 premul(vec4 c) { return vec4(c.rgb * c.a, c.a); }`;
/** the share of the way down the layer's box (0 its top, 1 its bottom) */
const DOWN = `float down(vec2 uv) { return clamp((uBox.w - uv.y) / max(uBox.w - uBox.y, 1e-6), 0.0, 1.0); }`;

export const outline: EffectType<{ width: number; position: 'outside' | 'inside' | 'center'; color: string; gradient: boolean; color2: string; width2: number; color3: string }> = {
  type: 'fx.outline', title: 'Outline', category: 'Styles', stage: 'layer',
  description: 'a line around the layer\'s shape, outside, inside or on its edge, in a colour or a gradient, and a second one',
  props: {
    width: { type: 'number', default: 6, min: 0, max: 200, step: 0.5, unit: 'px', label: 'Width' },
    position: { type: 'enum', default: 'outside', options: ['outside', 'inside', 'center'], label: 'Position', animatable: false },
    color: { type: 'color', default: '#FFFFFF', label: 'Colour' },
    gradient: { type: 'bool', default: false, label: 'Gradient', animatable: false, description: 'from the colour at the top of the layer to the second colour at its bottom' },
    color2: { type: 'color', default: '#2EC4B6', label: 'Second colour' },
    width2: { type: 'number', default: 0, min: 0, max: 200, step: 0.5, unit: 'px', label: 'Second line', description: 'another line around the first, 0 for none' },
    color3: { type: 'color', default: '#161B22', label: 'Second line\'s colour' },
  },
  canvas2d: { reach: (p, k) => Math.ceil((p.width + p.width2) * k) + 2 },
  gl: {
    passes: fieldPasses(`${PREMUL}
${DOWN}
vec4 effect(vec2 uv) {
  float d = jfaDistance(uImage, uSource, uv), w = u_width * uScale, w2 = u_width2 * uScale;
  int pos = int(u_position + 0.5);
  float lo = pos == 0 ? 0.0 : pos == 1 ? -w : -0.5 * w, hi = lo + w;
  vec4 src = texture(uSource, uv), line = premul(u_gradient > 0.5 ? mix(u_color, u_color2, down(uv)) : u_color) * jfaBand(d, lo, hi);
  vec4 second = premul(u_color3) * (w2 > 0.0 ? jfaBand(d, max(hi, 0.0), max(hi, 0.0) + w2) : 0.0);
  // a line outside goes under the layer; inside or on its edge, over it
  vec4 shape = pos == 0 ? src + line * (1.0 - src.a) : line + src * (1.0 - line.a);
  return shape + second * (1.0 - shape.a);
}`),
  },
};

export const innerGlow: EffectType<{ color: string; size: number; strength: number }> = {
  type: 'fx.innerGlow', title: 'Inner glow', category: 'Styles', stage: 'layer',
  description: 'a light along the inside of the layer\'s edge, fading inward',
  props: {
    color: { type: 'color', default: '#FFE9A8', label: 'Colour' },
    size: { type: 'number', default: 14, min: 0, max: 200, step: 0.5, unit: 'px', label: 'Size' },
    strength: { type: 'number', default: 0.8, min: 0, max: 1, step: 0.01, label: 'Strength' },
  },
  // a ring of the outside kept around it, where the field finds the edge
  canvas2d: { reach: () => 4 },
  gl: {
    passes: fieldPasses(`vec4 effect(vec2 uv) {
  vec4 src = texture(uSource, uv);
  float d = jfaDistance(uImage, uSource, uv), g = (1.0 - smoothstep(0.0, max(u_size * uScale, 1.0), -d)) * u_strength * u_color.a;
  return mix(src, vec4(u_color.rgb * src.a, src.a), g);
}`),
  },
};

export const innerShadow: EffectType<{ color: string; angle: number; distance: number; size: number }> = {
  type: 'fx.innerShadow', title: 'Inner shadow', category: 'Styles', stage: 'layer',
  description: 'a shadow inside the layer\'s edge, as if it were cut into the picture',
  props: {
    color: { type: 'color', default: 'rgba(0,0,0,0.65)', label: 'Colour' },
    angle: { type: 'number', default: 120, step: 1, unit: 'deg', label: 'Light angle', description: 'where the light comes from: 90 above, 0 the right' },
    distance: { type: 'number', default: 6, min: 0, step: 0.5, unit: 'px', label: 'Distance' },
    size: { type: 'number', default: 10, min: 0, step: 0.5, unit: 'px', label: 'Size' },
  },
  // a ring of the outside kept around it, where the field finds the edge
  canvas2d: { reach: () => 4 },
  gl: {
    passes: fieldPasses(`vec4 effect(vec2 uv) {
  vec4 src = texture(uSource, uv);
  // the edge seen from a little toward the light: the inside near it falls in shadow
  vec2 off = vec2(cos(radians(u_angle)), sin(radians(u_angle))) * u_distance * uScale / uRes;
  float d = jfaDistance(uImage, uSource, uv + off), s = smoothstep(-max(u_size * uScale, 1.0), 1.0, d) * u_color.a;
  return mix(src, vec4(u_color.rgb * src.a, src.a), s);
}`),
  },
};

export const bevel: EffectType<{ size: number; angle: number; depth: number; highlight: string; shadow: string }> = {
  type: 'fx.bevel', title: 'Bevel', category: 'Styles', stage: 'layer',
  description: 'the layer\'s edges raised and lit from one side, as embossed metal or a button',
  props: {
    size: { type: 'number', default: 10, min: 0, max: 120, step: 0.5, unit: 'px', label: 'Size' },
    angle: { type: 'number', default: 120, step: 1, unit: 'deg', label: 'Light angle', description: 'where the light comes from: 90 above, 0 the right' },
    depth: { type: 'number', default: 1, min: 0, max: 4, step: 0.05, label: 'Depth' },
    highlight: { type: 'color', default: 'rgba(255,255,255,0.7)', label: 'Highlight' },
    shadow: { type: 'color', default: 'rgba(0,0,0,0.55)', label: 'Shadow' },
  },
  // a ring of the outside kept around it, where the field finds the edge
  canvas2d: { reach: () => 4 },
  gl: {
    passes: fieldPasses(`float height(vec2 uv) { float h = clamp(-jfaDistance(uImage, uSource, uv) / max(u_size * uScale, 1.0), 0.0, 1.0); return sin(h * 1.5707963); }
vec4 effect(vec2 uv) {
  vec4 src = texture(uSource, uv);
  if (src.a <= 0.0) return src;
  vec2 px = 1.0 / uRes;
  vec2 g = vec2(height(uv + vec2(px.x, 0.0)) - height(uv - vec2(px.x, 0.0)), height(uv + vec2(0.0, px.y)) - height(uv - vec2(0.0, px.y))) * 0.5;
  vec3 n = normalize(vec3(-g * u_depth * max(u_size * uScale, 1.0), 1.0)), l = normalize(vec3(cos(radians(u_angle)), sin(radians(u_angle)), 1.0));
  float lit = dot(n, l) - l.z;
  vec4 out1 = mix(src, vec4(u_highlight.rgb * src.a, src.a), clamp(lit * 2.0, 0.0, 1.0) * u_highlight.a);
  return mix(out1, vec4(u_shadow.rgb * src.a, src.a), clamp(-lit * 2.0, 0.0, 1.0) * u_shadow.a);
}`),
  },
};

export const sticker: EffectType<{ width: number; color: string; shadow: number; fold: number }> = {
  type: 'fx.sticker', title: 'Sticker', category: 'Styles', stage: 'layer',
  description: 'the layer cut out as a sticker: a white border, a soft shadow and, if you like, a corner peeling',
  props: {
    width: { type: 'number', default: 12, min: 0, max: 80, step: 0.5, unit: 'px', label: 'Border' },
    color: { type: 'color', default: '#FFFFFF', label: 'Border colour' },
    shadow: { type: 'number', default: 0.35, min: 0, max: 1, step: 0.01, label: 'Shadow' },
    fold: { type: 'number', default: 0, min: 0, max: 0.6, step: 0.01, label: 'Peel', description: 'how much of the bottom right corner peels back' },
  },
  added: { fold: 0.18 },
  canvas2d: { reach: (p, k) => Math.ceil((p.width + 24) * k) + 2 },
  gl: {
    passes: fieldPasses(`${PREMUL}
// the sticker at a place: the layer and its border (premultiplied)
vec4 cut(vec2 q) {
  float d = jfaDistance(uImage, uSource, q), w = u_width * uScale;
  vec4 src = texture(uSource, q), border = premul(u_color) * clamp(w - d + 0.5, 0.0, 1.0);
  return src + border * (1.0 - src.a);
}
// the place as shares of the layer's box, x right and y down
vec2 inBox(vec2 q) { return vec2((q.x - uBox.x) / max(uBox.z - uBox.x, 1e-6), (uBox.w - q.y) / max(uBox.w - uBox.y, 1e-6)); }
vec2 fromBox(vec2 b) { return vec2(mix(uBox.x, uBox.z, b.x), mix(uBox.w, uBox.y, b.y)); }
vec4 effect(vec2 uv) {
  vec2 b = inBox(uv);
  float line = 2.0 - u_fold * 2.0;
  // past the fold line the corner is gone: peeled back over the sticker
  vec4 me = u_fold > 0.0 && b.x + b.y > line ? vec4(0.0) : cut(uv);
  // the soft shadow it casts, a little down
  vec2 off = vec2(0.0, 6.0) * uScale / uRes;
  float sd = jfaDistance(uImage, uSource, uv + off) - u_width * uScale;
  vec4 sh = vec4(0.0, 0.0, 0.0, 1.0) * (1.0 - smoothstep(-2.0, 10.0 * uScale, sd)) * u_shadow;
  vec4 outv = me + sh * (1.0 - me.a);
  // the flap: the corner mirrored across the fold line, its back pale and shaded toward the crease
  if (u_fold > 0.0 && b.x + b.y <= line) {
    vec2 m = vec2(line - b.y, line - b.x);
    vec4 back = cut(fromBox(m));
    float t = clamp((line - (b.x + b.y)) / max(u_fold, 1e-3), 0.0, 1.0);
    vec4 flap = vec4(vec3(0.93 - 0.18 * t), 1.0) * back.a;
    outv = flap + outv * (1.0 - flap.a);
  }
  return outv;
}`),
  },
};

/** a direction the way a shadow falls on screen, in the picture's uv (y up): 0 to the right, 90 down */
const FALL = `vec2 fall(float deg) { return vec2(cos(radians(deg)), -sin(radians(deg))); }`;

export const gradientOverlay: EffectType<{ kind: 'linear' | 'radial'; from: string; to: string; angle: number; opacity: number; mode: 'normal' | 'multiply' | 'screen' | 'overlay' }> = {
  type: 'fx.gradientOverlay', title: 'Gradient overlay', category: 'Styles', stage: 'layer',
  description: 'a gradient laid over the layer\'s shape, across or from its middle',
  props: {
    kind: { type: 'enum', default: 'linear', options: ['linear', 'radial'], label: 'Kind', animatable: false },
    from: { type: 'color', default: '#FFC857', label: 'From' },
    to: { type: 'color', default: '#FF4F79', label: 'To' },
    angle: { type: 'number', default: 90, step: 1, unit: 'deg', label: 'Angle', description: 'which way it runs, 90 from top to bottom' },
    opacity: { type: 'number', default: 0.85, min: 0, max: 1, step: 0.01, label: 'Opacity' },
    mode: { type: 'enum', default: 'normal', options: ['normal', 'multiply', 'screen', 'overlay'], label: 'Blend', animatable: false },
  },
  canvas2d: { reach: () => 0 },
  gl: {
    code: `${BOX_PLACE}
vec4 effect(vec2 uv) {
  vec4 src = texture(uSource, uv);
  if (src.a <= 0.0) return src;
  vec2 s = (uBox.zw - uBox.xy) * uRes, r = boxPlace(uv), mid = vec2(0.5 * s.x / max(s.y, 1e-6), 0.5);
  float t;
  if (u_kind < 0.5) {
    vec2 d = vec2(cos(radians(u_angle)), sin(radians(u_angle))), half_ = vec2(mid.x, 0.5);
    t = clamp(0.5 + dot(r - mid, d) / max(dot(abs(d), half_) * 2.0, 1e-6), 0.0, 1.0);
  } else t = clamp(length(r - mid) / max(length(mid), 1e-6), 0.0, 1.0);
  vec4 g = mix(u_from, u_to, t);
  vec3 base = src.rgb / src.a, c = g.rgb;
  int m = int(u_mode + 0.5);
  vec3 blended = m == 1 ? base * c : m == 2 ? 1.0 - (1.0 - base) * (1.0 - c) : m == 3 ? mix(2.0 * base * c, 1.0 - 2.0 * (1.0 - base) * (1.0 - c), step(0.5, base)) : c;
  return vec4(mix(base, blended, g.a * u_opacity) * src.a, src.a);
}`,
  },
};

export const longShadow: EffectType<{ angle: number; length: number; color: string; fade: number }> = {
  type: 'fx.longShadow', title: 'Long shadow', category: 'Styles', stage: 'layer',
  description: 'a flat shadow running far from the shape at an angle, the flat design look',
  props: {
    angle: { type: 'number', default: 45, step: 1, unit: 'deg', label: 'Angle', description: 'where the shadow runs: 0 to the right, 90 down' },
    length: { type: 'number', default: 140, min: 0, max: 1200, step: 1, unit: 'px', label: 'Length' },
    color: { type: 'color', default: 'rgba(0,0,0,0.35)', label: 'Colour' },
    fade: { type: 'number', default: 1, min: 0, max: 1, step: 0.01, label: 'Fade', description: 'how much it fades toward its end' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(p.length * k) + 2 },
  gl: {
    code: `${FALL}
vec4 effect(vec2 uv) {
  vec4 src = texture(uSource, uv);
  float len = u_length * uScale;
  vec2 d = fall(u_angle) * len / uRes;
  // the nearest place of the shape behind this one along the shadow's way
  float hit = -1.0;
  for (int i = 1; i <= 128; i++) { float f = float(i) / 128.0; vec2 q = uv - d * f; if (all(greaterThanEqual(q, vec2(0.0))) && all(lessThanEqual(q, vec2(1.0))) && texture(uSource, q).a >= 0.5) { hit = f; break; } }
  vec4 sh = hit < 0.0 ? vec4(0.0) : vec4(u_color.rgb, 1.0) * u_color.a * (1.0 - u_fade * hit);
  return src + sh * (1.0 - src.a);
}`,
  },
};

export const extrude: EffectType<{ depth: number; angle: number; color: string; color2: string }> = {
  type: 'fx.extrude', title: 'Extrude', category: 'Styles', stage: 'layer',
  description: 'the shape given thickness, its sides drawn back at an angle: block letters, a 3D logo',
  props: {
    depth: { type: 'number', default: 28, min: 0, max: 400, step: 1, unit: 'px', label: 'Depth' },
    angle: { type: 'number', default: 45, step: 1, unit: 'deg', label: 'Angle', description: 'where the sides run: 0 to the right, 90 down' },
    color: { type: 'color', default: '#2A2F3A', label: 'Side colour' },
    color2: { type: 'color', default: '#0E1015', label: 'Far colour', description: 'the sides\' colour at their far end' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(p.depth * k) + 2 },
  gl: {
    code: `${FALL}
vec4 effect(vec2 uv) {
  vec4 src = texture(uSource, uv);
  float depth = u_depth * uScale, n = clamp(ceil(depth), 1.0, 400.0);
  vec2 d = fall(u_angle) / uRes;
  float hit = -1.0;
  for (int i = 1; i <= 400; i++) { if (float(i) > n) break; vec2 q = uv - d * depth * float(i) / n; if (all(greaterThanEqual(q, vec2(0.0))) && all(lessThanEqual(q, vec2(1.0))) && texture(uSource, q).a >= 0.5) { hit = float(i) / n; break; } }
  if (hit < 0.0) return src;
  vec4 c = mix(u_color, u_color2, hit), side = vec4(c.rgb * c.a, c.a);
  return src + side * (1.0 - src.a);
}`,
  },
};

export const reflection: EffectType<{ height: number; opacity: number; gap: number }> = {
  type: 'fx.reflection', title: 'Reflection', category: 'Styles', stage: 'layer',
  description: 'the layer mirrored under itself, fading away, as on a glossy floor',
  props: {
    height: { type: 'number', default: 0.5, min: 0, max: 1, step: 0.01, label: 'Height', description: 'of the layer\'s height' },
    opacity: { type: 'number', default: 0.45, min: 0, max: 1, step: 0.01, label: 'Opacity', description: 'at its start, by the layer' },
    gap: { type: 'number', default: 4, min: 0, step: 0.5, unit: 'px', label: 'Gap' },
  },
  // it falls below the layer's box, by as much as the layer is high
  canvas2d: { reach: () => Infinity },
  gl: {
    code: `vec4 effect(vec2 uv) {
  vec4 src = texture(uSource, uv);
  float bottom = uBox.y, h = uBox.w - uBox.y, gap = u_gap * uScale / uRes.y;
  // below the layer: the row as far above its bottom as this one is below its gap
  float below = bottom - gap - uv.y;
  if (below <= 0.0 || below > h * u_height) return src;
  vec2 q = vec2(uv.x, bottom + below);
  vec4 m = texture(uSource, q) * u_opacity * (1.0 - below / max(h * u_height, 1e-6));
  return src + m * (1.0 - src.a);
}`,
  },
};

// ── the blurs (plan H2): each a GLSL pass or two, its sizes in composition pixels ──

export const blurDirectional: EffectType<{ angle: number; length: number }> = {
  type: 'fx.blurDirectional', title: 'Directional blur', category: 'Blur', stage: 'layer',
  description: 'smeared along one direction, as a fast pan or a moving subject',
  props: {
    angle: { type: 'number', default: 0, step: 1, unit: 'deg', label: 'Angle', description: '0 across, 90 up and down' },
    length: { type: 'number', default: 40, min: 0, step: 1, unit: 'px', label: 'Length' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(Math.abs(p.length) * k / 2) + 2 },
  gl: {
    code: `#include <blur>
vec4 effect(vec2 uv) {
  float len = u_length * uScale;
  if (len < 0.5) return texture(uImage, uv);
  vec2 d = vec2(cos(radians(u_angle)), sin(radians(u_angle))) * len / uRes;
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 48; i++) { vec2 q = uv + d * (float(i) / 47.0 - 0.5); if (insideUv(q)) sum += texture(uImage, q); }
  return sum / 48.0;
}`,
  },
};

export const blurRadial: EffectType<{ center: [number, number]; angle: number }> = {
  type: 'fx.blurRadial', title: 'Spin blur', category: 'Blur', stage: 'layer',
  description: 'turned around a centre, as a wheel or a spinning logo',
  props: {
    center: { type: 'vec2', default: [0.5, 0.5], step: 0.01, label: 'Centre', description: 'in the layer\'s box: 0, 0 its top left, 1, 1 its bottom right' },
    angle: { type: 'number', default: 12, min: 0, max: 360, step: 0.5, unit: 'deg', label: 'Angle', description: 'how far the picture turns while the shutter is open' },
  },
  gl: {
    code: `#include <blur>
${BOX_POINT}
vec4 effect(vec2 uv) {
  vec2 c = boxPoint(u_center), p = uv * uRes - c;
  if (u_angle <= 0.0) return texture(uImage, uv);
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 64; i++) {
    float a = radians(u_angle) * (float(i) / 63.0 - 0.5), s = sin(a), co = cos(a);
    vec2 q = (c + vec2(co * p.x - s * p.y, s * p.x + co * p.y)) / uRes;
    if (insideUv(q)) sum += texture(uImage, q);
  }
  return sum / 64.0;
}`,
  },
};

export const blurZoom: EffectType<{ center: [number, number]; strength: number }> = {
  type: 'fx.blurZoom', title: 'Zoom blur', category: 'Blur', stage: 'layer',
  description: 'streaked toward a centre, as a rush forward',
  props: {
    center: { type: 'vec2', default: [0.5, 0.5], step: 0.01, label: 'Centre', description: 'in the layer\'s box: 0, 0 its top left, 1, 1 its bottom right' },
    strength: { type: 'number', default: 0.2, min: 0, max: 1, step: 0.01, label: 'Strength', description: 'how far toward the centre the streaks reach' },
  },
  gl: {
    code: `#include <blur>
${BOX_POINT}
vec4 effect(vec2 uv) {
  vec2 c = boxPoint(u_center), p = uv * uRes - c;
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 48; i++) { vec2 q = (c + p * (1.0 - u_strength * float(i) / 47.0)) / uRes; if (insideUv(q)) sum += texture(uImage, q); }
  return sum / 48.0;
}`,
  },
};

/** the share of the blur a tilt-shift gives a place of the picture: none in its sharp band, all past its fade */
const TILT = `${BOX_PLACE}
float tiltAmount(vec2 uv) {
  vec2 r = boxPlace(uv), s = (uBox.zw - uBox.xy) * uRes;
  float a = radians(u_angle), d = dot(r - vec2(0.5 * s.x / max(s.y, 1e-6), u_position), vec2(sin(a), cos(a)));
  return smoothstep(u_width * 0.5, u_width * 0.5 + max(u_fade, 1e-3), abs(d));
}`;

export const tiltShift: EffectType<{ position: number; angle: number; width: number; fade: number; radius: number }> = {
  type: 'fx.tiltShift', title: 'Tilt-shift', category: 'Blur', stage: 'layer',
  description: 'a sharp band, the rest blurred: a town seen as a model',
  props: {
    position: { type: 'number', default: 0.55, min: 0, max: 1, step: 0.01, label: 'Position', description: 'where the sharp band runs, from the top of the layer (0) to its bottom (1)' },
    angle: { type: 'number', default: 0, min: -90, max: 90, step: 1, unit: 'deg', label: 'Angle' },
    width: { type: 'number', default: 0.2, min: 0, max: 1, step: 0.01, label: 'Sharp width', description: 'of the layer\'s height' },
    fade: { type: 'number', default: 0.25, min: 0, max: 1, step: 0.01, label: 'Fade', description: 'from sharp to blurred, of the layer\'s height' },
    radius: { type: 'number', default: 14, min: 0, step: 0.5, unit: 'px', label: 'Blur' },
  },
  canvas2d: { reach: (p, k) => reachOf(p.radius * k) },
  gl: { passes: [['1.0, 0.0'], ['0.0, 1.0']].map(([d]) => ({ code: `#include <blur>\n${TILT}\nvec4 effect(vec2 uv) { return blur1d(uImage, uv, vec2(${d}), u_radius * uScale * tiltAmount(uv), uRes); }` })) },
};

export const blurVariable: EffectType<{ map: string | null; from: [number, number]; to: [number, number]; radius: number }> = {
  type: 'fx.blurVariable', title: 'Variable blur', category: 'Blur', stage: 'layer',
  description: 'blurred more where a grey picture is light, or along a gradient across the layer',
  props: {
    map: { type: 'layer', default: null, nullable: true, label: 'Where', animatable: false, format: 'picture', description: 'a grey picture, usually hidden: white blurs fully, black stays sharp; without it, the gradient' },
    from: { type: 'vec2', default: [0.5, 0.35], step: 0.01, label: 'Sharp at', description: 'where the gradient starts, in the layer\'s box' },
    to: { type: 'vec2', default: [0.5, 1], step: 0.01, label: 'Blurred at', description: 'where it ends, in the layer\'s box' },
    radius: { type: 'number', default: 16, min: 0, step: 0.5, unit: 'px', label: 'Blur' },
  },
  canvas2d: { reach: (p, k) => reachOf(p.radius * k) },
  gl: {
    passes: [['1.0, 0.0'], ['0.0, 1.0']].map(([d]) => ({ code: `#include <blur>
float amount(vec2 uv) {
  if (u_map_set > 0.5) { vec4 m = texture(u_map, uv); return m.a > 0.0 ? dot(m.rgb / m.a, vec3(0.2126, 0.7152, 0.0722)) : 0.0; }
  vec2 b = vec2((uv.x - uBox.x) / max(uBox.z - uBox.x, 1e-6), (uBox.w - uv.y) / max(uBox.w - uBox.y, 1e-6)), g = u_to - u_from;
  return clamp(dot(b - u_from, g) / max(dot(g, g), 1e-6), 0.0, 1.0);
}
vec4 effect(vec2 uv) { return blur1d(uImage, uv, vec2(${d}), u_radius * uScale * amount(uv), uRes); }` })),
  },
};

export const bokeh: EffectType<{ radius: number; blades: number; highlights: number }> = {
  type: 'fx.bokeh', title: 'Lens blur', category: 'Blur', stage: 'layer',
  description: 'out of focus as a lens blurs: the bright points open into discs, or the shape of the iris',
  props: {
    radius: { type: 'number', default: 10, min: 0, max: 80, step: 0.5, unit: 'px', label: 'Radius' },
    blades: { type: 'number', default: 0, min: 0, max: 9, step: 1, label: 'Blades', description: '0 round, 5 to 9 the iris\'s sides' },
    highlights: { type: 'number', default: 1, min: 0, max: 4, step: 0.05, label: 'Highlights', description: 'how much the bright points outshine the rest' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(p.radius * k) + 2 },
  gl: {
    passes: [
      // the picture first averaged down (a quarter of its size for a wide blur): each point read then stands for
      // the pixels around it, so a small bright point is not missed
      { code: `vec4 effect(vec2 uv) {
  vec2 t = 0.25 / uRes; vec4 sum = vec4(0.0);
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) sum += texture(uImage, uv + (vec2(float(x), float(y)) - 1.5) * t);
  return sum / 16.0;
}`, scale: (p: { radius: number }) => (p.radius > 12 ? 0.25 : p.radius > 6 ? 0.5 : 1) as 1 | 0.5 | 0.25 },
      { code: `#include <blur>
vec4 effect(vec2 uv) {
  float r = u_radius * uScale;
  if (r < 0.5) return texture(uImage, uv);
  vec4 sum = vec4(0.0); float total = 0.0;
  for (int i = 0; i < 96; i++) {
    // points spread evenly over a disc (golden angle), pulled in to the iris's sides when it has blades
    float f = (float(i) + 0.5) / 96.0, phi = float(i) * 2.39996323, rr = sqrt(f);
    if (u_blades >= 3.0) { float n = floor(u_blades + 0.5), seg = 6.2831853 / n; rr *= cos(3.14159265 / n) / cos(mod(phi, seg) - seg * 0.5); }
    vec2 q = uv + vec2(cos(phi), sin(phi)) * rr * r / uRes;
    vec4 c = insideUv(q) ? texture(uImage, q) : vec4(0.0);
    float l = c.a > 0.0 ? dot(c.rgb / c.a, vec3(0.2126, 0.7152, 0.0722)) : 0.0, w = 1.0 + u_highlights * 12.0 * pow(l, 5.0);
    sum += c * w; total += w;
  }
  return sum / total;
}` },
    ],
  },
};

/**
 * Frosted or liquid glass (plan H4): what is already drawn under the layer, blurred, lightened, saturated and
 * bent toward its middle near the rim, seen through the layer's shape, the layer itself laid over it.
 */
export const backdrop: EffectType<{ fill: number; blur: number; lighten: number; saturation: number; refraction: number; noise: number; rim: number; under: string | null }> = {
  type: 'fx.backdrop', title: 'Glass', category: 'Styles', stage: 'layer',
  description: 'what is under the layer seen through its shape, blurred like frosted glass, bent at the rim like liquid glass',
  props: {
    fill: { type: 'number', default: 0.2, min: 0, max: 1, step: 0.01, label: 'Fill', description: 'how much of the layer itself shows over the glass; the glass fills its whole shape' },
    blur: { type: 'number', default: 18, min: 0, max: 80, step: 0.5, unit: 'px', label: 'Blur' },
    lighten: { type: 'number', default: 0.12, min: -1, max: 1, step: 0.01, label: 'Lighten', description: 'below 0 darkens' },
    saturation: { type: 'number', default: 1.3, min: 0, max: 3, step: 0.05, label: 'Saturation' },
    refraction: { type: 'number', default: 0, min: 0, max: 60, step: 0.5, unit: 'px', label: 'Refraction', description: 'how far the picture bends at the rim: 0 frosted glass, more liquid glass' },
    noise: { type: 'number', default: 0, min: 0, max: 1, step: 0.01, label: 'Noise' },
    rim: { type: 'number', default: 0.3, min: 0, max: 1, step: 0.01, label: 'Rim', description: 'a light line along the edge' },
    under: { type: 'layer', default: null, nullable: true, label: 'Under', animatable: false, hidden: true, reads: 'under' },
  },
  canvas2d: { reach: () => 2 },
  gl: {
    passes: [
      // what is under, averaged down for a wide blur (each point read stands for the pixels around it)
      { code: `vec4 effect(vec2 uv) {
  if (u_under_set < 0.5) return vec4(0.0);
  vec2 t = 0.25 / uRes; vec4 sum = vec4(0.0);
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) sum += texture(u_under, uv + (vec2(float(x), float(y)) - 1.5) * t);
  return sum / 16.0;
}`, scale: (p: { blur: number }) => (p.blur > 16 ? 0.25 : p.blur > 6 ? 0.5 : 1) as 1 | 0.5 | 0.25 },
      { code: `#include <blur>
vec4 effect(vec2 uv) {
  float r = u_blur * uScale;
  if (r < 0.5) return texture(uImage, uv);
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 64; i++) {
    float f = (float(i) + 0.5) / 64.0, phi = float(i) * 2.39996323;
    sum += texture(uImage, clamp(uv + vec2(cos(phi), sin(phi)) * sqrt(f) * r / uRes, vec2(0.0), vec2(1.0)));
  }
  return sum / 64.0;
}`, scale: (p: { blur: number }) => (p.blur > 16 ? 0.25 : p.blur > 6 ? 0.5 : 1) as 1 | 0.5 | 0.25 },
      { code: `#include <blur>
#include <noise>
float cover(vec2 q) { return insideUv(q) ? clamp(texture(uSource, q).a * 12.0, 0.0, 1.0) : 0.0; }
vec4 effect(vec2 uv) {
  vec4 L = texture(uSource, uv) * u_fill;
  float c = cover(uv);
  if (c <= 0.0) return L;
  // which way the rim is and how near: the shape missing around the point, read on a ring
  float ring = max(u_refraction, 6.0) * uScale;
  vec2 n = vec2(0.0);
  for (int i = 0; i < 16; i++) { float a = float(i) * 0.39269908; vec2 d = vec2(cos(a), sin(a)); n += d * (1.0 - cover(uv + d * ring / uRes)); }
  n /= 8.0;
  vec2 q = uv - n * u_refraction * uScale / uRes;
  vec4 b = texture(uImage, clamp(q, vec2(0.0), vec2(1.0)));
  vec3 rgb = b.a > 0.0 ? b.rgb / b.a : vec3(0.0);
  float y = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  rgb = mix(vec3(y), rgb, u_saturation);
  rgb = u_lighten >= 0.0 ? mix(rgb, vec3(1.0), u_lighten) : rgb * (1.0 + u_lighten);
  rgb += (hash12(gl_FragCoord.xy + uSeed * 17.0) - 0.5) * u_noise * 0.2;
  vec4 glass = mix(vec4(clamp(rgb, 0.0, 1.0) * b.a, b.a), vec4(1.0), clamp(length(n) * u_rim, 0.0, 1.0)) * c;
  return L + glass * (1.0 - L.a);
}` },
    ],
  },
};

/** the colours near a pixel averaged by how close and how alike they are (u_radius px, u_threshold): edges kept */
const BILATERAL = `vec4 effect(vec2 uv) {
  vec4 c = texture(uImage, uv);
  float r = u_radius * uScale;
  if (r < 0.5 || c.a <= 0.0) return c;
  vec3 base = c.rgb / c.a; vec4 sum = vec4(0.0); float total = 0.0;
  for (int y = -4; y <= 4; y++) for (int x = -4; x <= 4; x++) {
    vec2 o = vec2(float(x), float(y)) * r / 4.0;
    vec4 s = texture(uImage, uv + o / uRes);
    vec3 d = s.a > 0.0 ? s.rgb / s.a - base : vec3(1.0);
    float w = exp(-dot(o, o) / (0.5 * r * r)) * exp(-dot(d, d) / (2.0 * u_threshold * u_threshold));
    sum += s * w; total += w;
  }
  return sum / total;
}`;

export const surfaceBlur: EffectType<{ radius: number; threshold: number }> = {
  type: 'fx.surfaceBlur', title: 'Surface blur', category: 'Blur', stage: 'layer',
  description: 'smoothed where it is even, its edges kept: skin, a sky, grain taken out',
  props: {
    radius: { type: 'number', default: 8, min: 0, max: 40, step: 0.5, unit: 'px', label: 'Radius' },
    threshold: { type: 'number', default: 0.12, min: 0.01, max: 1, step: 0.01, label: 'Threshold', description: 'how different a colour may be and still be smoothed with its neighbours' },
  },
  canvas2d: { reach: () => 0 },
  gl: { code: BILATERAL },
};

/** Sharpness and detail (plan H5) */
/**
 * Deinterlacing (plan N12.2): a frame woven of two fields filmed a moment apart, its comb blended away. Each line
 * mixed with the lines around it (half itself, a quarter each), `lines` the height on screen of a line of the file.
 */
export const deinterlace: EffectType<{ lines: number }> = {
  type: 'fx.deinterlace', title: 'Deinterlace', category: 'Finishing', stage: 'layer',
  description: 'the zigzag lines of interlaced video (a camcorder, a broadcast) blended away',
  props: {
    lines: { type: 'number', default: 1, min: 0.25, max: 8, step: 0.05, unit: 'px', label: 'Line height', animatable: false, description: 'the height on screen of a line of the file (1 when it is shown at its size)' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(p.lines * k) + 1 },
  gl: {
    code: `vec4 effect(vec2 uv) {
  vec2 d = vec2(0.0, max(u_lines * uScale, 0.25) / uRes.y);
  return texture(uImage, uv) * 0.5 + (texture(uImage, uv - d) + texture(uImage, uv + d)) * 0.25;
}`,
  },
};

export const sharpen: EffectType<{ amount: number; radius: number; threshold: number }> = {
  type: 'fx.sharpen', title: 'Sharpen', category: 'Finishing', stage: 'layer',
  description: 'the edges made crisper (unsharp mask): the picture minus its blur, added back',
  props: {
    amount: { type: 'number', default: 1, min: 0, max: 4, step: 0.05, label: 'Amount' },
    radius: { type: 'number', default: 1.5, min: 0.3, max: 12, step: 0.1, unit: 'px', label: 'Radius' },
    threshold: { type: 'number', default: 0, min: 0, max: 0.5, step: 0.01, label: 'Threshold', description: 'differences smaller than this stay as they are: grain and skin are not sharpened' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(p.radius * 3 * k) },
  gl: {
    passes: [
      ...[['1.0, 0.0'], ['0.0, 1.0']].map(([d]) => ({ code: `#include <blur>\nvec4 effect(vec2 uv) { return blur1d(uImage, uv, vec2(${d}), u_radius * uScale, uRes); }` })),
      { code: `vec4 effect(vec2 uv) {
  vec4 o = texture(uSource, uv), b = texture(uImage, uv);
  if (o.a <= 0.0) return o;
  vec3 c = o.rgb / o.a, bl = b.a > 0.0 ? b.rgb / b.a : c, d = c - bl;
  float m = smoothstep(u_threshold, u_threshold + 0.02, abs(dot(d, vec3(0.2126, 0.7152, 0.0722))));
  return vec4(clamp(c + d * u_amount * (u_threshold > 0.0 ? m : 1.0), 0.0, 1.0) * o.a, o.a);
}` },
    ],
  },
};

export const denoise: EffectType<{ radius: number; threshold: number }> = {
  type: 'fx.denoise', title: 'Denoise', category: 'Finishing', stage: 'layer',
  description: 'the grain and noise of a video taken out, each picture alone, its edges kept',
  props: {
    radius: { type: 'number', default: 3, min: 0, max: 12, step: 0.5, unit: 'px', label: 'Radius' },
    threshold: { type: 'number', default: 0.08, min: 0.01, max: 0.5, step: 0.01, label: 'Strength', description: 'how strong a noise is smoothed away; more also softens fine detail' },
  },
  canvas2d: { reach: () => 0 },
  gl: { code: BILATERAL },
};

/**
 * How strongly the light changes at a point (Sobel), on uImage. The taps sit two composition pixels apart (a
 * fraction of a pixel in a smaller render, read between pixels): lines soft enough across to keep their width
 * and weight at any render size.
 */
const SOBEL = `float lumAt(vec2 q) { vec4 c = texture(uImage, q); return dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)); }
float sobel(vec2 uv) {
  vec2 t = 2.0 * uScale / uRes;
  float tl = lumAt(uv + vec2(-t.x, t.y)), tc = lumAt(uv + vec2(0.0, t.y)), tr = lumAt(uv + t);
  float ml = lumAt(uv - vec2(t.x, 0.0)), mr = lumAt(uv + vec2(t.x, 0.0));
  float bl = lumAt(uv - t), bc = lumAt(uv - vec2(0.0, t.y)), br = lumAt(uv + vec2(t.x, -t.y));
  float gx = tr + 2.0 * mr + br - tl - 2.0 * ml - bl, gy = tl + 2.0 * tc + tr - bl - 2.0 * bc - br;
  return length(vec2(gx, gy));
}`;

export const edges: EffectType<{ strength: number; mode: string }> = {
  type: 'fx.edges', title: 'Find edges', category: 'Finishing', stage: 'layer',
  description: 'the outlines of what is in the picture, as lines',
  props: {
    strength: { type: 'number', default: 1.5, min: 0, max: 6, step: 0.05, label: 'Strength' },
    mode: { type: 'enum', default: 'lines', options: ['lines', 'colour', 'ink'], label: 'Look', description: 'light lines on black, the lines in their colours, or dark lines over the picture' },
  },
  canvas2d: { reach: () => 2 },
  gl: {
    code: `${SOBEL}
vec4 effect(vec2 uv) {
  float e = clamp(sobel(uv) * u_strength * 0.5, 0.0, 1.0);
  vec4 c = texture(uImage, uv);
  vec3 rgb = c.a > 0.0 ? c.rgb / c.a : vec3(0.0);
  if (u_mode < 0.5) return vec4(vec3(e), 1.0) * max(c.a, e);
  if (u_mode < 1.5) return vec4(rgb * e, e) * c.a;
  return vec4(rgb * (1.0 - e), 1.0) * c.a;
}`,
  },
};

export const emboss: EffectType<{ angle: number; height: number; mode: string }> = {
  type: 'fx.emboss', title: 'Emboss', category: 'Finishing', stage: 'layer',
  description: 'the picture pressed into a sheet: its edges raised, lit from one side',
  props: {
    angle: { type: 'number', default: 135, min: -180, max: 180, step: 1, unit: 'deg', label: 'Light angle', description: 'where the light comes from: 0 the right, 90 below, 135 the top left' },
    height: { type: 'number', default: 2, min: 0, max: 10, step: 0.1, unit: 'px', label: 'Height' },
    mode: { type: 'enum', default: 'grey', options: ['grey', 'colour'], label: 'Look', description: 'a grey relief, or the picture\'s colours over it' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(p.height * k) + 1 },
  gl: {
    code: `vec4 effect(vec2 uv) {
  vec4 c = texture(uImage, uv);
  float a = radians(u_angle);
  vec2 d = vec2(cos(a), -sin(a)) * max(u_height * uScale, 0.5) / uRes;
  vec4 f = texture(uImage, uv + d), b = texture(uImage, uv - d);
  float l = dot(f.rgb - b.rgb, vec3(0.2126, 0.7152, 0.0722)) + (f.a - b.a) * 0.5;
  float g = clamp(0.5 + l * 2.0, 0.0, 1.0);
  float alpha = max(c.a, max(f.a, b.a));
  vec3 rgb = c.a > 0.0 ? c.rgb / c.a : vec3(0.5);
  vec3 o = u_mode < 0.5 ? vec3(g) : clamp(rgb + (g - 0.5) * 1.2, 0.0, 1.0);
  return vec4(o, 1.0) * alpha;
}`,
  },
};

/** Stylisation (plan H6.1) */
const LUMA = 'vec3(0.2126, 0.7152, 0.0722)';

export const pixelate: EffectType<{ size: number; shape: string }> = {
  type: 'fx.pixelate', title: 'Pixelate', category: 'Stylize', stage: 'layer',
  description: 'the picture in cells of one colour each: squares, hexagons or triangles',
  props: {
    size: { type: 'number', default: 12, min: 2, max: 120, step: 1, unit: 'px', label: 'Size' },
    shape: { type: 'enum', default: 'square', options: ['square', 'hexagon', 'triangle'], label: 'Shape' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(p.size * k) },
  gl: {
    code: `vec2 cellOf(vec2 p, float s) {
  if (u_shape < 0.5) return (floor(p / s) + 0.5) * s;
  if (u_shape < 1.5) {
    // the nearer of the two hexagon grids' centres
    vec2 r = vec2(1.0, 1.7320508) * s, h = r * 0.5;
    vec2 a = mod(p, r) - h, b = mod(p - h, r) - h;
    return dot(a, a) < dot(b, b) ? p - a : p - b;
  }
  // a square halved along its diagonal: the triangle the point is in, by its middle
  vec2 o = floor(p / s) * s, f = (p - o) / s;
  return o + (f.x > f.y ? vec2(2.0, 1.0) : vec2(1.0, 2.0)) / 3.0 * s;
}
vec4 effect(vec2 uv) {
  float s = max(u_size * uScale, 1.0);
  vec2 c = cellOf(uv * uRes, s);
  // a few points about the cell's middle: one colour that does not flicker as the picture moves under it
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 4; i++) { vec2 o = vec2(i == 0 || i == 3 ? -0.2 : 0.2, i < 2 ? -0.2 : 0.2) * s; sum += texture(uImage, clamp((c + o) / uRes, vec2(0.0), vec2(1.0))); }
  return sum * 0.25;
}`,
  },
};

export const posterize: EffectType<{ levels: number }> = {
  type: 'fx.posterize', title: 'Posterize', category: 'Stylize', stage: 'layer',
  description: 'each colour channel cut to a few levels: flat areas of colour, as a screen print',
  props: { levels: { type: 'number', default: 5, min: 2, max: 32, step: 1, label: 'Levels' } },
  canvas2d: { reach: () => 0 },
  gl: {
    code: `vec4 effect(vec2 uv) {
  vec4 c = texture(uImage, uv);
  if (c.a <= 0.0) return c;
  float n = max(floor(u_levels + 0.5) - 1.0, 1.0);
  return vec4(floor(c.rgb / c.a * n + 0.5) / n * c.a, c.a);
}`,
  },
};

export const threshold: EffectType<{ level: number; softness: number; dark: string; light: string }> = {
  type: 'fx.threshold', title: 'Threshold', category: 'Stylize', stage: 'layer',
  description: 'two colours only: what is lighter than the level in one, the rest in the other',
  props: {
    level: { type: 'number', default: 0.5, min: 0, max: 1, step: 0.01, label: 'Level' },
    softness: { type: 'number', default: 0, min: 0, max: 0.5, step: 0.01, label: 'Softness' },
    dark: { type: 'color', default: '#000000', label: 'Dark' },
    light: { type: 'color', default: '#FFFFFF', label: 'Light' },
  },
  canvas2d: { reach: () => 0 },
  gl: {
    code: `vec4 effect(vec2 uv) {
  vec4 c = texture(uImage, uv);
  if (c.a <= 0.0) return c;
  float y = dot(c.rgb / c.a, ${LUMA}), w = max(u_softness, 0.002);
  vec4 o = mix(u_dark, u_light, smoothstep(u_level - w, u_level + w, y));
  return vec4(o.rgb * o.a, o.a) * c.a;
}`,
  },
};

export const gradientMap: EffectType<{ count: number; color1: string; color2: string; color3: string; color4: string; color5: string; amount: number }> = {
  type: 'fx.gradientMap', title: 'Gradient map', category: 'Colour', stage: 'layer',
  description: 'the picture\'s light laid along two to five colours: its shadows in the first, its highlights in the last',
  props: {
    count: { type: 'number', default: 3, min: 2, max: 5, step: 1, label: 'Colours' },
    color1: { type: 'color', default: '#1B1035', label: 'Colour 1', description: 'the shadows' },
    color2: { type: 'color', default: '#C2365F', label: 'Colour 2' },
    color3: { type: 'color', default: '#FFD37A', label: 'Colour 3' },
    color4: { type: 'color', default: '#FFF6E0', label: 'Colour 4' },
    color5: { type: 'color', default: '#FFFFFF', label: 'Colour 5' },
    amount: { type: 'number', default: 1, min: 0, max: 1, step: 0.01, label: 'Amount' },
  },
  canvas2d: { reach: () => 0 },
  gl: {
    code: `vec4 effect(vec2 uv) {
  vec4 c = texture(uImage, uv);
  if (c.a <= 0.0) return c;
  vec3 rgb = c.rgb / c.a;
  float n = clamp(floor(u_count + 0.5), 2.0, 5.0) - 1.0, x = clamp(dot(rgb, ${LUMA}), 0.0, 1.0) * n;
  vec4 stops[5] = vec4[5](u_color1, u_color2, u_color3, u_color4, u_color5);
  int i = int(min(floor(x), n - 1.0));
  vec3 m = mix(stops[i].rgb, stops[i + 1].rgb, x - float(i));
  return vec4(mix(rgb, m, u_amount) * c.a, c.a);
}`,
  },
};

export const dither: EffectType<{ method: string; levels: number; palette: string; dark: string; light: string; size: number }> = {
  type: 'fx.dither', title: 'Dither', category: 'Stylize', stage: 'layer',
  description: 'a few colours only, the shades between them made of patterned dots, as old screens and printers did',
  props: {
    method: { type: 'enum', default: 'bayer', options: ['bayer', 'blueNoise'], label: 'Pattern', description: 'an ordered grid, or blue noise (even, without a grid)' },
    levels: { type: 'number', default: 2, min: 2, max: 16, step: 1, label: 'Levels', description: 'per channel' },
    palette: { type: 'enum', default: 'colour', options: ['colour', 'mono', 'twoColours'], label: 'Palette', description: 'the picture\'s own channels, black and white, or two colours of your choice' },
    dark: { type: 'color', default: '#1B1035', label: 'Dark' },
    light: { type: 'color', default: '#F2E9DC', label: 'Light' },
    size: { type: 'number', default: 2, min: 1, max: 12, step: 1, unit: 'px', label: 'Dot size' },
  },
  canvas2d: { reach: () => 0 },
  gl: {
    code: `float bayer8(vec2 p) {
  // the 8 by 8 ordered matrix, from its coordinates' bits interleaved
  ivec2 q = ivec2(mod(p, 8.0)); int x = q.x, y = q.y ^ q.x, v = 0;
  for (int b = 0; b < 3; b++) { v = (v << 2) | (((y >> (2 - b)) & 1) << 1) | ((x >> (2 - b)) & 1); }
  return (float(v) + 0.5) / 64.0;
}
float blueish(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
vec4 effect(vec2 uv) {
  float s = max(floor(u_size * uScale + 0.5), 1.0);
  vec2 cell = floor(uv * uRes / s);
  vec4 c = texture(uImage, clamp((cell + 0.5) * s / uRes, vec2(0.0), vec2(1.0)));
  if (c.a <= 0.0) return c;
  float t = (u_method < 0.5 ? bayer8(cell) : blueish(cell)) - 0.5;
  float n = max(floor(u_levels + 0.5) - 1.0, 1.0);
  vec3 rgb = c.rgb / c.a;
  if (u_palette < 0.5) return vec4(clamp(floor(rgb * n + 0.5 + t), 0.0, n) / n * c.a, c.a);
  float y = clamp(floor(dot(rgb, ${LUMA}) * n + 0.5 + t), 0.0, n) / n;
  vec3 o = u_palette < 1.5 ? vec3(y) : mix(u_dark.rgb, u_light.rgb, y);
  return vec4(o * c.a, c.a);
}`,
  },
};

/**
 * Ink coverage of an amplitude-modulated screen (plan H6.2): at a point of the render (px), with a cell and an
 * angle in render pixels, for an ink amount f. Dots of area f up to half, then paper dots at the corners; lines a
 * band of width f. Read at 4 × 4 points over the pixel, so a smaller render carries the same ink (B20).
 */
const SCREEN = `float screenAt(vec2 px, float cell, float a, float f, bool lines) {
  vec2 r = vec2(px.x * cos(a) + px.y * sin(a), -px.x * sin(a) + px.y * cos(a)) / cell;
  // each point a quarter pixel wide: its share of the edge, not all or nothing
  if (lines) return clamp((f * 0.5 - abs(fract(r.y) - 0.5)) * cell * 4.0 + 0.5, 0.0, 1.0);
  if (f <= 0.5) return clamp((sqrt(f / 3.14159265) - length(fract(r) - 0.5)) * cell * 4.0 + 0.5, 0.0, 1.0);
  return 1.0 - clamp((sqrt((1.0 - f) / 3.14159265) - length(fract(r + 0.5) - 0.5)) * cell * 4.0 + 0.5, 0.0, 1.0);
}
float screen(vec2 uv, float cell, float a, float f, bool lines) {
  if (f <= 0.0) return 0.0;
  float s = 0.0;
  for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) s += screenAt(uv * uRes + (vec2(float(i), float(j)) + 0.5) / 4.0 - 0.5, cell, a, clamp(f, 0.0, 1.0), lines);
  return s / 16.0;
}`;

export const halftone: EffectType<{ cell: number; angle: number; mode: string; ink: string; paper: string; amount: number }> = {
  type: 'fx.halftone', title: 'Halftone', category: 'Stylize', stage: 'layer',
  description: 'the layer printed in dots or lines of ink, their size the darkness they stand for; or in the four inks of a press',
  props: {
    cell: { type: 'number', default: 8, min: 2, max: 60, step: 0.5, unit: 'px', label: 'Cell' },
    angle: { type: 'number', default: 45, min: 0, max: 180, step: 1, unit: 'deg', label: 'Angle' },
    mode: { type: 'enum', default: 'dots', options: ['dots', 'lines', 'cmyk'], label: 'Screen' },
    ink: { type: 'color', default: '#141414', label: 'Ink', description: 'the black ink' },
    paper: { type: 'color', default: '#F7F4EC', label: 'Paper' },
    amount: { type: 'number', default: 1, min: 0, max: 1, step: 0.01, label: 'Amount' },
  },
  canvas2d: { reach: () => 0 },
  gl: {
    code: `#include <color>
${SCREEN}
vec4 effect(vec2 uv) {
  vec4 c = texture(uImage, uv);
  if (c.a <= 0.0) return c;
  vec3 rgb = c.rgb / c.a, paper = srgbToLinear(u_paper.rgb), ink = srgbToLinear(u_ink.rgb);
  float cell = max(u_cell * uScale, 0.5), a = radians(u_angle);
  vec3 lin;
  if (u_mode < 1.5) {
    // as much ink as it takes to give the picture's light back, mixed as light mixes
    float f = 1.0 - dot(srgbToLinear(rgb), vec3(0.2126, 0.7152, 0.0722));
    lin = mix(paper, ink, screen(uv, cell, a, f, u_mode > 0.5));
  } else {
    // cyan, magenta and yellow with the shared grey taken by the black, each screen at its own angle
    vec3 cmy = 1.0 - rgb; float k = min(cmy.r, min(cmy.g, cmy.b)); cmy -= k;
    lin = paper * mix(vec3(1.0), vec3(0.0, 0.62, 0.92), screen(uv, cell, a - 0.5236, cmy.r, false))
      * mix(vec3(1.0), vec3(0.93, 0.0, 0.55), screen(uv, cell, a + 0.5236, cmy.g, false))
      * mix(vec3(1.0), vec3(1.0, 0.93, 0.0), screen(uv, cell, a - 0.7854, cmy.b, false));
    lin = mix(lin, ink, screen(uv, cell, a, k, false));
  }
  return vec4(mix(rgb, linearToSrgb(lin), u_amount) * c.a, c.a);
}`,
  },
};

export const crosshatch: EffectType<{ spacing: number; width: number; ink: string; paper: string }> = {
  type: 'fx.crosshatch', title: 'Crosshatch', category: 'Stylize', stage: 'layer',
  description: 'the layer drawn in pen strokes: one direction in the half tones, crossed again and again in the shadows',
  props: {
    spacing: { type: 'number', default: 7, min: 2, max: 40, step: 0.5, unit: 'px', label: 'Spacing' },
    width: { type: 'number', default: 1.2, min: 0.3, max: 10, step: 0.1, unit: 'px', label: 'Stroke' },
    ink: { type: 'color', default: '#1A1A1A', label: 'Ink' },
    paper: { type: 'color', default: '#F7F4EC', label: 'Paper' },
  },
  canvas2d: { reach: () => 0 },
  gl: {
    code: `#include <color>
float hatchAt(vec2 px, float a, float s, float w) { if (w <= 0.0) return 0.0; float d = (px.x * cos(a) + px.y * sin(a)) / s; return clamp((w * 0.5 - abs(fract(d) - 0.5) * s) * 4.0 + 0.5, 0.0, 1.0); }
vec4 effect(vec2 uv) {
  vec4 c = texture(uImage, uv);
  if (c.a <= 0.0) return c;
  float light = dot(srgbToLinear(c.rgb / c.a), vec3(0.2126, 0.7152, 0.0722));
  float s = max(u_spacing * uScale, 1.0), w = u_width * uScale;
  // each direction comes in as the picture darkens past its level
  float lv[4] = float[4](0.6, 0.35, 0.16, 0.05), ang[4] = float[4](0.7854, -0.7854, 0.0, 1.5708);
  float paperLeft = 0.0;
  for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) {
    vec2 px = uv * uRes + (vec2(float(i), float(j)) + 0.5) / 4.0 - 0.5;
    float clear = 1.0;
    for (int k = 0; k < 4; k++) clear *= 1.0 - hatchAt(px, ang[k], s, w * smoothstep(lv[k] + 0.06, lv[k] - 0.06, light));
    paperLeft += clear;
  }
  vec3 lin = mix(srgbToLinear(u_ink.rgb), srgbToLinear(u_paper.rgb), paperLeft / 16.0);
  return vec4(linearToSrgb(lin) * c.a, c.a);
}`,
  },
};

/** 5 × 7 glyphs, a row of 5 bits each, the leftmost the highest: " .:-=+*#%@" then "0" and "1" */
const GLYPHS = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4, 0, 0, 0, 4, 0, 0, 4, 0, 0, 0, 0, 14, 0, 0, 0, 0, 0, 14, 0, 14, 0, 0, 0, 4, 4, 31, 4, 4, 0, 0, 21, 14, 31, 14, 21, 0, 10, 10, 31, 10, 31, 10, 10, 25, 26, 2, 4, 8, 11, 19, 14, 17, 23, 21, 23, 16, 14, 14, 17, 19, 21, 25, 17, 14, 4, 12, 4, 4, 4, 4, 14];

export const ascii: EffectType<{ size: number; charset: string; colour: string; ink: string; background: string }> = {
  type: 'fx.ascii', title: 'ASCII', category: 'Stylize', stage: 'layer',
  description: 'the layer drawn in characters, denser ones where it is brighter, as on a terminal',
  props: {
    size: { type: 'number', default: 12, min: 4, max: 64, step: 0.5, unit: 'px', label: 'Size', description: 'a character\'s height' },
    charset: { type: 'enum', default: 'classic', options: ['classic', 'blocks', 'binary'], label: 'Characters', description: ' .:-=+*#%@, shaded blocks, or ones and zeros' },
    colour: { type: 'enum', default: 'layerColours', options: ['layerColours', 'ink'], label: 'Colour', description: 'each character in the picture\'s colour there, or all in the ink' },
    ink: { type: 'color', default: '#3DFF7A', label: 'Ink' },
    background: { type: 'color', default: '#050805', label: 'Background' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(p.size * k) },
  gl: {
    code: `#include <color>
#include <noise>
const int GLYPH[${GLYPHS.length}] = int[${GLYPHS.length}](${GLYPHS.join(', ')});
// whether a character covers a point of its cell (f in [0, 1) across and down), for a light in [0, 1]
float lit(vec2 f, float l, vec2 cell) {
  vec2 g = floor(f * vec2(6.0, 8.0));
  if (u_charset > 0.5 && u_charset < 1.5) {
    // a shaded block: a quarter, a half, three quarters or the whole of its points
    float lv = floor(l * 4.999), m = mod(g.x + g.y * 2.0, 4.0);
    return (lv >= 4.0 || (lv >= 3.0 && m != 3.0) || (lv >= 2.0 && mod(g.x + g.y, 2.0) < 1.0) || (lv >= 1.0 && m == 0.0)) ? 1.0 : 0.0;
  }
  if (g.x > 4.0 || g.y > 6.0) return 0.0;
  int n = u_charset < 0.5 ? int(floor(l * 9.999)) : 10 + int(hash12(cell + uSeed * 31.0) * 1.999);
  if (u_charset > 1.5 && l < 0.1) return 0.0;
  return float((GLYPH[n * 7 + int(g.y)] >> (4 - int(g.x))) & 1);
}
vec4 effect(vec2 uv) {
  // in pixels from the top left, as characters are read
  vec2 box = vec2(0.75, 1.0) * max(u_size * uScale, 2.0), at = vec2(uv.x, 1.0 - uv.y) * uRes;
  vec2 cell = floor(at / box), mid = (cell + 0.5) * box / uRes;
  vec4 c = texture(uImage, clamp(vec2(mid.x, 1.0 - mid.y), vec2(0.0), vec2(1.0)));
  if (c.a <= 0.0) return vec4(0.0);
  vec3 rgb = c.rgb / c.a;
  float l = clamp(dot(rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0), on = 0.0;
  // 4 × 4 points over the pixel: smooth characters at any size
  for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) {
    vec2 p = at + (vec2(float(i), float(j)) + 0.5) / 4.0 - 0.5;
    on += lit(fract(p / box), l, floor(p / box));
  }
  vec3 fg = u_colour < 0.5 ? rgb / max(max(rgb.r, max(rgb.g, rgb.b)), 0.25) : u_ink.rgb;
  vec3 lin = mix(srgbToLinear(u_background.rgb), srgbToLinear(clamp(fg, 0.0, 1.0)), on / 16.0);
  return vec4(linearToSrgb(lin), 1.0) * c.a;
}`,
  },
};

export const comic: EffectType<{ levels: number; outline: number; dots: number; ink: string }> = {
  type: 'fx.comic', title: 'Comic', category: 'Stylize', stage: 'layer',
  description: 'the layer as a printed comic: flat colours, inked outlines and dots in the shadows',
  props: {
    levels: { type: 'number', default: 4, min: 2, max: 12, step: 1, label: 'Levels' },
    outline: { type: 'number', default: 1.5, min: 0, max: 6, step: 0.05, label: 'Outline' },
    dots: { type: 'number', default: 6, min: 0, max: 30, step: 0.5, unit: 'px', label: 'Dots', description: 'the size of the shadows\' dots; 0, none' },
    ink: { type: 'color', default: '#111111', label: 'Ink' },
  },
  canvas2d: { reach: () => 2 },
  gl: {
    code: `#include <color>
${SOBEL}
${SCREEN}
vec4 effect(vec2 uv) {
  vec4 c = texture(uImage, uv);
  if (c.a <= 0.0) return c;
  vec3 rgb = c.rgb / c.a;
  float n = max(floor(u_levels + 0.5) - 1.0, 1.0), l = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 lin = srgbToLinear(floor(rgb * n + 0.5) / n), ink = srgbToLinear(u_ink.rgb);
  if (u_dots > 0.0) lin = mix(lin, ink, screen(uv, max(u_dots * uScale, 0.5), 0.7854, clamp((0.42 - l) * 1.6, 0.0, 0.6), false));
  lin = mix(lin, ink, clamp(sobel(uv) * u_outline * 0.5, 0.0, 1.0));
  return vec4(linearToSrgb(lin) * c.a, c.a);
}`,
  },
};

/**
 * The Kuwahara filter (plan H6.3): of the four squares the pixel is a corner of, the mean colour of the evenest
 * one. Flats stay flat, edges stay sharp, the rest turns into strokes of paint. r in render pixels.
 */
const KUWAHARA = `vec4 kuwahara(vec2 uv, float r) {
  vec4 best = texture(uImage, uv); float least = 1e9;
  for (int q = 0; q < 4; q++) {
    vec2 dir = vec2(q == 1 || q == 3 ? 1.0 : -1.0, q >= 2 ? 1.0 : -1.0);
    vec4 m = vec4(0.0); vec3 m2 = vec3(0.0);
    for (int j = 0; j <= 4; j++) for (int i = 0; i <= 4; i++) {
      vec4 c = texture(uImage, clamp(uv + dir * vec2(float(i), float(j)) * (r / 4.0) / uRes, vec2(0.0), vec2(1.0)));
      m += c; m2 += c.rgb * c.rgb;
    }
    m /= 25.0; vec3 v = m2 / 25.0 - m.rgb * m.rgb;
    float s = v.r + v.g + v.b;
    if (s < least) { least = s; best = m; }
  }
  return best;
}`;

export const kuwahara: EffectType<{ radius: number }> = {
  type: 'fx.kuwahara', title: 'Painting', category: 'Stylize', stage: 'layer',
  description: 'the picture in flat strokes of paint, its edges kept sharp (Kuwahara)',
  props: { radius: { type: 'number', default: 6, min: 1, max: 30, step: 0.5, unit: 'px', label: 'Brush' } },
  canvas2d: { reach: (p, k) => Math.ceil(p.radius * k) },
  gl: { code: `${KUWAHARA}\nvec4 effect(vec2 uv) { return kuwahara(uv, max(u_radius * uScale, 0.5)); }` },
};

export const oil: EffectType<{ radius: number; relief: number; angle: number }> = {
  type: 'fx.oil', title: 'Oil paint', category: 'Stylize', stage: 'layer',
  description: 'thick oil paint: strokes of colour with the relief of the brush, lit from one side',
  props: {
    radius: { type: 'number', default: 5, min: 1, max: 30, step: 0.5, unit: 'px', label: 'Brush' },
    relief: { type: 'number', default: 0.6, min: 0, max: 2, step: 0.05, label: 'Relief' },
    angle: { type: 'number', default: 135, min: -180, max: 180, step: 1, unit: 'deg', label: 'Light angle', description: 'where the light comes from: 0 the right, 90 below, 135 the top left' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(p.radius * k) + 2 },
  gl: {
    passes: [
      { code: `${KUWAHARA}\nvec4 effect(vec2 uv) { return kuwahara(uv, max(u_radius * uScale, 0.5)); }` },
      { code: `#include <noise>
float lumAt(vec2 q) { vec4 c = texture(uImage, q); return dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)) + c.a * 0.2; }
vec4 effect(vec2 uv) {
  vec4 c = texture(uImage, uv);
  if (c.a <= 0.0) return c;
  float a = radians(u_angle);
  vec2 d = vec2(cos(a), -sin(a)) * 1.5 * uScale / uRes;
  // the paint's edges catch the light; bristles drawn across the strokes
  float edge = lumAt(uv + d) - lumAt(uv - d);
  vec2 p = vec2(uv.x, uv.y * uRes.y / uRes.x) * uRes.x / max(uScale, 0.01);
  float bristle = valueNoise(vec2(p.x * 0.12 + p.y * 0.12, (p.y - p.x) * 0.9)) - 0.5;
  float shade = 1.0 + (edge * 1.5 + bristle * 0.12) * u_relief;
  return vec4(clamp(c.rgb / c.a * shade, 0.0, 1.0) * c.a, c.a);
}` },
    ],
  },
};

export const watercolor: EffectType<{ bleed: number; edges: number; paper: number }> = {
  type: 'fx.watercolor', title: 'Watercolour', category: 'Stylize', stage: 'layer',
  description: 'washes of colour that bleed a little, darker where the pigment pools at their edges, on grained paper',
  props: {
    bleed: { type: 'number', default: 4, min: 0, max: 30, step: 0.5, unit: 'px', label: 'Bleed' },
    edges: { type: 'number', default: 0.6, min: 0, max: 2, step: 0.05, label: 'Edges', description: 'how dark the pigment pools at the washes\' edges' },
    paper: { type: 'number', default: 0.5, min: 0, max: 1, step: 0.01, label: 'Paper' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(p.bleed * 2 * k) + 2 },
  gl: {
    code: `#include <noise>
vec4 effect(vec2 uv) {
  vec4 o = texture(uImage, uv);
  vec2 p = vec2(uv.x, uv.y * uRes.y / uRes.x) * uRes.x / max(uScale, 0.01);
  float b = u_bleed * uScale;
  // the wash wanders a little and spreads: read off a noisy place, averaged around it
  vec2 q = uv + (vec2(valueNoise(p * 0.05), valueNoise(p * 0.05 + 7.3)) - 0.5) * b * 1.5 / uRes;
  vec4 w = vec4(0.0), ring = vec4(0.0);
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 0.5236;
    w += texture(uImage, clamp(q + vec2(cos(a), sin(a)) * b * 0.5 / uRes, vec2(0.0), vec2(1.0)));
    ring += texture(uImage, clamp(q + vec2(cos(a), sin(a)) * (b + 1.5 * uScale) / uRes, vec2(0.0), vec2(1.0)));
  }
  w /= 12.0; ring /= 12.0;
  if (w.a <= 0.0) return w;
  vec3 rgb = w.rgb / w.a, around = ring.a > 0.0 ? ring.rgb / ring.a : rgb;
  // pigment pools where the wash changes; the paper shows through its grain
  float pool = clamp(length(rgb - around) * u_edges * 3.0 + (w.a - ring.a) * u_edges, 0.0, 0.8);
  float grain = valueNoise(p * 0.35) * 0.6 + valueNoise(p * 1.1) * 0.4;
  rgb = mix(rgb, vec3(1.0), 0.08) * (1.0 - pool * 0.6) * (1.0 - u_paper * 0.12 * grain);
  return vec4(clamp(rgb, 0.0, 1.0) * w.a, w.a);
}`,
  },
};

export const pencil: EffectType<{ radius: number; strength: number; mode: string }> = {
  type: 'fx.pencil', title: 'Pencil', category: 'Stylize', stage: 'layer',
  description: 'a pencil sketch: lines where the picture changes, white paper where it is even',
  props: {
    radius: { type: 'number', default: 4, min: 0.5, max: 20, step: 0.5, unit: 'px', label: 'Line' },
    strength: { type: 'number', default: 1, min: 0, max: 3, step: 0.05, label: 'Strength' },
    mode: { type: 'enum', default: 'grey', options: ['grey', 'colour'], label: 'Look', description: 'grey pencil, or coloured pencils' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(p.radius * 3 * k) },
  gl: {
    passes: [
      ...[['1.0, 0.0'], ['0.0, 1.0']].map(([d]) => ({ code: `#include <blur>\nvec4 effect(vec2 uv) { return blur1d(uImage, uv, vec2(${d}), u_radius * uScale, uRes); }` })),
      { code: `#include <noise>
vec4 effect(vec2 uv) {
  vec4 o = texture(uSource, uv), b = texture(uImage, uv);
  if (o.a <= 0.0) return o;
  vec3 rgb = o.rgb / o.a;
  float s = dot(rgb, vec3(0.2126, 0.7152, 0.0722)), bl = b.a > 0.0 ? dot(b.rgb / b.a, vec3(0.2126, 0.7152, 0.0722)) : s;
  // the colour dodge of the picture by its blur: 1 where it is even, darker where it is darker than around it
  float sketch = clamp(s / max(bl, 0.02), 0.0, 1.0);
  sketch = pow(sketch, 1.0 + 3.0 * u_strength);
  // the graphite's grain, along the strokes
  vec2 p = vec2(uv.x, uv.y * uRes.y / uRes.x) * uRes.x / max(uScale, 0.01);
  float grain = valueNoise(vec2(p.x + p.y, (p.y - p.x) * 0.15) * 0.7);
  sketch = 1.0 - (1.0 - sketch) * (0.75 + 0.5 * grain);
  // coloured pencils: the lines in the picture's colour, deepened
  vec3 col = u_mode < 0.5 ? vec3(sketch) : mix(rgb * 0.6, vec3(1.0), sketch);
  return vec4(clamp(col, 0.0, 1.0) * o.a, o.a);
}` },
    ],
  },
};

/** Cell looks (plan H6.4): points in composition pixels from the top left, a hash per cell, the colour read at a point */
const CELLS = `#include <color>
vec2 compAt(vec2 uv) { return vec2(uv.x, 1.0 - uv.y) * uRes / max(uScale, 1e-3); }
vec4 readAt(vec2 p) { vec2 q = p * max(uScale, 1e-3) / uRes; return texture(uImage, clamp(vec2(q.x, 1.0 - q.y), vec2(0.0), vec2(1.0))); }
// a cell's colour: five points about its middle, r apart, so a smaller render reads the same colour
vec4 readAround(vec2 p, float r) { return (readAt(p) * 2.0 + readAt(p + vec2(r, r)) + readAt(p + vec2(-r, r)) + readAt(p + vec2(r, -r)) + readAt(p - vec2(r))) / 6.0; }
// a colour laid over another as light mixes, by a share
vec4 over(vec4 c, vec3 rgb, float k) { if (c.a <= 0.0 || k <= 0.0) return c; return vec4(linearToSrgb(mix(srgbToLinear(c.rgb / c.a), srgbToLinear(rgb), k)) * c.a, c.a); }
vec2 hash22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
// the share of a pixel at a distance d (composition px) from a line that lies within w of it: soft over one render pixel
float within(float d, float w) { return clamp((w - d) * max(uScale, 1e-3) + 0.5, 0.0, 1.0); }`;

export const mosaic: EffectType<{ size: number; grout: number; groutColor: string; jitter: number }> = {
  type: 'fx.mosaic', title: 'Mosaic', category: 'Stylize', stage: 'layer',
  description: 'the picture in small square tiles of one colour each, set in grout',
  props: {
    size: { type: 'number', default: 14, min: 3, max: 80, step: 0.5, unit: 'px', label: 'Tile' },
    grout: { type: 'number', default: 1.5, min: 0, max: 10, step: 0.1, unit: 'px', label: 'Grout' },
    groutColor: { type: 'color', default: '#2A2622', label: 'Grout colour' },
    jitter: { type: 'number', default: 0.3, min: 0, max: 1, step: 0.01, label: 'Irregularity', description: 'how unevenly the tiles are cut and set' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(p.size * k) },
  gl: {
    code: `${CELLS}
vec4 effect(vec2 uv) {
  vec2 p = compAt(uv), cell = floor(p / u_size), h = hash22(cell);
  // each tile a little smaller on some sides and shifted: cut by hand
  vec2 lo = cell * u_size + h * u_jitter * u_size * 0.12, hi = (cell + 1.0) * u_size - h.yx * u_jitter * u_size * 0.12;
  vec4 c = readAround((lo + hi) * 0.5, u_size * 0.25);
  float edge = min(min(p.x - lo.x, hi.x - p.x), min(p.y - lo.y, hi.y - p.y));
  return over(c, u_groutColor.rgb, u_grout > 0.0 ? within(edge, u_grout * 0.5) : 0.0);
}`,
  },
};

export const stainedGlass: EffectType<{ size: number; lead: number; leadColor: string; glow: number }> = {
  type: 'fx.stainedGlass', title: 'Stained glass', category: 'Stylize', stage: 'layer',
  description: 'the picture in pieces of coloured glass of uneven shapes, held by dark lead',
  props: {
    size: { type: 'number', default: 26, min: 6, max: 120, step: 0.5, unit: 'px', label: 'Pieces' },
    lead: { type: 'number', default: 2.5, min: 0, max: 12, step: 0.1, unit: 'px', label: 'Lead' },
    leadColor: { type: 'color', default: '#161412', label: 'Lead colour' },
    glow: { type: 'number', default: 0.3, min: 0, max: 1, step: 0.01, label: 'Glow', description: 'light coming through the middle of each piece' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(p.size * k) },
  gl: {
    code: `${CELLS}
vec4 effect(vec2 uv) {
  vec2 p = compAt(uv) / u_size, n = floor(p), f = fract(p);
  // the nearest site, then the distance to the nearest border between two sites (Voronoi)
  vec2 best = vec2(0.0), site = vec2(0.0); float d1 = 8.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 g = vec2(float(i), float(j)), o = g + 0.15 + 0.7 * hash22(n + g) - f;
    float d = dot(o, o);
    if (d < d1) { d1 = d; best = o; site = n + g; }
  }
  float border = 8.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 g = vec2(float(i), float(j)), o = g + 0.15 + 0.7 * hash22(n + g) - f;
    if (dot(o - best, o - best) > 1e-5) border = min(border, dot(0.5 * (best + o), normalize(o - best)));
  }
  vec4 c = readAround((p + best) * u_size, u_size * 0.15);
  if (c.a <= 0.0) return c;
  vec3 rgb = c.rgb / c.a;
  rgb = mix(rgb, min(rgb * 1.35 + 0.05, vec3(1.0)), u_glow * smoothstep(0.7, 0.0, length(best)));
  return over(vec4(rgb * c.a, c.a), u_leadColor.rgb, u_lead > 0.0 ? within(border * u_size, u_lead * 0.5) : 0.0);
}`,
  },
};

export const lowPoly: EffectType<{ size: number; jitter: number }> = {
  type: 'fx.lowPoly', title: 'Low poly', category: 'Stylize', stage: 'layer',
  description: 'the picture in flat triangles of one colour each, as a faceted 3D model',
  props: {
    size: { type: 'number', default: 32, min: 6, max: 160, step: 0.5, unit: 'px', label: 'Facets' },
    jitter: { type: 'number', default: 0.6, min: 0, max: 1, step: 0.01, label: 'Irregularity' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(p.size * k) },
  gl: {
    code: `${CELLS}
vec2 corner(vec2 q) { return q + (hash22(q) - 0.5) * u_jitter * 0.8; }
float side(vec2 p, vec2 a, vec2 b) { return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x); }
bool inside(vec2 p, vec2 a, vec2 b, vec2 c) { float x = side(p, a, b), y = side(p, b, c), z = side(p, c, a); return (x >= 0.0 && y >= 0.0 && z >= 0.0) || (x <= 0.0 && y <= 0.0 && z <= 0.0); }
vec4 facet(vec2 p) {
  vec2 n = floor(p), middle = p;
  // the jittered grid's squares around, each halved along a diagonal: the triangle the point falls in
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 q = n + vec2(float(i), float(j));
    vec2 a = corner(q), b = corner(q + vec2(1.0, 0.0)), c = corner(q + 1.0), d = corner(q + vec2(0.0, 1.0));
    if (inside(p, a, b, c)) { middle = (a + b + c) / 3.0; }
    else if (inside(p, a, c, d)) { middle = (a + c + d) / 3.0; }
  }
  return readAround(middle * u_size, u_size * 0.1);
}
vec4 effect(vec2 uv) {
  // 2 × 2 points over the pixel: the facets' edges smooth at any size
  vec2 p = compAt(uv), h = vec2(0.25) / max(uScale, 1e-3);
  return (facet((p + vec2(-h.x, -h.y)) / u_size) + facet((p + vec2(h.x, -h.y)) / u_size) + facet((p + vec2(-h.x, h.y)) / u_size) + facet((p + h) / u_size)) * 0.25;
}`,
  },
};

/** Glitch and retro (plan H7.1) */
export const rgbSplit: EffectType<{ amount: number; angle: number; edges: number }> = {
  type: 'fx.rgbSplit', title: 'RGB split', category: 'Stylize', stage: 'layer',
  description: 'the red and blue of the layer pulled apart, as a misaligned screen or a glitch',
  props: {
    amount: { type: 'number', default: 6, min: 0, max: 80, step: 0.5, unit: 'px', label: 'Spread' },
    angle: { type: 'number', default: 0, min: -180, max: 180, step: 1, unit: 'deg', label: 'Angle' },
    edges: { type: 'number', default: 0, min: 0, max: 1, step: 0.01, label: 'Towards the edges', description: '0 the same everywhere, 1 nothing in the middle and the most at the edges' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(p.amount * k) + 1 },
  gl: {
    code: `vec4 effect(vec2 uv) {
  float a = radians(u_angle);
  float k = mix(1.0, clamp(length((uv - 0.5) * vec2(uAspect, 1.0)) * 1.6, 0.0, 1.0), u_edges);
  vec2 d = vec2(cos(a), -sin(a)) * u_amount * uScale * k / uRes;
  vec4 r = texture(uImage, uv + d), g = texture(uImage, uv), b = texture(uImage, uv - d);
  return vec4(r.r, g.g, b.b, max(g.a, max(r.a, b.a)));
}`,
  },
};

/** a band profile across lines `spacing` apart, read at 4 points down the pixel: no flicker at any size */
const LINES = `float lineShade(float y, float spacing, float soft) {
  float s = 0.0;
  for (int i = 0; i < 4; i++) { float f = fract((y + (float(i) + 0.5) / 4.0 / max(uScale, 1e-3) - 0.5 / max(uScale, 1e-3)) / spacing); s += smoothstep(0.5 - soft, 0.5, abs(f - 0.5)) ; }
  return s / 4.0;
}`;

export const scanlines: EffectType<{ spacing: number; strength: number; speed: number }> = {
  type: 'fx.scanlines', title: 'Scanlines', category: 'Stylize', stage: 'layer',
  description: 'dark lines across the layer, as on an old screen; they can roll',
  props: {
    spacing: { type: 'number', default: 4, min: 1.5, max: 40, step: 0.5, unit: 'px', label: 'Spacing' },
    strength: { type: 'number', default: 0.4, min: 0, max: 1, step: 0.01, label: 'Strength' },
    speed: { type: 'number', default: 0, min: -400, max: 400, step: 1, unit: 'px', label: 'Roll', description: 'pixels a second the lines move down; 0, still' },
  },
  canvas2d: { reach: () => 0 },
  gl: {
    code: `${LINES}
vec4 effect(vec2 uv) {
  vec4 c = texture(uImage, uv);
  float y = (1.0 - uv.y) * uRes.y / max(uScale, 1e-3) - u_speed * uTime;
  return c * (1.0 - u_strength * lineShade(y, u_spacing, 0.25));
}`,
  },
};

export const interlace: EffectType<{ lines: number; offset: number; darken: number }> = {
  type: 'fx.interlace', title: 'Interlace', category: 'Stylize', stage: 'layer',
  description: 'every other line shifted aside and darker, as an interlaced video caught between two fields',
  props: {
    lines: { type: 'number', default: 2, min: 1, max: 20, step: 0.5, unit: 'px', label: 'Line height' },
    offset: { type: 'number', default: 4, min: 0, max: 60, step: 0.5, unit: 'px', label: 'Shift' },
    darken: { type: 'number', default: 0.15, min: 0, max: 1, step: 0.01, label: 'Darken' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(p.offset * k) + 1 },
  gl: {
    code: `vec4 effect(vec2 uv) {
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    float y = (1.0 - uv.y) * uRes.y / max(uScale, 1e-3) + ((float(i) + 0.5) / 4.0 - 0.5) / max(uScale, 1e-3);
    bool odd = mod(floor(y / u_lines), 2.0) > 0.5;
    vec4 c = texture(uImage, odd ? uv - vec2(u_offset * uScale / uRes.x, 0.0) : uv);
    sum += odd ? c * (1.0 - u_darken) : c;
  }
  return sum / 4.0;
}`,
  },
};

export const crt: EffectType<{ curvature: number; scanlines: number; mask: number; glow: number; vignette: number }> = {
  type: 'fx.crt', title: 'CRT screen', category: 'Stylize', stage: 'layer',
  description: 'the layer on an old tube screen: curved glass, scanlines, the phosphor\'s coloured stripes and glow',
  props: {
    curvature: { type: 'number', default: 0.25, min: 0, max: 1, step: 0.01, label: 'Curvature' },
    scanlines: { type: 'number', default: 0.35, min: 0, max: 1, step: 0.01, label: 'Scanlines' },
    mask: { type: 'number', default: 0.25, min: 0, max: 1, step: 0.01, label: 'Phosphor stripes' },
    glow: { type: 'number', default: 0.3, min: 0, max: 1, step: 0.01, label: 'Glow' },
    vignette: { type: 'number', default: 0.4, min: 0, max: 1, step: 0.01, label: 'Vignette' },
  },
  canvas2d: { reach: () => 0 },
  gl: {
    code: `#include <color>
${LINES}
vec4 effect(vec2 uv) {
  // the glass bulges: the picture pulled in toward the middle, the corners rounded off
  vec2 q = uv - 0.5;
  q *= 1.0 + u_curvature * 0.35 * dot(q, q);
  vec2 s = q + 0.5;
  vec2 edge = min(s, 1.0 - s) * uRes / max(uScale, 1e-3);
  float inside = clamp(min(edge.x, edge.y) * max(uScale, 1e-3), 0.0, 1.0);
  if (inside <= 0.0) return vec4(0.0);
  vec4 c = texture(uImage, s);
  // the phosphor glows around what is bright
  vec4 glow = vec4(0.0);
  for (int i = 0; i < 8; i++) { float a = float(i) * 0.7854; glow += texture(uImage, s + vec2(cos(a), sin(a)) * 3.0 * uScale / uRes); }
  c += glow / 8.0 * u_glow * 0.6;
  // scanlines three composition pixels apart, and the red, green and blue stripes across
  // in light, as the eye adds the stripes up: a smaller render shows the same screen
  float y = (1.0 - s.y) * uRes.y / max(uScale, 1e-3), x = s.x * uRes.x / max(uScale, 1e-3);
  vec3 lin = srgbToLinear(clamp(c.a > 0.0 ? c.rgb / c.a : vec3(0.0), 0.0, 1.0));
  lin *= 1.0 - u_scanlines * lineShade(y, 3.0, 0.3);
  vec3 m = vec3(0.0);
  for (int i = 0; i < 4; i++) { float ph = fract((x + ((float(i) + 0.5) / 4.0 - 0.5) / max(uScale, 1e-3)) / 3.0) * 3.0; m += vec3(step(ph, 1.0), step(1.0, ph) * step(ph, 2.0), step(2.0, ph)); }
  lin *= mix(vec3(1.0), m / 4.0 * 2.2, u_mask);
  lin *= 1.0 - u_vignette * smoothstep(0.3, 0.75, length(q * vec2(uAspect, 1.0)) / max(uAspect, 1.0) * 1.4);
  return vec4(linearToSrgb(lin) * c.a, c.a) * inside;
}`,
  },
};

/**
 * Retro helpers (plan H7.2): hashes, points in composition pixels from the top left, and the bursts a glitch
 * comes in: per window of 1/rate seconds, most windows hold one burst of `len` seconds at a place of their own;
 * a burst as long as the window or longer never stops.
 */
const RETRO = `#include <noise>
#include <blur>
float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p) { return hash12(p + uSeed * 17.31); }
vec2 compPx(vec2 uv) { return vec2(uv.x, 1.0 - uv.y) * uRes / max(uScale, 1e-3); }
vec2 toUv(vec2 p) { vec2 q = p * max(uScale, 1e-3) / uRes; return vec2(q.x, 1.0 - q.y); }
float burst(float t, float rate, float len, float seed) {
  float w = 1.0 / max(rate, 0.01), slot = floor(t / w), h = h11(slot * 1.37 + seed * 91.7);
  // bursts longer than the gap between them: one long break-up
  if (len >= w) return 1.0;
  if (h > 0.75) return 0.0;
  float start = h11(slot * 7.11 + seed * 13.3 + 4.0) * max(w - len, 0.0), at = t - slot * w;
  return at >= start && at < start + len ? 1.0 : 0.0;
}`;

export const glitch: EffectType<{ blocks: number; lines: number; rate: number; length: number; colour: number }> = {
  type: 'fx.glitch', title: 'Glitch', category: 'Stylize', stage: 'layer',
  description: 'the picture breaking up in sudden bursts: blocks and lines thrown aside, colours torn apart, then clean again',
  props: {
    blocks: { type: 'number', default: 0.6, min: 0, max: 1, step: 0.01, label: 'Blocks' },
    lines: { type: 'number', default: 0.5, min: 0, max: 1, step: 0.01, label: 'Lines' },
    rate: { type: 'number', default: 1.2, min: 0.1, max: 12, step: 0.1, label: 'Bursts a second' },
    length: { type: 'number', default: 0.25, min: 0.04, max: 2, step: 0.01, unit: 's', label: 'Burst length' },
    colour: { type: 'number', default: 0.6, min: 0, max: 1, step: 0.01, label: 'Colour tearing' },
  },
  canvas2d: { reach: () => Infinity },
  gl: {
    code: `${RETRO}
vec4 effect(vec2 uv) {
  float t = uLayerTime, on = burst(t, u_rate, u_length, uSeed);
  if (on <= 0.0) return texture(uImage, uv);
  // a new break-up twelve times a second while the burst lasts
  float f = floor(t * 12.0);
  vec2 p = compPx(uv), shift = vec2(0.0);
  float bandH = 6.0 + 40.0 * h21(vec2(f, 3.0)), band = floor(p.y / bandH);
  if (h21(vec2(band, f)) < u_blocks * 0.5) shift.x += (h21(vec2(band, f + 0.5)) - 0.5) * 160.0 * u_blocks;
  float line = floor(p.y / 2.0);
  if (h21(vec2(line, f + 9.0)) < u_lines * 0.08) shift.x += (h21(vec2(line, f + 2.0)) - 0.5) * 80.0;
  vec2 bw = vec2(24.0 + 60.0 * h21(vec2(f, 5.0)), bandH), cell = floor(p / bw);
  bool hole = h21(cell + f * 1.3) < u_blocks * 0.12;
  vec2 q = toUv(p + shift);
  vec2 d = vec2(u_colour * 12.0 * (h21(vec2(f, 7.0)) - 0.3) * max(uScale, 1e-3) / uRes.x, 0.0);
  vec4 r = texture(uImage, q + d), g = texture(uImage, q), b = texture(uImage, q - d);
  vec4 c = vec4(r.r, g.g, b.b, max(g.a, max(r.a, b.a)));
  return hole ? texture(uImage, toUv(p + vec2(bw.x * 1.5, 0.0))).bgra : c;
}`,
  },
};

export const vhs: EffectType<{ smear: number; chroma: number; jitter: number; noise: number }> = {
  type: 'fx.vhs', title: 'VHS', category: 'Stylize', stage: 'layer',
  description: 'a worn videotape: colours smeared to the right and off their shapes, wobbling lines, a noisy band at the bottom',
  props: {
    smear: { type: 'number', default: 5, min: 0, max: 40, step: 0.5, unit: 'px', label: 'Smear' },
    chroma: { type: 'number', default: 4, min: 0, max: 30, step: 0.5, unit: 'px', label: 'Colour shift' },
    jitter: { type: 'number', default: 1.5, min: 0, max: 20, step: 0.1, unit: 'px', label: 'Line wobble' },
    noise: { type: 'number', default: 0.35, min: 0, max: 1, step: 0.01, label: 'Tape noise' },
  },
  canvas2d: { reach: (p, k) => Math.ceil((p.smear * 2 + p.chroma + p.jitter) * k) + 2 },
  gl: {
    code: `${RETRO}
vec3 yiq(vec3 c) { return vec3(dot(c, vec3(0.299, 0.587, 0.114)), dot(c, vec3(0.596, -0.274, -0.322)), dot(c, vec3(0.211, -0.523, 0.312))); }
vec3 rgbOf(vec3 c) { return vec3(c.x + 0.956 * c.y + 0.621 * c.z, c.x - 0.272 * c.y - 0.647 * c.z, c.x - 1.106 * c.y + 1.703 * c.z); }
vec4 effect(vec2 uv) {
  vec2 p = compPx(uv);
  float f = floor(uLayerTime * 30.0), H = uRes.y / max(uScale, 1e-3);
  // each line wobbles a little; at the bottom the tape's tracking tears it
  float bottom = smoothstep(H * 0.9, H, p.y);
  p.x += (valueNoise(vec2(p.y * 0.05, uLayerTime * 2.0)) - 0.5) * 2.0 * u_jitter + bottom * (h21(vec2(floor(p.y), f)) - 0.5) * 40.0 * u_noise;
  // the picture smeared to the right: what is left of a point bleeds into it, the colour more than the light
  vec3 luma = vec3(0.0), chroma = vec3(0.0); float a = 0.0, wl = 0.0, wc = 0.0;
  for (int i = 0; i < 8; i++) {
    float k = float(i) / 7.0;
    vec4 cl = texture(uImage, toUv(p - vec2(k * u_smear, 0.0)));
    vec4 cc = texture(uImage, toUv(p - vec2(u_chroma + k * u_smear * 2.0, 0.0)));
    float w = 1.0 - k * 0.7;
    luma += yiq(cl.a > 0.0 ? cl.rgb / cl.a : vec3(0.0)) * cl.a * w; wl += w; a += cl.a * w;
    chroma += yiq(cc.a > 0.0 ? cc.rgb / cc.a : vec3(0.0)) * cc.a * w; wc += w;
  }
  a /= wl;
  vec3 y = luma / wl, c = chroma / wc;
  vec3 rgb = rgbOf(vec3(y.x, c.y, c.z) / max(a, 1e-4));
  // the tape's noise: specks, and the band at the bottom
  float speck = step(1.0 - u_noise * 0.004, h21(floor(p / vec2(3.0, 1.0)) + f * 3.1));
  rgb = mix(rgb, vec3(h21(p + f)), clamp(bottom * u_noise * 0.8 + speck, 0.0, 1.0));
  return vec4(clamp(rgb, 0.0, 1.0) * a, a);
}`,
  },
};

export const oldTv: EffectType<{ snow: number; jump: number; mono: number; flicker: number }> = {
  type: 'fx.oldTv', title: 'Old TV', category: 'Stylize', stage: 'layer',
  description: 'a picture on an old television: grey, snowy, flickering, now and then jumping a frame',
  props: {
    snow: { type: 'number', default: 0.3, min: 0, max: 1, step: 0.01, label: 'Snow' },
    jump: { type: 'number', default: 0.5, min: 0, max: 4, step: 0.05, label: 'Jumps a second' },
    mono: { type: 'number', default: 0.85, min: 0, max: 1, step: 0.01, label: 'Black and white' },
    flicker: { type: 'number', default: 0.3, min: 0, max: 1, step: 0.01, label: 'Flicker' },
  },
  canvas2d: { reach: () => Infinity },
  gl: {
    code: `${RETRO}
vec4 effect(vec2 uv) {
  float t = uLayerTime, f = floor(t * 24.0);
  // the frame jumps: the picture rolls up a little for a moment, its edge showing as a dark bar
  float roll = u_jump > 0.0 ? burst(t, u_jump, 0.12, uSeed + 3.0) * (0.08 + 0.2 * h11(floor(t * u_jump) + 2.0)) : 0.0;
  vec2 q = vec2(uv.x, fract(uv.y - roll));
  vec4 c = texture(uImage, q);
  float bar = roll > 0.0 ? smoothstep(0.0, 0.02, abs(fract(uv.y - roll) - (1.0 - roll)) ) : 1.0;
  vec3 rgb = c.a > 0.0 ? c.rgb / c.a : vec3(0.0);
  rgb = mix(rgb, vec3(dot(rgb, vec3(0.299, 0.587, 0.114))), u_mono);
  vec2 p = compPx(uv);
  // snow in grains of 2 composition pixels, read at 4 points over the pixel: the same snow at any size
  float sn = 0.0;
  for (int i = 0; i < 4; i++) sn += h21(floor((p + (vec2(float(i / 2), float(i - (i / 2) * 2)) - 0.5) * 0.5 / max(uScale, 1e-3)) * 0.5) + f * 7.7);
  rgb = mix(rgb, vec3(sn * 0.25), u_snow * 0.5);
  rgb *= 1.0 - u_flicker * 0.25 * h11(f * 3.3);
  rgb *= bar;
  return vec4(clamp(rgb, 0.0, 1.0) * c.a, c.a);
}`,
  },
};

export const film8: EffectType<{ scratches: number; dust: number; jitter: number; edges: number; warmth: number }> = {
  type: 'fx.film8', title: 'Super 8 film', category: 'Stylize', stage: 'layer',
  description: 'home movie film: scratches and dust, a frame that shakes in the gate, warm faded colours, dark edges',
  props: {
    scratches: { type: 'number', default: 0.4, min: 0, max: 1, step: 0.01, label: 'Scratches' },
    dust: { type: 'number', default: 0.4, min: 0, max: 1, step: 0.01, label: 'Dust' },
    jitter: { type: 'number', default: 1.5, min: 0, max: 12, step: 0.1, unit: 'px', label: 'Gate weave' },
    edges: { type: 'number', default: 0.5, min: 0, max: 1, step: 0.01, label: 'Dark edges' },
    warmth: { type: 'number', default: 0.35, min: 0, max: 1, step: 0.01, label: 'Warmth' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(p.jitter * k) + 2 },
  gl: {
    code: `${RETRO}
vec4 effect(vec2 uv) {
  float f = floor(uLayerTime * 18.0);
  vec2 shake = (vec2(h11(f), h11(f + 5.3)) - 0.5) * 2.0 * u_jitter;
  vec2 p = compPx(uv) + shake, size = uRes / max(uScale, 1e-3);
  vec4 c = texture(uImage, toUv(p));
  vec3 rgb = c.a > 0.0 ? c.rgb / c.a : vec3(0.0);
  // faded, warm: the blacks lifted, the colours pulled toward amber
  rgb = mix(rgb, rgb * vec3(1.08, 0.98, 0.82) * 0.9 + vec3(0.06, 0.04, 0.02), u_warmth);
  // a scratch or two down the frame, kept for a few frames at a time
  for (int i = 0; i < 2; i++) {
    float s = floor(f / 3.0) * 2.0 + float(i);
    if (h11(s * 1.7) < u_scratches) {
      float x = h11(s * 3.1 + 1.0) * size.x;
      rgb = mix(rgb, vec3(0.92, 0.9, 0.85), clamp(1.0 - abs(p.x - x) * max(uScale, 1e-3), 0.0, 1.0) * 0.7);
    }
  }
  // dust: dark specks a frame long
  vec2 cell = floor(p / 24.0);
  if (h21(cell + f * 0.37) < u_dust * 0.05) {
    vec2 at = (cell + vec2(h21(cell + f), h21(cell - f))) * 24.0;
    rgb *= 1.0 - 0.8 * clamp(2.0 - length(p - at) * max(uScale, 1e-3) * 0.6, 0.0, 1.0);
  }
  // the gate's dark rounded edges and a flicker
  vec2 e = abs(compPx(uv) / size - 0.5) * 2.0;
  rgb *= 1.0 - u_edges * smoothstep(0.75, 1.05, length(pow(e, vec2(4.0))) * 1.1);
  rgb *= 1.0 - 0.06 * h11(f * 9.1);
  return vec4(clamp(rgb, 0.0, 1.0) * c.a, c.a);
}`,
  },
};

/**
 * A datamosh, approached (plan H7.3): from its start the layer's picture stops being renewed and its blocks are
 * dragged along the movement instead, as a video whose key frame was lost goes on applying the motion to the old
 * picture; the present comes back block by block. The movement is the shot's, read from its pictures by the editor
 * (flow.ts) when the effect is added; the render stays a function of time.
 */
export const datamosh: EffectType<{ start: number; motion: [number, number]; zoom: number; decay: number; block: number; before: string | null }> = {
  type: 'fx.datamosh', title: 'Datamosh', category: 'Stylize', stage: 'layer',
  description: 'the picture stops renewing and its pixels are dragged along the movement, melting into the next shot',
  measures: 'motion',
  props: {
    start: { type: 'number', default: 0, min: 0, step: 0.04, unit: 's', label: 'Starts at', description: 'seconds into the layer: the picture that goes on being dragged' },
    motion: { type: 'vec2', default: [0, 0], label: 'Movement', unit: 'px', description: 'pixels a second the blocks are dragged, measured from the shot when the effect is added' },
    zoom: { type: 'number', default: 0, min: -2, max: 2, step: 0.01, label: 'Growth', description: 'how fast the dragged picture grows (times its size a second)' },
    decay: { type: 'number', default: 0.25, min: 0, max: 1, step: 0.01, label: 'Return', description: 'how fast the present comes back, block by block' },
    block: { type: 'number', default: 16, min: 4, max: 64, step: 1, unit: 'px', label: 'Block' },
    before: { type: 'layer', default: null, nullable: true, label: 'Before', animatable: false, hidden: true, reads: 'before' },
  },
  canvas2d: { reach: () => Infinity },
  gl: {
    code: `${RETRO}
vec4 effect(vec2 uv) {
  float age = uLayerTime - u_start;
  vec4 now = texture(uImage, uv);
  if (age <= 0.0 || u_before_set < 0.5) return now;
  vec2 p = compPx(uv), size = uRes / max(uScale, 1e-3), cell = floor(p / u_block);
  // each block dragged along the movement, a little more or less than its neighbours, the picture growing from its middle
  float j = 1.0 + (h21(cell) - 0.5) * 0.4;
  vec2 from = p - u_motion * age * j;
  from = size * 0.5 + (from - size * 0.5) / max(1.0 + u_zoom * age, 0.05);
  // the present back in some blocks, more as time goes by
  if (h21(cell + floor(age * 8.0) * 0.37) < u_decay * age) return now;
  vec2 q = toUv(from);
  return insideUv(q) ? texture(u_before, q) : now;
}`,
  },
};

/**
 * Distortions (plan H8.1): a point of the picture read from somewhere else. Places in render pixels, y up; a centre
 * in fractions of the layer's box; a radius in halves of the box's larger side (1: the box)
 */
const WARP = `${BOX_POINT}
float boxRadius(float r) { vec2 s = (uBox.zw - uBox.xy) * uRes; return max(r * 0.5 * max(s.x, s.y), 1e-3); }
vec4 readPx(vec2 p) { vec2 q = p / uRes; return insideUv(q) ? texture(uImage, q) : vec4(0.0); }`;

export const wave: EffectType<{ amplitude: number; wavelength: number; speed: number; angle: number }> = {
  type: 'fx.wave', title: 'Wave', category: 'Distort', stage: 'layer',
  description: 'the layer rippling in waves, as a flag or a reflection on water',
  props: {
    amplitude: { type: 'number', default: 10, min: 0, max: 200, step: 0.5, unit: 'px', label: 'Amplitude' },
    wavelength: { type: 'number', default: 120, min: 4, max: 2000, step: 1, unit: 'px', label: 'Wavelength' },
    speed: { type: 'number', default: 1, min: -10, max: 10, step: 0.05, label: 'Speed', description: 'waves a second; 0, still' },
    angle: { type: 'number', default: 0, min: -180, max: 180, step: 1, unit: 'deg', label: 'Angle', description: 'which way the waves run: 0 across, 90 up' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(p.amplitude * k) + 1 },
  gl: {
    code: `#include <blur>
${WARP}
vec4 effect(vec2 uv) {
  float a = radians(u_angle);
  vec2 p = uv * uRes, d = vec2(cos(a), sin(a)), n = vec2(-d.y, d.x);
  float s = sin(6.2831853 * (dot(p, d) / max(u_wavelength * uScale, 1e-3) - u_speed * uTime));
  return readPx(p + n * u_amplitude * uScale * s);
}`,
  },
};

export const ripple: EffectType<{ center: [number, number]; amplitude: number; wavelength: number; speed: number; radius: number }> = {
  type: 'fx.ripple', title: 'Ripple', category: 'Distort', stage: 'layer',
  description: 'rings spreading from a point, as a drop falling in water',
  props: {
    center: { type: 'vec2', default: [0.5, 0.5], step: 0.01, label: 'Centre', description: 'in the layer\'s box: 0, 0 its top left, 1, 1 its bottom right' },
    amplitude: { type: 'number', default: 8, min: 0, max: 100, step: 0.5, unit: 'px', label: 'Amplitude' },
    wavelength: { type: 'number', default: 40, min: 4, max: 1000, step: 1, unit: 'px', label: 'Wavelength' },
    speed: { type: 'number', default: 1, min: -10, max: 10, step: 0.05, label: 'Speed', description: 'rings a second; 0, still' },
    radius: { type: 'number', default: 1, min: 0.05, max: 4, step: 0.01, label: 'Size', description: 'how far the rings reach: 1 the layer\'s box' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(p.amplitude * k) + 1 },
  gl: {
    code: `#include <blur>
${WARP}
vec4 effect(vec2 uv) {
  vec2 c = boxPoint(u_center), p = uv * uRes, v = p - c;
  float r = length(v), R = boxRadius(u_radius);
  if (r < 1e-3 || r > R) return readPx(p);
  float fade = 1.0 - smoothstep(0.6, 1.0, r / R);
  float s = sin(6.2831853 * (r / max(u_wavelength * uScale, 1e-3) - u_speed * uTime));
  return readPx(p + v / r * u_amplitude * uScale * s * fade);
}`,
  },
};

export const twirl: EffectType<{ center: [number, number]; angle: number; radius: number }> = {
  type: 'fx.twirl', title: 'Twirl', category: 'Distort', stage: 'layer',
  description: 'the picture turned around a point, more at its middle than at its edge: a whirlpool',
  props: {
    center: { type: 'vec2', default: [0.5, 0.5], step: 0.01, label: 'Centre', description: 'in the layer\'s box: 0, 0 its top left, 1, 1 its bottom right' },
    angle: { type: 'number', default: 180, min: -1440, max: 1440, step: 1, unit: 'deg', label: 'Angle' },
    radius: { type: 'number', default: 1, min: 0.05, max: 4, step: 0.01, label: 'Size', description: 'how far it reaches: 1 the layer\'s box' },
  },
  canvas2d: { reach: () => 0 },
  gl: {
    code: `#include <blur>
${WARP}
vec4 effect(vec2 uv) {
  vec2 c = boxPoint(u_center), p = uv * uRes, v = p - c;
  float r = length(v), R = boxRadius(u_radius);
  if (r >= R) return readPx(p);
  float f = 1.0 - r / R, a = radians(u_angle) * f * f, s = sin(a), co = cos(a);
  return readPx(c + vec2(co * v.x - s * v.y, s * v.x + co * v.y));
}`,
  },
};

export const bulge: EffectType<{ center: [number, number]; amount: number; radius: number }> = {
  type: 'fx.bulge', title: 'Bulge', category: 'Distort', stage: 'layer',
  description: 'a dome that magnifies the picture under it, or a dimple that shrinks it',
  props: {
    center: { type: 'vec2', default: [0.5, 0.5], step: 0.01, label: 'Centre', description: 'in the layer\'s box: 0, 0 its top left, 1, 1 its bottom right' },
    amount: { type: 'number', default: 0.5, min: -1, max: 0.95, step: 0.01, label: 'Amount', description: 'above 0 a dome, below 0 a dimple' },
    radius: { type: 'number', default: 0.8, min: 0.05, max: 4, step: 0.01, label: 'Size', description: 'how far it reaches: 1 the layer\'s box' },
  },
  canvas2d: { reach: () => 0 },
  gl: {
    code: `#include <blur>
${WARP}
vec4 effect(vec2 uv) {
  vec2 c = boxPoint(u_center), p = uv * uRes, v = p - c;
  float r = length(v), R = boxRadius(u_radius);
  if (r >= R) return readPx(p);
  float f = 1.0 - r / R;
  return readPx(c + v * (1.0 - u_amount * f * f));
}`,
  },
};

export const pinch: EffectType<{ center: [number, number]; amount: number; radius: number }> = {
  type: 'fx.pinch', title: 'Pinch', category: 'Distort', stage: 'layer',
  description: 'the picture pulled in toward a point, as cloth pinched between two fingers; below 0, pushed out',
  props: {
    center: { type: 'vec2', default: [0.5, 0.5], step: 0.01, label: 'Centre', description: 'in the layer\'s box: 0, 0 its top left, 1, 1 its bottom right' },
    amount: { type: 'number', default: 0.5, min: -1, max: 1, step: 0.01, label: 'Amount' },
    radius: { type: 'number', default: 0.8, min: 0.05, max: 4, step: 0.01, label: 'Size', description: 'how far it reaches: 1 the layer\'s box' },
  },
  canvas2d: { reach: () => 0 },
  gl: {
    code: `#include <blur>
${WARP}
vec4 effect(vec2 uv) {
  vec2 c = boxPoint(u_center), p = uv * uRes, v = p - c;
  float r = length(v), R = boxRadius(u_radius);
  if (r >= R || r < 1e-3) return readPx(p);
  // the distance from the point raised to a power: the middle reads further out (pinched), or nearer (pushed)
  float f = r / R, g = pow(f, 1.0 / (1.0 + 1.5 * max(u_amount, -0.6)));
  return readPx(c + v / r * g * R);
}`,
  },
};

/** Distortions (plan H8.2): lenses, polar coordinates, a kaleidoscope, tiles */
export const lens: EffectType<{ amount: number; mode: string }> = {
  type: 'fx.lens', title: 'Lens distortion', category: 'Distort', stage: 'layer',
  description: 'straight lines bowed out (barrel) or in (pincushion), as a wide or a long lens does; or a lens\'s bow taken out',
  props: {
    amount: { type: 'number', default: 0.3, min: -1, max: 1, step: 0.01, label: 'Amount', description: 'above 0 a barrel, below 0 a pincushion' },
    mode: { type: 'enum', default: 'distort', options: ['distort', 'correct'], label: 'Use', description: 'bend the picture, or take that bend out of a picture that has it' },
  },
  canvas2d: { reach: () => 0 },
  gl: {
    code: `#include <blur>
${WARP}
vec4 effect(vec2 uv) {
  vec2 c = boxPoint(vec2(0.5)), p = uv * uRes, half_ = (uBox.zw - uBox.xy) * uRes * 0.5;
  // the point in halves of the box's diagonal: the corners at 1
  float d = max(length(half_), 1e-3); vec2 v = (p - c) / d;
  float k = u_amount * 0.5, r2 = dot(v, v);
  // distort: read further out as it goes out (a barrel when k > 0); correct: the inverse of that bend
  float s = u_mode < 0.5 ? 1.0 + k * r2 : 1.0 - k * r2 + 3.0 * k * k * r2 * r2;
  return readPx(c + v * s * d);
}`,
  },
};

export const fisheye: EffectType<{ amount: number; circle: boolean }> = {
  type: 'fx.fisheye', title: 'Fisheye', category: 'Distort', stage: 'layer',
  description: 'a very wide lens: the middle swelling toward you, the edges bent round; cut in a circle if you wish',
  props: {
    amount: { type: 'number', default: 0.6, min: 0, max: 1, step: 0.01, label: 'Amount' },
    circle: { type: 'bool', default: false, label: 'In a circle', description: 'nothing outside the round of the lens' },
  },
  canvas2d: { reach: () => 0 },
  gl: {
    code: `#include <blur>
${WARP}
vec4 effect(vec2 uv) {
  vec2 c = boxPoint(vec2(0.5)), p = uv * uRes, half_ = (uBox.zw - uBox.xy) * uRes * 0.5;
  float R = max(min(half_.x, half_.y), 1e-3), r = length(p - c), f = r / R;
  if (u_circle > 0.5 && f > 1.0) return vec4(0.0);
  if (r < 1e-3 || u_amount <= 0.0) return readPx(p);
  // as a lens of a wide field: the distance from the middle read through a tangent, the middle magnified
  float a = u_amount * 1.3, g = tan(min(f, 1.6) * a) / tan(a);
  return readPx(c + (p - c) / r * g * R);
}`,
  },
};

export const polar: EffectType<{ mode: string }> = {
  type: 'fx.polar', title: 'Polar coordinates', category: 'Distort', stage: 'layer',
  description: 'the layer wrapped round its middle (its top in the middle, its width all the way round), or unwrapped back',
  props: { mode: { type: 'enum', default: 'toPolar', options: ['toPolar', 'toRect'], label: 'Way', description: 'wrap the picture round, or unwrap a round picture into a band' } },
  canvas2d: { reach: () => 0 },
  gl: {
    code: `#include <blur>
${WARP}
vec4 effect(vec2 uv) {
  vec2 c = boxPoint(vec2(0.5)), p = uv * uRes, size = (uBox.zw - uBox.xy) * uRes;
  vec2 top = boxPoint(vec2(0.0));
  float R = max(min(size.x, size.y) * 0.5, 1e-3);
  if (u_mode < 0.5) {
    // the angle across the box's width (clockwise from the top), the distance down its height
    vec2 v = p - c; float a = atan(v.x, v.y);
    float fx = fract(0.5 - a / 6.2831853), fy = length(v) / R;
    if (fy > 1.0) return vec4(0.0);
    return readPx(vec2(top.x + fx * size.x, top.y - fy * size.y));
  }
  vec2 f = vec2((p.x - top.x) / size.x, (top.y - p.y) / size.y);
  float a = (0.5 - f.x) * 6.2831853;
  return readPx(c + vec2(sin(a), cos(a)) * f.y * R);
}`,
  },
};

export const kaleidoscope: EffectType<{ center: [number, number]; segments: number; angle: number; zoom: number }> = {
  type: 'fx.kaleidoscope', title: 'Kaleidoscope', category: 'Distort', stage: 'layer',
  description: 'a wedge of the layer reflected all the way round a point',
  props: {
    center: { type: 'vec2', default: [0.5, 0.5], step: 0.01, label: 'Centre', description: 'in the layer\'s box: 0, 0 its top left, 1, 1 its bottom right' },
    segments: { type: 'number', default: 8, min: 2, max: 48, step: 1, label: 'Segments' },
    angle: { type: 'number', default: 0, step: 1, unit: 'deg', label: 'Turn', description: 'animate it to make it spin' },
    zoom: { type: 'number', default: 1, min: 0.1, max: 10, step: 0.01, label: 'Zoom' },
  },
  canvas2d: { reach: () => 0 },
  gl: {
    code: `#include <blur>
${WARP}
${KALEIDO}
vec4 effect(vec2 uv) {
  vec2 c = boxPoint(u_center), p = uv * uRes;
  vec2 q = kaleido((p - c) / max(u_zoom, 0.01), u_segments, radians(u_angle));
  return readPx(c + q);
}`,
  },
};

export const tile: EffectType<{ size: number; mirror: boolean; shift: number }> = {
  type: 'fx.tile', title: 'Tile', category: 'Distort', stage: 'layer',
  description: 'the layer repeated in a grid of smaller copies, mirrored or set like bricks if you wish',
  props: {
    size: { type: 'number', default: 0.5, min: 0.02, max: 1, step: 0.01, label: 'Tile size', description: 'of the layer\'s box' },
    mirror: { type: 'bool', default: false, label: 'Mirror', description: 'every other tile flipped, so they meet seamlessly' },
    shift: { type: 'number', default: 0, min: 0, max: 1, step: 0.01, label: 'Row shift', description: 'every other row shifted by this share of a tile, as bricks' },
  },
  canvas2d: { reach: () => 0 },
  gl: {
    code: `#include <blur>
${WARP}
vec4 effect(vec2 uv) {
  vec2 top = boxPoint(vec2(0.0)), size = (uBox.zw - uBox.xy) * uRes, p = uv * uRes;
  vec2 f = vec2((p.x - top.x) / size.x, (top.y - p.y) / size.y) / max(u_size, 0.01);
  float row = floor(f.y);
  if (mod(row, 2.0) > 0.5) f.x += u_shift;
  vec2 cell = floor(f), g = fract(f);
  if (u_mirror > 0.5) { if (mod(cell.x, 2.0) > 0.5) g.x = 1.0 - g.x; if (mod(cell.y, 2.0) > 0.5) g.y = 1.0 - g.y; }
  return readPx(vec2(top.x + g.x * size.x, top.y - g.y * size.y));
}`,
  },
};

/** Distortions (plan H8.3): moving noise, heat, a bend, a plane seen at an angle */
const FBM = `#include <noise>
float fbm(vec2 p, float octaves) { float s = 0.0, a = 0.5, n = 0.0; for (int i = 0; i < 6; i++) { if (float(i) >= octaves) break; s += a * valueNoise(p); n += a; p = p * 2.03 + 17.1; a *= 0.5; } return s / max(n, 1e-3); }`;

export const turbulence: EffectType<{ amount: number; size: number; speed: number; detail: number }> = {
  type: 'fx.turbulence', title: 'Turbulence', category: 'Distort', stage: 'layer',
  description: 'the picture pushed about by moving noise, as through rough glass, smoke or water',
  props: {
    amount: { type: 'number', default: 12, min: 0, max: 200, step: 0.5, unit: 'px', label: 'Amount' },
    size: { type: 'number', default: 80, min: 4, max: 2000, step: 1, unit: 'px', label: 'Size', description: 'how big the swirls are' },
    speed: { type: 'number', default: 0.5, min: 0, max: 10, step: 0.05, label: 'Speed' },
    detail: { type: 'number', default: 3, min: 1, max: 6, step: 1, label: 'Detail' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(p.amount * k) + 1 },
  gl: {
    code: `#include <blur>
${WARP}
${FBM}
vec4 effect(vec2 uv) {
  vec2 p = uv * uRes, q = p / max(u_size * uScale, 1e-3) + uSeed * 13.0;
  float t = uTime * u_speed;
  vec2 d = vec2(fbm(q + vec2(t, 0.0), u_detail), fbm(q + vec2(5.2, 1.3) - vec2(0.0, t), u_detail)) - 0.5;
  return readPx(p + d * 2.0 * u_amount * uScale);
}`,
  },
};

export const heatHaze: EffectType<{ amount: number; size: number; speed: number; height: number }> = {
  type: 'fx.heatHaze', title: 'Heat haze', category: 'Distort', stage: 'layer',
  description: 'the air shimmering over something hot, rising from the bottom of the layer',
  props: {
    amount: { type: 'number', default: 3, min: 0, max: 40, step: 0.1, unit: 'px', label: 'Amount' },
    size: { type: 'number', default: 18, min: 2, max: 400, step: 0.5, unit: 'px', label: 'Size' },
    speed: { type: 'number', default: 60, min: 0, max: 1000, step: 1, unit: 'px', label: 'Rise', description: 'pixels a second the shimmer rises' },
    height: { type: 'number', default: 1, min: 0.05, max: 1, step: 0.01, label: 'Height', description: 'how far up the layer it reaches' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(p.amount * k) + 1 },
  gl: {
    code: `#include <blur>
${WARP}
${FBM}
vec4 effect(vec2 uv) {
  vec2 p = uv * uRes;
  float h = (uBox.w - uv.y) / max(uBox.w - uBox.y, 1e-6);
  // strongest at the bottom, fading up to its height
  float fade = smoothstep(1.0, 0.0, (1.0 - h) / max(u_height, 1e-3));
  vec2 q = vec2(p.x, p.y - u_speed * uScale * uTime) / max(u_size * uScale, 1e-3) + uSeed * 7.0;
  float d = fbm(q * vec2(1.0, 0.5), 3.0) - 0.5;
  return readPx(p + vec2(d * 2.0, d * 0.6) * u_amount * uScale * fade);
}`,
  },
};

export const bend: EffectType<{ amount: number; axis: string }> = {
  type: 'fx.bend', title: 'Bend', category: 'Distort', stage: 'layer',
  description: 'the layer bent along an arc: its ends drawn down while its middle stays, or up',
  props: {
    amount: { type: 'number', default: 0.3, min: -1, max: 1, step: 0.01, label: 'Amount', description: 'above 0 the ends go down (an arch), below 0 up (a smile)' },
    axis: { type: 'enum', default: 'horizontal', options: ['horizontal', 'vertical'], label: 'Along' },
  },
  canvas2d: { reach: () => Infinity },
  gl: {
    code: `#include <blur>
${WARP}
vec4 effect(vec2 uv) {
  vec2 c = boxPoint(vec2(0.5)), p = uv * uRes, size = (uBox.zw - uBox.xy) * uRes;
  if (u_axis < 0.5) {
    float x = (p.x - c.x) / max(size.x, 1e-3) * 2.0;
    return readPx(p + vec2(0.0, u_amount * size.y * 0.5 * x * x));
  }
  float y = (p.y - c.y) / max(size.y, 1e-3) * 2.0;
  return readPx(p - vec2(u_amount * size.x * 0.5 * y * y, 0.0));
}`,
  },
};

export const perspective: EffectType<{ tilt: number; turn: number; fov: number }> = {
  type: 'fx.perspective', title: 'Perspective', category: 'Distort', stage: 'layer',
  description: 'the layer\'s picture seen at an angle, as a sign or a screen turned away, inside its own box',
  props: {
    tilt: { type: 'number', default: 0, min: -80, max: 80, step: 0.5, unit: 'deg', label: 'Tilt', description: 'turned around its width: the top leaning away above 0' },
    turn: { type: 'number', default: 25, min: -80, max: 80, step: 0.5, unit: 'deg', label: 'Turn', description: 'turned around its height: the right side away above 0' },
    fov: { type: 'number', default: 50, min: 5, max: 140, step: 1, unit: 'deg', label: 'Field of view', description: 'wider shows the angle more strongly' },
  },
  canvas2d: { reach: () => 0 },
  gl: {
    code: `#include <blur>
${WARP}
vec4 effect(vec2 uv) {
  vec2 c = boxPoint(vec2(0.5)), p = uv * uRes, size = (uBox.zw - uBox.xy) * uRes;
  float d = length(size) * 0.5 / tan(radians(u_fov) * 0.5);
  float a = radians(u_tilt), b = -radians(u_turn);
  // the plane turned (around y, then x); a ray from the eye through the point meets it
  mat3 R = mat3(1.0, 0.0, 0.0, 0.0, cos(a), sin(a), 0.0, -sin(a), cos(a)) * mat3(cos(b), 0.0, -sin(b), 0.0, 1.0, 0.0, sin(b), 0.0, cos(b));
  vec3 n = R * vec3(0.0, 0.0, 1.0), eye = vec3(0.0, 0.0, -d), dir = vec3(p - c, 0.0) - eye;
  float den = dot(dir, n);
  if (abs(den) < 1e-5) return vec4(0.0);
  float t = -dot(eye, n) / den;
  if (t <= 0.0) return vec4(0.0);
  vec3 local = transpose(R) * (eye + dir * t);
  return readPx(c + local.xy);
}`,
  },
};

/**
 * Liquify (plan H8.4): pushes made by hand, each a pair of points in the layer's box (from, to): the picture around
 * `to` read from around `from`, less and less away from it. Alt+drag on the picture adds one; their ends are handles.
 */
export const liquify: EffectType<{ points: [number, number][]; radius: number }> = {
  type: 'fx.liquify', title: 'Liquify', category: 'Distort', stage: 'layer',
  description: 'the picture pushed by hand like wet paint: Alt+drag on it to push, drag a push\'s end to change it',
  drags: 'push',
  props: {
    points: { type: 'json', default: [], label: 'Pushes', animatable: false, hidden: true, glPoints: 16, description: 'pairs of points in the layer\'s box: where each push starts, then where it ends' },
    radius: { type: 'number', default: 0.3, min: 0.02, max: 2, step: 0.01, label: 'Brush size', description: 'how far round each push the picture moves: 1 the layer\'s box' },
  },
  handles: (p) => (Array.isArray(p.points) ? p.points : []).flatMap((q, i) => (i % 2 === 1 && Array.isArray(q) ? [{ prop: 'points', index: i, at: [Number(q[0]), Number(q[1])] as [number, number] }] : [])),
  canvas2d: { reach: () => Infinity },
  gl: {
    code: `#include <blur>
${WARP}
vec4 effect(vec2 uv) {
  vec2 p = uv * uRes, s = p;
  float R = boxRadius(u_radius);
  for (int i = 0; i + 1 < 16; i += 2) {
    if (float(i + 1) >= u_points_count) break;
    vec2 from = boxPoint(u_points[i]), to = boxPoint(u_points[i + 1]);
    float x = length(p - to) / R;
    if (x < 1.0) { float w = (1.0 - x * x); s -= (to - from) * w * w; }
  }
  return readPx(s);
}`,
  },
};

/**
 * A mesh warp (plan H8.4): a grid of up to 8 by 8 cells over the layer's box, whose points are dragged on the picture;
 * each cell's picture stretched onto the cell as its points now stand. `points` holds where each point is (in the
 * box, row by row from the top left); a point not given stays on the grid. Changing the grid's size lays it anew.
 */
export const mesh: EffectType<{ cols: number; rows: number; points: [number, number][] }> = {
  type: 'fx.mesh', title: 'Mesh warp', category: 'Distort', stage: 'layer',
  description: 'a grid over the layer whose points you drag on the picture, the picture following them',
  props: {
    cols: { type: 'number', default: 3, min: 1, max: 8, step: 1, label: 'Columns', animatable: false },
    rows: { type: 'number', default: 3, min: 1, max: 8, step: 1, label: 'Rows', animatable: false },
    points: { type: 'json', default: [], label: 'Points', hidden: true, glPoints: 81, description: 'where each point of the grid is, in the layer\'s box, row by row' },
  },
  handles: (p) => {
    const c = Math.max(1, Math.min(8, Math.round(Number(p.cols) || 3))), r = Math.max(1, Math.min(8, Math.round(Number(p.rows) || 3)));
    const pts = Array.isArray(p.points) ? p.points : [];
    const out: { prop: string; index: number; at: [number, number] }[] = [];
    for (let j = 0; j <= r; j++) for (let i = 0; i <= c; i++) {
      const k = j * (c + 1) + i, q = pts[k];
      out.push({ prop: 'points', index: k, at: Array.isArray(q) ? [Number(q[0]), Number(q[1])] : [i / c, j / r] });
    }
    return out;
  },
  canvas2d: { reach: () => Infinity },
  gl: {
    code: `#include <blur>
${WARP}
vec2 vertexAt(int i, int j, int c, int r) {
  int k = j * (c + 1) + i;
  return float(k) < u_points_count ? u_points[k] : vec2(float(i) / float(c), float(j) / float(r));
}
float cross2(vec2 a, vec2 b) { return a.x * b.y - a.y * b.x; }
// where a point falls in the quad a b c d (u along a to b, v along a to d), or -1 (Quilez's inverse bilinear)
vec2 inverseBilinear(vec2 p, vec2 a, vec2 b, vec2 c, vec2 d) {
  vec2 e = b - a, f = d - a, g = a - b + c - d, h = p - a;
  float k2 = cross2(g, f), k1 = cross2(e, f) + cross2(h, g), k0 = cross2(h, e);
  if (abs(k2) < 1e-6) { float v = -k0 / k1; return vec2((h.x - f.x * v) / (abs(e.x + g.x * v) > 1e-6 ? e.x + g.x * v : 1e-6), v); }
  float w = k1 * k1 - 4.0 * k0 * k2;
  if (w < 0.0) return vec2(-1.0);
  w = sqrt(w);
  float v1 = (-k1 - w) / (2.0 * k2), v2 = (-k1 + w) / (2.0 * k2);
  float u1 = (h.x - f.x * v1) / (e.x + g.x * v1), u2 = (h.x - f.x * v2) / (e.x + g.x * v2);
  if (abs(e.x + g.x * v1) < 1e-6) u1 = (h.y - f.y * v1) / (e.y + g.y * v1);
  if (abs(e.x + g.x * v2) < 1e-6) u2 = (h.y - f.y * v2) / (e.y + g.y * v2);
  bool ok1 = v1 >= 0.0 && v1 <= 1.0 && u1 >= 0.0 && u1 <= 1.0, ok2 = v2 >= 0.0 && v2 <= 1.0 && u2 >= 0.0 && u2 <= 1.0;
  return ok1 ? vec2(u1, v1) : ok2 ? vec2(u2, v2) : vec2(-1.0);
}
vec4 effect(vec2 uv) {
  int c = int(clamp(floor(u_cols + 0.5), 1.0, 8.0)), r = int(clamp(floor(u_rows + 0.5), 1.0, 8.0));
  vec2 top = boxPoint(vec2(0.0)), size = (uBox.zw - uBox.xy) * uRes, p = uv * uRes;
  vec2 f = vec2((p.x - top.x) / max(size.x, 1e-3), (top.y - p.y) / max(size.y, 1e-3));
  for (int j = 0; j < 8; j++) {
    if (j >= r) break;
    for (int i = 0; i < 8; i++) {
      if (i >= c) break;
      vec2 q = inverseBilinear(f, vertexAt(i, j, c, r), vertexAt(i + 1, j, c, r), vertexAt(i + 1, j + 1, c, r), vertexAt(i, j + 1, c, r));
      if (q.x >= 0.0) {
        vec2 g = (vec2(float(i), float(j)) + q) / vec2(float(c), float(r));
        return readPx(vec2(top.x + g.x * size.x, top.y - g.y * size.y));
      }
    }
  }
  return vec4(0.0);
}`,
  },
};

/**
 * Light gathered on the way from a point toward a source (plan H9): 48 reads along `len` of the way, nearer counting
 * more; what lights is what is bright past `threshold`, or with `gaps` what the layer leaves open (light through it)
 */
const RAYS = `float raysTo(vec2 uv, vec2 c, float len, float threshold, bool gaps) {
  vec2 step_ = (c - uv) * len / 48.0, q = uv; float light = 0.0, w = 1.0;
  for (int i = 0; i < 48; i++) {
    q += step_;
    vec4 s = insideUv(q) ? texture(uImage, q) : vec4(0.0);
    light += (gaps ? 1.0 - s.a : smoothstep(threshold, min(threshold + 0.2, 1.0), dot(s.rgb, vec3(0.2126, 0.7152, 0.0722)))) * w;
    w *= 0.97;
  }
  return light / 24.0;
}`;

/** Light (plan H9.1) */
export const lightRays: EffectType<{ center: [number, number]; strength: number; length: number; threshold: number; tint: string }> = {
  type: 'fx.lightRays', title: 'Light rays', category: 'Light', stage: 'layer',
  description: 'rays of light streaming from what is bright in the layer, away from a point: sun through clouds or a window',
  props: {
    center: { type: 'vec2', default: [0.5, 0.2], step: 0.01, label: 'Source', description: 'in the layer\'s box: 0, 0 its top left, 1, 1 its bottom right' },
    strength: { type: 'number', default: 0.8, min: 0, max: 3, step: 0.01, label: 'Strength' },
    length: { type: 'number', default: 0.5, min: 0, max: 1, step: 0.01, label: 'Length' },
    threshold: { type: 'number', default: 0.6, min: 0, max: 1, step: 0.01, label: 'Threshold', description: 'how bright a part must be to cast rays' },
    tint: { type: 'color', default: '#FFF1CC', label: 'Tint' },
  },
  canvas2d: { reach: () => Infinity },
  gl: {
    code: `#include <blur>
${WARP}
${RAYS}
vec4 effect(vec2 uv) {
  vec4 o = texture(uImage, uv);
  float light = raysTo(uv, boxPoint(u_center) / uRes, u_length, u_threshold, false) * u_strength;
  vec3 add = u_tint.rgb * light;
  return vec4(o.rgb + add * (1.0 - o.rgb), max(o.a, clamp(light, 0.0, 1.0)));
}`,
  },
};

/** a band of light across the layer's box at an angle: where it stands now (0 one side, 1 the other), its width; its brightness at a point */
const SWEEP = `float sweepAt(vec2 uv, float angle, float at, float width, float soft) {
  vec2 f = vec2((uv.x - uBox.x) / max(uBox.z - uBox.x, 1e-6), (uBox.w - uv.y) / max(uBox.w - uBox.y, 1e-6)) - 0.5;
  float a = radians(angle), d = dot(f, vec2(cos(a), sin(a))) / (abs(cos(a)) + abs(sin(a))) + 0.5;
  float x = abs(d - mix(-width, 1.0 + width, at)) / max(width, 1e-3);
  return 1.0 - smoothstep(1.0 - soft, 1.0, x);
}`;

export const lightSweep: EffectType<{ angle: number; width: number; duration: number; repeat: number; delay: number; color: string; strength: number }> = {
  type: 'fx.lightSweep', title: 'Light sweep', category: 'Light', stage: 'layer',
  description: 'a gleam passing across the layer, as light catching chrome or glass: a logo or a button\'s shine',
  props: {
    angle: { type: 'number', default: 20, min: -180, max: 180, step: 1, unit: 'deg', label: 'Angle' },
    width: { type: 'number', default: 0.15, min: 0.01, max: 1, step: 0.01, label: 'Width', description: 'of the layer\'s box' },
    duration: { type: 'number', default: 1, min: 0.05, max: 10, step: 0.05, unit: 's', label: 'Duration', description: 'how long one pass takes' },
    repeat: { type: 'number', default: 3, min: 0, max: 30, step: 0.1, unit: 's', label: 'Every', description: 'seconds between passes; 0, once' },
    delay: { type: 'number', default: 0.3, min: 0, max: 30, step: 0.05, unit: 's', label: 'Delay', description: 'seconds into the layer before the first pass' },
    color: { type: 'color', default: '#FFFFFF', label: 'Colour' },
    strength: { type: 'number', default: 0.8, min: 0, max: 2, step: 0.01, label: 'Strength' },
  },
  canvas2d: { reach: () => 0 },
  gl: {
    code: `${SWEEP}
vec4 effect(vec2 uv) {
  vec4 o = texture(uImage, uv);
  float t = uLayerTime - u_delay;
  if (t < 0.0 || o.a <= 0.0) return o;
  if (u_repeat > 0.0) t = mod(t, max(u_repeat, u_duration));
  if (t > u_duration) return o;
  float b = sweepAt(uv, u_angle, t / u_duration, u_width, 0.6) * u_strength;
  vec3 rgb = o.rgb / o.a;
  return vec4((rgb + u_color.rgb * b * (1.0 - rgb * 0.5)) * o.a, o.a);
}`,
  },
};

export const shimmer: EffectType<{ angle: number; width: number; speed: number; strength: number }> = {
  type: 'fx.shimmer', title: 'Loading shimmer', category: 'Light', stage: 'layer',
  description: 'a soft light gliding across again and again, as on content still loading',
  props: {
    angle: { type: 'number', default: 15, min: -180, max: 180, step: 1, unit: 'deg', label: 'Angle' },
    width: { type: 'number', default: 0.35, min: 0.02, max: 1, step: 0.01, label: 'Width', description: 'of the layer\'s box' },
    speed: { type: 'number', default: 0.8, min: 0.05, max: 10, step: 0.05, label: 'Passes a second' },
    strength: { type: 'number', default: 0.35, min: 0, max: 1, step: 0.01, label: 'Strength' },
  },
  canvas2d: { reach: () => 0 },
  gl: {
    code: `${SWEEP}
vec4 effect(vec2 uv) {
  vec4 o = texture(uImage, uv);
  if (o.a <= 0.0) return o;
  float b = sweepAt(uv, u_angle, fract(uLayerTime * u_speed), u_width, 1.0) * u_strength;
  return vec4(mix(o.rgb / o.a, vec3(1.0), b) * o.a, o.a);
}`,
  },
};

export const spotlight: EffectType<{ center: [number, number]; radius: number; softness: number; darkness: number; color: string }> = {
  type: 'fx.spotlight', title: 'Spotlight', category: 'Light', stage: 'layer',
  description: 'a pool of light on part of the layer, the rest in shadow',
  props: {
    center: { type: 'vec2', default: [0.5, 0.5], step: 0.01, label: 'Centre', description: 'in the layer\'s box: 0, 0 its top left, 1, 1 its bottom right' },
    radius: { type: 'number', default: 0.5, min: 0.02, max: 3, step: 0.01, label: 'Size', description: 'of the light: 1 the layer\'s box' },
    softness: { type: 'number', default: 0.4, min: 0, max: 1, step: 0.01, label: 'Softness' },
    darkness: { type: 'number', default: 0.75, min: 0, max: 1, step: 0.01, label: 'Darkness', description: 'how dark it is outside the light' },
    color: { type: 'color', default: '#FFF4E0', label: 'Light colour' },
  },
  canvas2d: { reach: () => 0 },
  gl: {
    code: `#include <blur>
${WARP}
vec4 effect(vec2 uv) {
  vec4 o = texture(uImage, uv);
  if (o.a <= 0.0) return o;
  float r = length(uv * uRes - boxPoint(u_center)) / boxRadius(u_radius);
  float lit = 1.0 - smoothstep(1.0 - u_softness, 1.0, r);
  vec3 rgb = o.rgb / o.a;
  rgb = rgb * mix(1.0 - u_darkness, 1.0, lit) * mix(vec3(1.0), u_color.rgb, lit * 0.6);
  return vec4(rgb * o.a, o.a);
}`,
  },
};

export const neon: EffectType<{ color: string; glow: number; intensity: number; flicker: number }> = {
  type: 'fx.neon', title: 'Neon', category: 'Light', stage: 'layer',
  description: 'the layer as a lit neon tube: a white-hot core and a coloured glow round it, flickering if you wish',
  props: {
    color: { type: 'color', default: '#FF2BD6', label: 'Colour' },
    glow: { type: 'number', default: 14, min: 0, max: 120, step: 0.5, unit: 'px', label: 'Glow' },
    intensity: { type: 'number', default: 1.2, min: 0, max: 3, step: 0.01, label: 'Intensity' },
    flicker: { type: 'number', default: 0, min: 0, max: 1, step: 0.01, label: 'Flicker' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(p.glow * 3 * k) + 2 },
  gl: {
    passes: [
      ...[['1.0, 0.0'], ['0.0, 1.0']].map(([d]) => ({ code: `#include <blur>\nvec4 effect(vec2 uv) { return blur1d(uImage, uv, vec2(${d}), u_glow * uScale, uRes); }`, scale: (p: { glow: number }) => (p.glow > 24 ? 0.5 : 1) as 1 | 0.5 })),
      { code: `${RETRO}
vec4 effect(vec2 uv) {
  vec4 o = texture(uSource, uv), b = texture(uImage, uv);
  // now and then the tube dips, a few frames at a time
  float f = floor(uLayerTime * 12.0), dip = h11(f * 3.7 + uSeed * 9.0) < u_flicker * 0.3 ? 0.35 + 0.4 * h11(f) : 1.0;
  float k = u_intensity * dip;
  vec3 glow = u_color.rgb * b.a * k;
  vec3 core = mix(u_color.rgb, vec3(1.0), 0.75) * o.a;
  vec3 rgb = core * min(k, 1.0) + glow * (1.0 - o.a);
  return vec4(min(rgb, vec3(1.0)), clamp(max(o.a * min(k, 1.0), b.a * k), 0.0, 1.0));
}` },
    ],
  },
};

/** Light (plan H9.2): a lens's flare, anamorphic streaks, film halation, light through haze */
export const lensFlare: EffectType<{ source: [number, number]; intensity: number; size: number; ghosts: number; streak: number; color: string }> = {
  type: 'fx.lensFlare', title: 'Lens flare', category: 'Light', stage: 'layer',
  description: 'a bright light caught in the lens: a glow, a streak, and ghosts strung across the frame through its middle',
  props: {
    source: { type: 'vec2', default: [0.25, 0.25], step: 0.01, label: 'Light', description: 'in the layer\'s box: 0, 0 its top left, 1, 1 its bottom right; animate it' },
    intensity: { type: 'number', default: 1, min: 0, max: 3, step: 0.01, label: 'Intensity' },
    size: { type: 'number', default: 1, min: 0.1, max: 4, step: 0.01, label: 'Size' },
    ghosts: { type: 'number', default: 5, min: 0, max: 8, step: 1, label: 'Ghosts' },
    streak: { type: 'number', default: 0.5, min: 0, max: 1, step: 0.01, label: 'Streak' },
    color: { type: 'color', default: '#FFD9A0', label: 'Colour' },
  },
  canvas2d: { reach: () => Infinity },
  gl: {
    code: `#include <blur>
${WARP}
vec4 effect(vec2 uv) {
  vec4 o = texture(uImage, uv);
  vec2 p = uv * uRes, s = boxPoint(u_source), c = boxPoint(vec2(0.5));
  float unit = boxRadius(0.5) * u_size;
  vec3 col = u_color.rgb;
  // the light itself, and its streak across
  float d = length(p - s) / unit;
  vec3 light = col * (exp(-d * d * 18.0) * 1.5 + exp(-d * 5.0) * 0.25);
  vec2 v = p - s;
  light += col * u_streak * exp(-abs(v.y) / (unit * 0.012)) * exp(-abs(v.x) / (unit * 0.9)) * 0.6;
  // ghosts strung from the light through the middle and beyond, each its own size and hue
  for (int i = 0; i < 8; i++) {
    if (float(i) >= u_ghosts) break;
    float k = 0.35 + float(i) * 0.33, r = unit * (0.04 + 0.05 * fract(float(i) * 0.618 + 0.3));
    vec2 at = s + (c - s) * k * 2.0;
    float g = length(p - at) / r;
    vec3 hue = 0.5 + 0.5 * cos(6.2831853 * (vec3(0.0, 0.33, 0.67) + float(i) * 0.21));
    light += mix(col, hue, 0.6) * smoothstep(1.0, 0.7, g) * (0.12 + 0.08 * smoothstep(0.6, 1.0, g));
  }
  light *= u_intensity;
  return vec4(o.rgb + light * (1.0 - o.rgb), max(o.a, clamp(max(light.r, max(light.g, light.b)), 0.0, 1.0)));
}`,
  },
};

export const anamorphic: EffectType<{ threshold: number; length: number; strength: number; tint: string }> = {
  type: 'fx.anamorphic', title: 'Anamorphic streaks', category: 'Light', stage: 'layer',
  description: 'long horizontal streaks across what is bright, as a cinema lens draws them',
  props: {
    threshold: { type: 'number', default: 0.75, min: 0, max: 1, step: 0.01, label: 'Threshold' },
    length: { type: 'number', default: 220, min: 4, max: 2000, step: 1, unit: 'px', label: 'Length' },
    strength: { type: 'number', default: 0.8, min: 0, max: 3, step: 0.01, label: 'Strength' },
    tint: { type: 'color', default: '#7FB6FF', label: 'Tint' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(p.length * k) },
  gl: {
    passes: [
      // what is bright, averaged down to a quarter (a small highlight then still counts)
      { code: `vec4 effect(vec2 uv) {
  vec2 t = 0.25 / uRes; float sum = 0.0;
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) { vec4 s = texture(uImage, uv + (vec2(float(x), float(y)) - 1.5) * t); sum += smoothstep(u_threshold, min(u_threshold + 0.15, 1.0), dot(s.rgb, vec3(0.2126, 0.7152, 0.0722))); }
  return vec4(vec3(sum / 16.0), 1.0);
}`, scale: 0.25 },
      // spread along the row, fading away from it
      { code: `#include <blur>
vec4 effect(vec2 uv) {
  float sum = 0.0, len = u_length * uScale;
  for (int i = -32; i <= 32; i++) {
    float f = float(i) / 32.0;
    vec2 q = uv + vec2(f * len / uRes.x, 0.0);
    sum += (insideUv(q) ? texture(uImage, q).r : 0.0) * (1.0 - abs(f));
  }
  return vec4(vec3(sum / 4.0), 1.0);
}`, scale: 0.25 },
      { code: `vec4 effect(vec2 uv) {
  vec4 o = texture(uSource, uv); float s = texture(uImage, uv).r * u_strength;
  vec3 add = u_tint.rgb * s;
  return vec4(o.rgb + add * (1.0 - o.rgb), max(o.a, clamp(s, 0.0, 1.0)));
}` },
    ],
  },
};

export const halation: EffectType<{ threshold: number; radius: number; strength: number; color: string }> = {
  type: 'fx.halation', title: 'Halation', category: 'Light', stage: 'layer',
  description: 'a red glow bleeding round bright edges, as on film where light bounces back through the emulsion',
  props: {
    threshold: { type: 'number', default: 0.7, min: 0, max: 1, step: 0.01, label: 'Threshold' },
    radius: { type: 'number', default: 10, min: 0.5, max: 80, step: 0.5, unit: 'px', label: 'Radius' },
    strength: { type: 'number', default: 0.7, min: 0, max: 3, step: 0.01, label: 'Strength' },
    color: { type: 'color', default: '#FF3A1A', label: 'Colour' },
  },
  canvas2d: { reach: (p, k) => Math.ceil(p.radius * 3 * k) },
  gl: {
    passes: [
      { code: `vec4 effect(vec2 uv) { vec4 s = texture(uImage, uv); float b = smoothstep(u_threshold, min(u_threshold + 0.15, 1.0), dot(s.rgb, vec3(0.2126, 0.7152, 0.0722))); return vec4(vec3(b), b); }` },
      ...[['1.0, 0.0'], ['0.0, 1.0']].map(([d]) => ({ code: `#include <blur>\nvec4 effect(vec2 uv) { return blur1d(uImage, uv, vec2(${d}), u_radius * uScale, uRes); }` })),
      { code: `vec4 effect(vec2 uv) {
  vec4 o = texture(uSource, uv); float h = texture(uImage, uv).a * u_strength;
  vec3 add = u_color.rgb * h;
  return vec4(o.rgb + add * (1.0 - o.rgb), max(o.a, clamp(h, 0.0, 1.0)));
}` },
    ],
  },
};

export const volumetric: EffectType<{ center: [number, number]; length: number; strength: number; color: string }> = {
  type: 'fx.volumetric', title: 'Volumetric light', category: 'Light', stage: 'layer',
  description: 'light from behind the layer streaming through its gaps into haze: beams through a window, leaves or a logo',
  props: {
    center: { type: 'vec2', default: [0.5, 0.3], step: 0.01, label: 'Light', description: 'in the layer\'s box: 0, 0 its top left, 1, 1 its bottom right' },
    length: { type: 'number', default: 0.6, min: 0, max: 1, step: 0.01, label: 'Length' },
    strength: { type: 'number', default: 0.6, min: 0, max: 3, step: 0.01, label: 'Strength' },
    color: { type: 'color', default: '#FFE9C2', label: 'Colour' },
  },
  canvas2d: { reach: () => Infinity },
  gl: {
    code: `#include <blur>
${WARP}
${RAYS}
vec4 effect(vec2 uv) {
  vec4 o = texture(uImage, uv);
  float light = raysTo(uv, boxPoint(u_center) / uRes, u_length, 0.0, true) * u_strength * 0.5;
  // the beams in the air: under what the layer covers, over the rest
  vec3 add = u_color.rgb * light * (1.0 - o.a);
  return vec4(o.rgb + add, clamp(o.a + light * (1.0 - o.a), 0.0, 1.0));
}`,
  },
};

/** Time (plan H11): the layer at other moments, drawn by the renderer side by side (a layer prop that reads 'frames') */
const FRAMES_PROP = { type: 'layer', default: null, nullable: true, label: 'Frames', animatable: false, hidden: true, reads: 'frames' } as const;

/** copies of the layer at other times laid with it: behind it, in front of it, or adding their light; `weight(i)` is copy i's strength (0 the nearest in time) */
const echoCode = (weight: string) => `#include <frames>
vec4 over(vec4 top, vec4 under) { return top + under * (1.0 - top.a); }
float weight(float i) { return ${weight}; }
vec4 effect(vec2 uv) {
  vec4 c = texture(uImage, uv), acc = vec4(0.0);
  // the furthest first, so the nearer ones lie over them
  for (int k = 15; k >= 0; k--) {
    float i = float(k);
    if (i >= u_frames_grid.z) continue;
    vec4 f = frameOf(u_frames, u_frames_grid, i, uv) * weight(i);
    acc = u_mode > 1.5 ? acc + f : over(f, acc);
  }
  if (u_mode > 1.5) return min(c + acc, vec4(1.0));
  return u_mode > 0.5 ? over(acc, c) : over(c, acc);
}`;

export const echo: EffectType<{ count: number; gap: number; decay: number; mode: 'behind' | 'front' | 'add'; frames: string | null }> = {
  type: 'fx.echo', title: 'Echo', category: 'Time', stage: 'layer',
  description: 'copies of the layer as it was a moment before (or will be after), fading as they go: a stutter, a ghosted move',
  props: {
    count: { type: 'number', default: 4, min: 1, max: 8, step: 1, label: 'Copies' },
    gap: { type: 'number', default: 0.08, min: -2, max: 2, step: 0.01, unit: 's', label: 'Gap', description: 'the time between two copies; below 0 the copies are from later' },
    decay: { type: 'number', default: 0.6, min: 0, max: 1, step: 0.01, label: 'Decay', description: 'each copy this much as strong as the one before' },
    mode: { type: 'enum', default: 'behind', options: ['behind', 'front', 'add'], label: 'Mode', animatable: false, description: 'behind: the copies under the layer; front: over it; add: their light adds up' },
    frames: FRAMES_PROP,
  },
  frames: (p, t) => Array.from({ length: Math.max(1, Math.min(8, Math.round(p.count))) }, (_, i) => t - p.gap * (i + 1)),
  canvas2d: { reach: () => Infinity },
  gl: { code: echoCode('pow(u_decay, i + 1.0)') },
};

/** the frames around this one, `n` on each side, nearest first: the times a repair over time reads (plan N16.2) */
const around = (n: number, t: number, fps: number) => Array.from({ length: Math.max(1, Math.min(3, Math.round(n))) }, (_, k) => [t - (k + 1) / fps, t + (k + 1) / fps]).flat();

/**
 * Noise taken out over time (plan N16.2): each pixel averaged with the same pixel in the frames around it, a frame
 * counting less the more it differs there, so what moves keeps its edges while the grain, different in every
 * frame, melts away.
 */
export const denoiseTime: EffectType<{ frames: number; strength: number; around: string | null }> = {
  type: 'fx.denoiseTime', title: 'Denoise over time', category: 'Finishing', stage: 'layer',
  description: 'the grain of a video averaged away with the frames around each one, what moves kept sharp',
  props: {
    frames: { type: 'number', default: 2, min: 1, max: 3, step: 1, label: 'Frames each side', animatable: false, description: 'how many frames before and after are read: more smooths more and costs more' },
    strength: { type: 'number', default: 0.06, min: 0.01, max: 0.3, step: 0.01, label: 'Strength', description: 'how different a frame may be at a pixel and still count: more smooths more, and can leave ghosts of what moves' },
    around: FRAMES_PROP,
  },
  frames: (p, t, fps) => around(p.frames, t, fps),
  canvas2d: { reach: () => Infinity },
  gl: { code: `#include <frames>
vec4 effect(vec2 uv) {
  vec4 c = texture(uImage, uv), acc = c;
  float sum = 1.0;
  for (int k = 0; k < 6; k++) {
    float i = float(k);
    if (i >= u_around_grid.z) continue;
    vec4 f = frameOf(u_around, u_around_grid, i, uv);
    if (f.a <= 0.0) continue;
    // how far the frame is from this one here, in light: grain differs a little, what moved differs a lot
    float d = dot((f - c).rgb, vec3(0.2126, 0.7152, 0.0722));
    float w = exp(-d * d / (2.0 * u_strength * u_strength));
    acc += f * w; sum += w;
  }
  return acc / sum;
}` },
};

/**
 * Lights that flicker (plan N16.2), the strobe of mains-powered lamps filmed at another rate: each frame's
 * brightness, measured on 16 points spread over it, brought to the mean of the frames around it.
 */
export const deflicker: EffectType<{ frames: number; strength: number; around: string | null }> = {
  type: 'fx.deflicker', title: 'Deflicker', category: 'Finishing', stage: 'layer',
  description: 'the flicker of lamps evened out: each frame as bright as the frames around it',
  props: {
    frames: { type: 'number', default: 3, min: 1, max: 3, step: 1, label: 'Frames each side', animatable: false, description: 'how many frames before and after its brightness is compared with' },
    strength: { type: 'number', default: 1, min: 0, max: 1, step: 0.01, label: 'Strength' },
    around: FRAMES_PROP,
  },
  frames: (p, t, fps) => around(p.frames, t, fps),
  canvas2d: { reach: () => Infinity },
  gl: { code: `#include <frames>
float luma(vec4 c) { return dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)); }
// a frame's brightness on a 4 × 4 grid of points; -1: this frame
float meanOf(float i, out bool seen) {
  float s = 0.0, a = 0.0;
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
    vec2 q = (vec2(float(x), float(y)) + 0.5) / 4.0;
    vec4 f = i < 0.0 ? texture(uImage, q) : frameOf(u_around, u_around_grid, i, q);
    s += luma(f); a += f.a;
  }
  seen = a > 0.0;
  return s / 16.0;
}
vec4 effect(vec2 uv) {
  vec4 c = texture(uImage, uv);
  bool seen;
  float here = meanOf(-1.0, seen), sum = here, n = 1.0;
  for (int k = 0; k < 6; k++) {
    float i = float(k);
    if (i >= u_around_grid.z) continue;
    float m = meanOf(i, seen);
    if (seen) { sum += m; n += 1.0; }
  }
  float g = here > 0.002 ? clamp((sum / n) / here, 0.5, 2.0) : 1.0;
  return vec4(min(c.rgb * mix(1.0, g, u_strength), vec3(c.a)), c.a);
}` },
};

/**
 * Something fixed on the screen taken away (plan N16.3): a logo, a date stamped on the picture. The box is filled
 * from its edges, each point a blend of the four edge points facing it, nearer ones counting more; a soft rim hides
 * the seam.
 */
export const removeObject: EffectType<{ center: [number, number]; size: [number, number]; feather: number }> = {
  type: 'fx.removeObject', title: 'Remove a fixed object', category: 'Finishing', stage: 'layer',
  description: 'a logo or a date stamped on the picture taken away, its place filled from around it',
  props: {
    center: { type: 'vec2', default: [0.85, 0.1], step: 0.01, label: 'Centre', description: 'in the layer\'s box: 0, 0 its top left, 1, 1 its bottom right' },
    size: { type: 'vec2', default: [0.15, 0.08], step: 0.01, label: 'Size', description: 'the box to fill, as fractions of the layer\'s box' },
    feather: { type: 'number', default: 4, min: 0, max: 40, step: 0.5, unit: 'px', label: 'Soft edge' },
  },
  canvas2d: { reach: () => 0 },
  gl: { code: `${BOX_POINT}
vec4 effect(vec2 uv) {
  vec4 c = texture(uImage, uv);
  vec2 p = uv * uRes, half_ = abs(boxPoint(u_center + u_size * 0.5) - boxPoint(u_center - u_size * 0.5)) * 0.5, mid = boxPoint(u_center);
  vec2 lo = mid - half_ - 1.0, hi = mid + half_ + 1.0;
  float f = max(u_feather * uScale, 0.0);
  vec2 inside = min(p - lo, hi - p);
  float edge = min(inside.x, inside.y);
  if (edge <= -f) return c;
  // the four edge points facing p, each weighted by how near it is
  vec4 L = texture(uImage, vec2(lo.x, p.y) / uRes), Rt = texture(uImage, vec2(hi.x, p.y) / uRes);
  vec4 T = texture(uImage, vec2(p.x, lo.y) / uRes), B = texture(uImage, vec2(p.x, hi.y) / uRes);
  float dl = max(p.x - lo.x, 1.0), dr = max(hi.x - p.x, 1.0), dt = max(p.y - lo.y, 1.0), db = max(hi.y - p.y, 1.0);
  vec4 fill = (L / dl + Rt / dr + T / dt + B / db) / (1.0 / dl + 1.0 / dr + 1.0 / dt + 1.0 / db);
  return mix(c, fill, f > 0.0 ? smoothstep(-f, f, edge) : step(0.0, edge));
}` },
};

export const trail: EffectType<{ length: number; copies: number; strength: number; frames: string | null }> = {
  type: 'fx.trail', title: 'Trail', category: 'Time', stage: 'layer',
  description: 'a smear of the layer\'s recent past behind it, fading towards the oldest: speed lines made of the thing itself',
  props: {
    length: { type: 'number', default: 0.3, min: 0.02, max: 3, step: 0.01, unit: 's', label: 'Length', description: 'how far back the trail reaches' },
    copies: { type: 'number', default: 12, min: 2, max: 16, step: 1, label: 'Copies', description: 'more draws a smoother trail and costs more' },
    strength: { type: 'number', default: 0.7, min: 0, max: 1, step: 0.01, label: 'Strength' },
    frames: FRAMES_PROP,
  },
  frames: (p, t) => { const n = Math.max(2, Math.min(16, Math.round(p.copies))); return Array.from({ length: n }, (_, i) => t - (p.length * (i + 1)) / n); },
  canvas2d: { reach: () => Infinity },
  gl: { code: echoCode('u_strength * (1.0 - (i + 1.0) / (u_frames_grid.z + 1.0))').replace('vec4 effect', 'const float u_mode = 0.0;\nvec4 effect') },
};

/** the layer as it was at the one time its effect asked for, in place of its picture now; its picture now when none */
const HELD = `#include <frames>
vec4 effect(vec2 uv) { return u_frames_grid.z > 0.5 ? frameOf(u_frames, u_frames_grid, 0.0, uv) : texture(uImage, uv); }`;

export const posterizeTime: EffectType<{ fps: number; frames: string | null }> = {
  type: 'fx.posterizeTime', title: 'Frame rate', category: 'Time', stage: 'layer',
  description: 'the layer moves at fewer images a second than the film, on twos or threes: the jerky charm of stop motion and hand animation',
  props: {
    fps: { type: 'number', default: 12, min: 1, max: 60, step: 1, label: 'Images a second', description: '12 is on twos at 24, 8 on threes; 6 for a choppy look' },
    frames: FRAMES_PROP,
  },
  frames: (p, t) => { const f = Math.max(1, p.fps); return [Math.floor(t * f + 1e-6) / f]; },
  canvas2d: { reach: () => Infinity },
  gl: { code: HELD },
};

export const freeze: EffectType<{ at: number; mode: 'holdAfter' | 'holdBefore'; frames: string | null }> = {
  type: 'fx.freeze', title: 'Freeze frame', category: 'Time', stage: 'layer',
  description: 'holds the layer on one image: from a moment on, or until a moment and then lets it play',
  props: {
    at: { type: 'number', default: 0.5, min: 0, step: 0.04, unit: 's', label: 'At', description: 'seconds into the layer: the image held' },
    mode: { type: 'enum', default: 'holdAfter', options: ['holdAfter', 'holdBefore'], label: 'Holds', animatable: false, description: 'after: frozen from that moment to the end; before: frozen on that image from the start, then it plays on' },
    frames: FRAMES_PROP,
  },
  frames: (p, t) => (p.mode === 'holdBefore' ? t < p.at : t >= p.at) ? [p.at] : [],
  idle: (p, t) => !(p.mode === 'holdBefore' ? t < p.at : t >= p.at),
  canvas2d: { reach: () => Infinity },
  gl: { code: HELD },
};

/** a picture read from the layer's past by a delay at each point, 0 now to 1 the oldest slice, blended between slices unless told not to */
const SLICES = `#include <frames>
vec4 sliceAt(float d, vec2 uv) {
  float s = clamp(d, 0.0, 1.0) * (u_frames_grid.z - 1.0), i = floor(s);
  vec4 a = frameOf(u_frames, u_frames_grid, i, uv);
  return u_smooth > 0.5 ? mix(a, frameOf(u_frames, u_frames_grid, min(i + 1.0, u_frames_grid.z - 1.0), uv), s - i) : a;
}`;
const sliceTimes = (depth: number, slices: number, t: number) => { const n = Math.max(2, Math.min(16, Math.round(slices))); return Array.from({ length: n }, (_, i) => t - (depth * i) / (n - 1)); };

export const timeDisplace: EffectType<{ source: string | null; depth: number; slices: number; invert: boolean; smooth: boolean; frames: string | null }> = {
  type: 'fx.timeDisplace', title: 'Time displacement', category: 'Time', stage: 'layer',
  description: 'each point of the layer shown at a moment of its past a map chooses: dark now, light the furthest back; a gradient for a slit-scan, a noise for liquid time',
  needs: 'source',
  props: {
    source: { type: 'layer', default: null, nullable: true, label: 'Map layer', animatable: false, description: 'usually hidden: black shows now, white the furthest back' },
    depth: { type: 'number', default: 0.5, min: 0, max: 4, step: 0.01, unit: 's', label: 'Depth', description: 'how far back white goes' },
    slices: { type: 'number', default: 12, min: 2, max: 16, step: 1, label: 'Slices', description: 'moments read between now and the depth; more is smoother and costs more' },
    invert: { type: 'bool', default: false, label: 'Invert', description: 'white now, black the furthest back' },
    smooth: { type: 'bool', default: true, label: 'Blend', description: 'blends between two moments, or steps from one to the next' },
    frames: FRAMES_PROP,
  },
  frames: (p, t) => sliceTimes(p.depth, p.slices, t),
  canvas2d: { reach: () => Infinity },
  gl: { code: `${SLICES}
vec4 effect(vec2 uv) {
  vec4 m = texture(u_source, uv);
  float d = m.a > 0.0 ? dot(m.rgb / m.a, vec3(0.2126, 0.7152, 0.0722)) * m.a : 0.0;
  return sliceAt(u_invert > 0.5 ? 1.0 - d : d, uv);
}` },
};

export const slitScan: EffectType<{ direction: 'left' | 'right' | 'top' | 'bottom' | 'centre' | 'edges'; depth: number; slices: number; smooth: boolean; frames: string | null }> = {
  type: 'fx.slitScan', title: 'Slit-scan', category: 'Time', stage: 'layer',
  description: 'one side of the layer shows now and the other the past, so a movement stretches and bends across the frame',
  props: {
    direction: { type: 'enum', default: 'left', options: ['left', 'right', 'top', 'bottom', 'centre', 'edges'], label: 'Now at', animatable: false, description: 'the side that shows now; centre: now in the middle, the past around it; edges: the other way' },
    depth: { type: 'number', default: 1, min: 0, max: 4, step: 0.01, unit: 's', label: 'Depth', description: 'how far back the other side goes' },
    slices: { type: 'number', default: 16, min: 2, max: 16, step: 1, label: 'Slices' },
    smooth: { type: 'bool', default: true, label: 'Blend', description: 'blends between two moments, or bands of one moment each' },
    frames: FRAMES_PROP,
  },
  frames: (p, t) => sliceTimes(p.depth, p.slices, t),
  canvas2d: { reach: () => Infinity },
  gl: { code: `${SLICES}
vec4 effect(vec2 uv) {
  // from the top left, as the frame is read
  vec2 q = vec2(uv.x, 1.0 - uv.y), c = (q - 0.5) * vec2(uRes.x / uRes.y, 1.0);
  float d = u_direction < 0.5 ? q.x : u_direction < 1.5 ? 1.0 - q.x : u_direction < 2.5 ? q.y : u_direction < 3.5 ? 1.0 - q.y : u_direction < 4.5 ? length(c) / 0.75 : 1.0 - length(c) / 0.75;
  return sliceAt(d, uv);
}` },
};

export const shadow: EffectType<{ color: string; blur: number; offset: [number, number] }> = {
  type: 'fx.shadow', title: 'Drop shadow', category: 'Effects', stage: 'layer',
  props: {
    color: { type: 'color', default: 'rgba(0,0,0,0.45)', label: 'Color' },
    blur: { type: 'number', default: 24, min: 0, step: 0.5, unit: 'px', label: 'Blur' },
    offset: { type: 'vec2', default: [0, 12], unit: 'px', label: 'Offset' },
  },
  canvas2d: {
    filter: (p, k) => `drop-shadow(${p.offset[0] * k}px ${p.offset[1] * k}px ${p.blur * k}px ${p.color})`,
    reach: (p, k) => Math.ceil((Math.max(Math.abs(p.offset[0]), Math.abs(p.offset[1])) + 3 * Math.max(0, p.blur)) * k) + 2,
  },
  // the layer's coverage, moved by the offset, blurred across then down, laid under the layer in the colour
  gl: {
    passes: [
      { code: `#include <blur>
vec4 effect(vec2 uv) {
  vec2 shift = vec2(u_offset.x, -u_offset.y) * uScale / uRes;
  ${gauss('g', (q) => `(insideUv(${q} - shift) ? texture(uSource, ${q} - shift).a : 0.0)`, 'vec2(1.0, 0.0)', 'u_blur * uScale')}
  return vec4(g, 0.0, 0.0, 0.0);
}` },
      { code: `#include <blur>
vec4 effect(vec2 uv) {
  ${gauss('b', (q) => `texture(uImage, ${q}).r`, 'vec2(0.0, 1.0)', 'u_blur * uScale')}
  vec4 s = texture(uSource, uv), c = vec4(u_color.rgb * u_color.a, u_color.a);
  return s + c * b * (1.0 - s.a);
}` },
    ],
  },
};

/**
 * Pins the layer's picture on four corners (composition pixels): the render
 * draws the layer alone, then carries its box onto them. It has no filter and
 * no GLSL: the layer pass of the renderer reads it. All four corners equal
 * (the default) is "not set": the layer is drawn as it is.
 */
export const pin: EffectType<{ tl: [number, number]; tr: [number, number]; br: [number, number]; bl: [number, number] }> = {
  type: 'fx.pin', title: 'Corner pin', category: 'Distort', stage: 'layer',
  description: "carries the layer's picture onto four corners, in perspective: a screen on a monitor, a card on a table",
  ai: { when: 'a picture or a video placed on a surface filmed in perspective (a screen, a sign, a page), its corners on the surface\'s corners', avoid: 'a flat placement: move and scale the layer; corners that cross each other' },
  props: {
    tl: { type: 'vec2', default: [0, 0], unit: 'px', label: 'Top left' },
    tr: { type: 'vec2', default: [0, 0], unit: 'px', label: 'Top right' },
    br: { type: 'vec2', default: [0, 0], unit: 'px', label: 'Bottom right' },
    bl: { type: 'vec2', default: [0, 0], unit: 'px', label: 'Bottom left' },
  },
  // its four corners dragged on the picture, once set (plan K16)
  handles: (p) => {
    const cs = [p.tl, p.tr, p.br, p.bl];
    if (cs.every((q) => Array.isArray(q) && q[0] === cs[0][0] && q[1] === cs[0][1])) return [];
    return (['tl', 'tr', 'br', 'bl'] as const).map((k) => ({ prop: k, at: [Number(p[k][0]), Number(p[k][1])] as [number, number], space: 'composition' as const }));
  },
  // added from the menu: the layer's own corners, tipped back a little (plan H1)
  addedAt: (b) => ({ tl: [b.x + b.w * 0.06, b.y + b.h * 0.08], tr: [b.x + b.w * 0.95, b.y], br: [b.x + b.w, b.y + b.h], bl: [b.x + b.w * 0.02, b.y + b.h * 0.92] }),
};

/** the most shadows a glow lays, one on another (its intensity) */
const GLOW_MAX = 8;

/**
 * A glow of intensity s: s shadows in the colour, each blurred from the
 * layer and the shadows before it, as the stacked drop-shadows it replaces
 * (a whole intensity looks the same), the last one in part. Carried from
 * pass to pass as one number a pixel, h: the picture is the layer plus the
 * colour times h.
 */
function glowPasses(): { code: string }[] {
  const passes: { code: string }[] = [];
  for (let j = 1; j <= GLOW_MAX; j++) {
    const h = (q: string) => (j === 1 ? '0.0' : `texture(uImage, ${q}).r`);
    passes.push({ code: `#include <blur>
vec4 effect(vec2 uv) {
  float h = ${h('uv')};
  if (u_strength <= ${(j - 1).toFixed(1)}) return vec4(h, 0.0, 0.0, 0.0);
  ${gauss('g', (q) => `(texture(uSource, ${q}).a + u_color.a * ${h(q)})`, 'vec2(1.0, 0.0)', 'u_radius * uScale')}
  return vec4(h, g, 0.0, 0.0);
}` });
    passes.push({ code: `#include <blur>
vec4 effect(vec2 uv) {
  float h = texture(uImage, uv).r, amount = clamp(u_strength - ${(j - 1).toFixed(1)}, 0.0, 1.0);
  if (amount <= 0.0) return vec4(h, 0.0, 0.0, 0.0);
  ${gauss('b', (q) => `texture(uImage, ${q}).g`, 'vec2(0.0, 1.0)', 'u_radius * uScale')}
  float a = texture(uSource, uv).a + u_color.a * h;
  return vec4(h + amount * b * (1.0 - a), 0.0, 0.0, 0.0);
}` });
  }
  passes.push({ code: `vec4 effect(vec2 uv) { vec4 s = texture(uSource, uv); return s + vec4(u_color.rgb * u_color.a, u_color.a) * texture(uImage, uv).r; }` });
  return passes;
}

export const glow: EffectType<{ color: string; radius: number; strength: number }> = {
  type: 'fx.glow', title: 'Glow', category: 'Effects', stage: 'layer',
  props: {
    color: { type: 'color', default: '#FFFFFF', label: 'Color' },
    radius: { type: 'number', default: 18, min: 0, step: 0.5, unit: 'px', label: 'Radius' },
    strength: { type: 'number', default: 2, min: 0, max: GLOW_MAX, step: 0.05, label: 'Intensity', description: '0: none; each step adds a shadow over the ones before it' },
  },
  canvas2d: {
    // whole shadows, then the last one's share in its colour's opacity: the same sum as the GLSL passes
    filter: (p, k) => {
      const s = Math.min(GLOW_MAX, Math.max(0, p.strength)), whole = Math.floor(s), part = s - whole;
      const one = (c: string) => `drop-shadow(0 0 ${p.radius * k}px ${c})`;
      const [r, g, b, a] = parseColor(p.color);
      return [...Array.from({ length: whole }, () => one(p.color)), ...(part > 1e-3 ? [one(`rgba(${r},${g},${b},${a * part})`)] : [])].join(' ');
    },
    // each shadow spreads the one before it
    reach: (p, k) => Math.ceil(Math.min(GLOW_MAX, Math.max(0, p.strength))) * Math.ceil(3 * Math.max(0, p.radius) * k) + 2,
  },
  gl: { passes: glowPasses() },
};

export const color: EffectType<{ brightness: number; contrast: number; saturation: number; hue: number }> = {
  type: 'fx.color', title: 'Color correction', category: 'Colour', stage: 'layer',
  // what the menu sets, so that it shows at once (plan H1)
  added: { contrast: 1.15, saturation: 1.35 },
  props: {
    brightness: { type: 'number', default: 1, min: 0, step: 0.01, unit: 'x', label: 'Brightness' },
    contrast: { type: 'number', default: 1, min: 0, step: 0.01, unit: 'x', label: 'Contrast' },
    saturation: { type: 'number', default: 1, min: 0, step: 0.01, unit: 'x', label: 'Saturation' },
    hue: { type: 'number', default: 0, step: 1, unit: 'deg', label: 'Hue' },
  },
  canvas2d: { filter: (p) => `brightness(${p.brightness}) contrast(${p.contrast}) saturate(${p.saturation}) hue-rotate(${p.hue}deg)`, reach: () => 0 },
};

export const tint: EffectType<{ color: string; amount: number }> = {
  type: 'fx.tint', title: 'Tint', category: 'Effects', stage: 'layer',
  props: {
    color: { type: 'color', default: '#E5B965', label: 'Color' },
    amount: { type: 'number', default: 1, min: 0, max: 1, step: 0.01, label: 'Amount' },
  },
  canvas2d: {
    apply(ctx, p) {
      if (p.amount <= 0) return;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-atop';
      ctx.globalAlpha = p.amount;
      ctx.fillStyle = p.color;
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.restore();
    },
  },
};

// ── GLSL effects: run on the GPU (see gpu.ts in the renderer) ──

/** a track matte: the layer shows only where another layer is (its alpha or its brightness) */
export const matte: EffectType<{ source: string | null; mode: 'alpha' | 'alpha-inverted' | 'luma' | 'luma-inverted' }> = {
  type: 'fx.matte', title: 'Track matte', category: 'Effects', stage: 'layer',
  // nothing to see without it: the inspector asks for it (plan H1)
  needs: 'source',
  description: 'shows the layer only where another layer is: through text, a shape, a mask',
  props: {
    source: { type: 'layer', default: null, nullable: true, label: 'Matte layer', animatable: false, description: 'usually hidden; drawn at the same instant' },
    follow: { type: 'enum', default: 'frame', options: ['frame', 'layer'], label: 'Source', animatable: false, description: "frame: the source stays where it is in the frame; layer: it moves, turns, scales and tilts with this layer, as if placed inside it (its own position then counts from this layer's)" },
    mode: { type: 'enum', default: 'alpha', options: ['alpha', 'alpha-inverted', 'luma', 'luma-inverted'], label: 'Mode', animatable: false },
  },
  gl: {
    code: `vec4 effect(vec2 uv) {
  vec4 c = texture(uImage, uv), m = texture(u_source, uv);
  float luma = m.a > 0.0 ? dot(m.rgb / m.a, vec3(0.2126, 0.7152, 0.0722)) * m.a : 0.0;
  float k = u_mode < 0.5 ? m.a : u_mode < 1.5 ? 1.0 - m.a : u_mode < 2.5 ? luma : 1.0 - luma;
  return c * k;
}`,
  },
};

/**
 * Skin smoothing (docs/editing-roadmap.md, step 12): a surface blur that
 * keeps edges (each pixel averaged with its neighbours of a close colour
 * only, so pores and blemishes soften and the outlines stay), limited to a
 * mask layer (the skin the skin tool found, eyes, brows and mouth left out)
 * and to its strength.
 */
export const smooth: EffectType<{ mask: string | null; strength: number; radius: number; tolerance: number }> = {
  type: 'fx.smooth', title: 'Smooth skin', category: 'Effects', stage: 'layer',
  // what the menu sets, so that it shows at once (plan H1)
  added: { strength: 0.8, radius: 12 },
  description: 'softens the skin and keeps its edges: a surface blur where the mask is white (the skin tool makes it), eyes, brows and mouth left sharp',
  props: {
    mask: { type: 'layer', default: null, nullable: true, label: 'Skin mask', animatable: false, description: 'a layer white where the skin is (usually hidden, made by the skin tool); without one, the whole layer' },
    strength: { type: 'number', default: 0.35, min: 0, max: 1, step: 0.05, label: 'Strength', description: 'how much of the smoothed skin replaces the original: light by default, a face stays a face' },
    radius: { type: 'number', default: 6, min: 1, max: 24, step: 0.5, unit: 'px', label: 'Radius', description: 'the size of what is smoothed (pores, small marks)' },
    tolerance: { type: 'number', default: 0.08, min: 0.01, max: 0.4, step: 0.01, label: 'Tolerance', description: 'how different a neighbour\'s colour may be and still be averaged in: low keeps more edges' },
  },
  gl: {
    code: `vec4 effect(vec2 uv) {
  vec4 c = texture(uImage, uv);
  float m = 1.0;
  if (u_mask_set > 0.5) { vec4 k = texture(u_mask, uv); m = k.a > 0.0 ? dot(k.rgb / k.a, vec3(0.2126, 0.7152, 0.0722)) * k.a : 0.0; }
  float amount = clamp(u_strength, 0.0, 1.0) * m;
  if (amount <= 0.001 || c.a <= 0.0) return c;
  vec3 base = c.rgb / c.a;
  vec2 px = u_radius * uScale / uRes;
  vec3 sum = base;
  float wsum = 1.0;
  float tol2 = 2.0 * u_tolerance * u_tolerance;
  // 64 taps on a golden-angle spiral over the radius (no grid to beat against a fine pattern): near in space and in colour counts
  for (int i = 1; i <= 64; i++) {
    float r = sqrt(float(i) / 64.0), a = float(i) * 2.39996323;
    vec4 s = texture(uImage, uv + vec2(cos(a), sin(a)) * r * px);
    if (s.a <= 0.0) continue;
    vec3 sc = s.rgb / s.a, d = sc - base;
    float w = exp(-r * r * 2.0) * exp(-dot(d, d) / tol2);
    sum += sc * w;
    wsum += w;
  }
  vec3 smoothed = wsum > 0.0 ? sum / wsum : base;
  return vec4(mix(base, smoothed, amount) * c.a, c.a);
}`,
  },
};

/** a displacement: the pixels of the layer moved by the colours of another layer (red: x, green: y) */
export const displace: EffectType<{ source: string | null; amount: number }> = {
  type: 'fx.displace', title: 'Displacement', category: 'Effects', stage: 'layer',
  description: 'bends the layer with the colours of another layer: glass, heat haze, liquid',
  props: {
    source: { type: 'layer', default: null, nullable: true, label: 'Map layer', animatable: false, description: 'mid grey moves nothing; red pushes along x, green along y' },
    follow: { type: 'enum', default: 'frame', options: ['frame', 'layer'], label: 'Source', animatable: false, description: "frame: the source stays where it is in the frame; layer: it moves, turns, scales and tilts with this layer, as if placed inside it (its own position then counts from this layer's)" },
    amount: { type: 'number', default: 40, step: 1, unit: 'px', label: 'Amount' },
  },
  gl: {
    code: `vec4 effect(vec2 uv) {
  vec4 m = texture(u_source, uv);
  vec2 d = m.a > 0.0 ? (m.rg / m.a - 0.5) * 2.0 * m.a : vec2(0.0);
  return texture(uImage, uv + d * u_amount * uScale / uRes * vec2(1.0, -1.0));
}`,
  },
};

/** the layer's box in the frame's pixels, read from what it drew (its alpha), for the Canvas2D fallback of an effect that keys to it */
function drawnBox(ctx: CanvasRenderingContext2D): [number, number, number, number] {
  const W = ctx.canvas.width, H = ctx.canvas.height, step = Math.max(1, Math.round(Math.max(W, H) / 256));
  const d = ctx.getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) if (d[(y * W + x) * 4 + 3] > 8) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return x1 < 0 ? [0, 0, W, H] : [Math.max(0, x0 - step), Math.max(0, y0 - step), Math.min(W, x1 + step), Math.min(H, y1 + step)];
}

/**
 * A mirror (plan F14.5): one half of the layer reflected onto the other (left, right, top or bottom), or a
 * kaleidoscope: a wedge of it turned and reflected all the way round, its segments and turn animatable. It keys to
 * the layer's own box, so a picture anywhere in the frame is mirrored about its own middle.
 */
export const mirror: EffectType<{ mode: 'left' | 'right' | 'top' | 'bottom' | 'kaleidoscope'; segments: number; angle: number }> = {
  type: 'fx.mirror', title: 'Mirror', category: 'Distort', stage: 'layer',
  description: 'reflects one half of the layer onto the other, or turns a wedge of it into a kaleidoscope',
  props: {
    mode: { type: 'enum', default: 'left', options: ['left', 'right', 'top', 'bottom', 'kaleidoscope'], label: 'Mode', description: 'left: the left half reflected onto the right; kaleidoscope: a wedge repeated all the way round' },
    segments: { type: 'number', default: 6, min: 2, max: 24, step: 1, label: 'Segments', description: 'the kaleidoscope\'s wedges' },
    angle: { type: 'number', default: 0, step: 1, unit: 'deg', label: 'Turn', description: 'turns the kaleidoscope (animate it to make it spin)' },
  },
  gl: {
    code: `${KALEIDO}
vec4 effect(vec2 uv) {
  vec4 box = uBox.z > uBox.x ? uBox : vec4(0.0, 0.0, 1.0, 1.0);
  vec2 c = (box.xy + box.zw) * 0.5, hs = abs(box.zw - box.xy) * 0.5 * uRes;
  vec2 p = (uv - c) * uRes;
  int mode = int(u_mode + 0.5);
  if (mode == 0) p.x = -abs(p.x);
  else if (mode == 1) p.x = abs(p.x);
  else if (mode == 2) p.y = abs(p.y);
  else if (mode == 3) p.y = -abs(p.y);
  else {
    p = kaleido(p * min(hs.x, hs.y) / max(1.0, length(hs)), u_segments, radians(u_angle));
  }
  return texture(uImage, c + p / uRes);
}`,
  },
  canvas2d: {
    apply(ctx, p) {
      const [x0, y0, x1, y1] = drawnBox(ctx), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hw = (x1 - x0) / 2, hh = (y1 - y0) / 2;
      const copy = document.createElement('canvas');
      copy.width = ctx.canvas.width; copy.height = ctx.canvas.height;
      copy.getContext('2d')!.drawImage(ctx.canvas, 0, 0);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (p.mode !== 'kaleidoscope') {
        // the other half cleared, then the kept half drawn there flipped
        const across = p.mode === 'left' || p.mode === 'right', keepFirst = p.mode === 'left' || p.mode === 'top';
        ctx.beginPath();
        if (across) ctx.rect(keepFirst ? cx : x0, y0, hw, y1 - y0); else ctx.rect(x0, keepFirst ? cy : y0, x1 - x0, hh);
        ctx.clip();
        ctx.clearRect(0, 0, copy.width, copy.height);
        ctx.translate(cx, cy); ctx.scale(across ? -1 : 1, across ? 1 : -1); ctx.translate(-cx, -cy);
        ctx.drawImage(copy, 0, 0);
      } else {
        const n = Math.max(2, Math.round(p.segments)), seg = (2 * Math.PI) / n, turn = (p.angle * Math.PI) / 180, R = Math.hypot(hw, hh), k = Math.min(hw, hh) / Math.max(1, R);
        ctx.clearRect(0, 0, copy.width, copy.height);
        for (let i = 0; i < 2 * n; i++) {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(turn + (i * seg) / 2);
          if (i % 2) { ctx.rotate(seg / 2); ctx.scale(1, -1); }
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R + 2, -0.002, seg / 2 + 0.002); ctx.closePath(); ctx.clip();
          ctx.rotate(-turn); ctx.scale(k, k);
          ctx.drawImage(copy, -cx, -cy);
          ctx.restore();
        }
      }
      ctx.restore();
    },
  },
};

/**
 * Depth parallax: each pixel moves the way the composition camera would place
 * it at the depth its map shows (grey levels, bright = near), so a still
 * picture or a flat video gains a 2.5D relief as the camera moves. The
 * camera's own move of the layer is left out (`at`, the layer's depth), so
 * linking the camera's settings gives the exact camera math, per pixel.
 */
export const parallax: EffectType<{ source: string | null; plane: number; range: number; amount: number; perspective: number; zoom: number; at: number; pan: [number, number] }> = {
  type: 'fx.parallax', title: 'Depth parallax', category: 'Effects', stage: 'layer',
  // nothing to see without it: the inspector asks for it (plan H1)
  needs: 'source',
  description: 'a 2.5D relief from a depth map (the depth tool makes one): near grows, far shrinks as the camera moves',
  props: {
    source: { type: 'layer', default: null, nullable: true, label: 'Depth layer', animatable: false, description: 'usually hidden; grey levels, bright = near' },
    follow: { type: 'enum', default: 'frame', options: ['frame', 'layer'], label: 'Source', animatable: false, description: "frame: the source stays where it is in the frame; layer: it moves, turns, scales and tilts with this layer, as if placed inside it (its own position then counts from this layer's)" },
    plane: { type: 'number', default: 0.5, min: 0, max: 1, step: 0.01, label: 'Plane', description: 'the depth that stays as the layer is' },
    range: { type: 'number', default: 320, min: 0, step: 10, unit: 'px', label: 'Depth span', description: 'the map spans this many px of depth, from the plane back' },
    amount: { type: 'number', default: 1, min: 0, step: 0.05, unit: 'x', label: 'Strength' },
    perspective: { type: 'number', default: 1000, min: 50, step: 10, unit: 'px', label: 'Perspective', description: "the composition camera's: link to $comp.camera.perspective" },
    zoom: { type: 'number', default: 1, min: 0.05, step: 0.01, unit: 'x', label: 'Zoom', description: "the composition camera's: link to $comp.camera.zoom" },
    at: { type: 'number', default: 0, step: 10, unit: 'px', label: 'Layer depth', description: "the layer's own transform.depth, so the camera's move is not counted twice: link to it" },
    pan: { type: 'vec2', default: [0, 0], unit: 'px', label: 'Camera pan', description: "the composition camera's: link to $comp.camera.pan; a sideways move then shifts the near depths more than the far, as a tracking shot does" },
  },
  gl: {
    code: `// a point read mirrored past the picture's edge: a depth pushed out of the frame shows the picture's own texture, never a smeared edge
vec2 mirrored(vec2 p) { return 1.0 - abs(1.0 - abs(p)); }
vec4 effect(vec2 uv) {
  vec4 m = texture(u_source, uv);
  float d = m.a > 0.0 ? dot(m.rgb / m.a, vec3(0.2126, 0.7152, 0.0722)) : u_plane;
  float z = (u_plane - d) * u_range;
  float k = (z - u_at) / max(u_zoom * u_perspective, 1.0) * u_amount;
  // the camera's pan moves the far less than the near
  vec2 shift = vec2(u_pan.x, -u_pan.y) * uScale / uRes * k;
  // its push in grows the near around the middle, by as much as it zooms: at rest (zoom 1) the picture is the photo itself, a pan
  // alone grows nothing (a rock at the frame's edge pushed 120 px off the water left its outline echoed over it). The far is not
  // shrunk: the layer is drawn in the frame's size, and a far depth shrinking toward the middle reads past the frame's edge,
  // where there is only the mirror (a mountain mirrored into the sky)
  float grow = min(k * (1.0 - 1.0 / max(u_zoom, 0.05)), 0.0);
  return texture(uImage, mirrored(uv + (uv - 0.5) * grow - shift));
}`,
  },
};

/** a depth of field from a depth map: each pixel blurred by how far its depth sits from the focus */
export const depthBlur: EffectType<{ source: string | null; amount: number; focus: number }> = {
  type: 'fx.depthBlur', title: 'Depth blur', category: 'Effects', stage: 'layer',
  description: 'a depth of field from a depth map (the depth tool makes one): the focus stays sharp, the rest blurs by its distance',
  props: {
    source: { type: 'layer', default: null, nullable: true, label: 'Depth layer', animatable: false, description: 'usually hidden; grey levels, bright = near' },
    follow: { type: 'enum', default: 'frame', options: ['frame', 'layer'], label: 'Source', animatable: false, description: "frame: the source stays where it is in the frame; layer: it moves, turns, scales and tilts with this layer, as if placed inside it (its own position then counts from this layer's)" },
    amount: { type: 'number', default: 12, min: 0, step: 0.5, unit: 'px', label: 'Blur', description: 'the blur of the depths furthest from the focus' },
    focus: { type: 'number', default: 0.5, min: 0, max: 1, step: 0.01, label: 'Focus', description: 'the depth that stays sharp; animate it for a focus pull' },
  },
  gl: {
    code: `vec4 effect(vec2 uv) {
  vec4 m = texture(u_source, uv);
  float d = m.a > 0.0 ? dot(m.rgb / m.a, vec3(0.2126, 0.7152, 0.0722)) : u_focus;
  float r = u_amount * clamp(abs(d - u_focus) * 2.0, 0.0, 1.0) * uScale;
  vec2 s = vec2(1.0, uRes.x / uRes.y) * r / uRes;
  vec4 c = texture(uImage, uv) * 2.0;
  c += texture(uImage, uv + vec2(-0.326, -0.406) * s);
  c += texture(uImage, uv + vec2(-0.840, -0.074) * s);
  c += texture(uImage, uv + vec2(-0.696, 0.457) * s);
  c += texture(uImage, uv + vec2(-0.203, 0.621) * s);
  c += texture(uImage, uv + vec2(0.962, -0.195) * s);
  c += texture(uImage, uv + vec2(0.473, -0.480) * s);
  c += texture(uImage, uv + vec2(0.519, 0.767) * s);
  c += texture(uImage, uv + vec2(0.185, -0.893) * s);
  c += texture(uImage, uv + vec2(0.507, 0.064) * s);
  c += texture(uImage, uv + vec2(0.896, 0.412) * s);
  c += texture(uImage, uv + vec2(-0.322, -0.930) * s);
  c += texture(uImage, uv + vec2(-0.792, -0.598) * s);
  return c / 14.0;
}`,
  },
};

/** colour fringes towards the edges of the frame, like a lens */
export const chromatic: EffectType<{ amount: number }> = {
  type: 'look.chromatic', title: 'Chromatic aberration', category: 'Finishing', stage: 'finish',
  description: 'red and blue drift apart towards the edges, like a cheap lens or a glitch',
  props: { amount: { type: 'number', default: 4, min: 0, max: 60, step: 0.5, unit: 'px', label: 'Spread' } },
  gl: {
    code: `vec4 effect(vec2 uv) {
  vec2 dir = (uv - 0.5) * u_amount * uScale / uRes * 2.0;
  vec4 c = texture(uImage, uv);
  return vec4(texture(uImage, uv + dir).r, c.g, texture(uImage, uv - dir).b, c.a);
}`,
  },
};

/** directional optical motion blur across the whole frame: whip pans, fast cuts, kinetic speed peaks */
export const whip: EffectType<{ amount: number; angle: number }> = {
  type: 'look.whip', title: 'Whip blur', category: 'Finishing', stage: 'finish',
  // what the menu sets, so that it shows at once (plan H1)
  added: { amount: 40 },
  description: 'directional optical motion blur across the whole frame: animate on fast cuts, whip pans and camera punches',
  props: {
    amount: { type: 'number', default: 0, min: 0, max: 120, step: 0.5, unit: 'px', label: 'Amount' },
    angle: { type: 'number', default: 0, min: -180, max: 180, step: 1, unit: 'deg', label: 'Angle' },
  },
  gl: {
    code: `vec4 effect(vec2 uv) {
  if (u_amount <= 0.01) return texture(uImage, uv);
  float a = radians(u_angle);
  vec2 dir = vec2(cos(a), sin(a)) * (u_amount * uScale / uRes);
  vec4 sum = vec4(0.0);
  for (int i = -6; i <= 6; i++) {
    float k = float(i) / 6.0;
    sum += texture(uImage, clamp(uv + dir * k, 0.0, 1.0));
  }
  return sum / 13.0;
}`,
  },
};

/**
 * What an entrance or an exit does that is not a transformation (plan F2): a wipe, an iris, a blur,
 * letters typed, a glitch, a dissolve into particles, timed from the layer's in point (an entrance)
 * or its out point (an exit). Outside that time it is not drawn at all (idle), so the layer is
 * exactly itself. The animate tool writes it with the transform's motion modifiers.
 */
export const reveal: EffectType<{ role: 'in' | 'out'; kind: string; duration: number; delay: number; ease: string; direction: string; intensity: number; steps: number }> = {
  type: 'fx.reveal', title: 'Reveal', category: 'Effects', stage: 'layer',
  description: 'the layer appears (or goes) by a wipe, an iris, a blur, letters typed, a glitch or a dissolve, from its in point (or to its out point)',
  props: {
    role: { type: 'enum', default: 'in', options: ['in', 'out'], label: 'Role', animatable: false, description: 'in: from the in point; out: up to the out point' },
    kind: { type: 'enum', default: 'wipe', options: ['wipe', 'iris', 'blur', 'typewriter', 'glitch', 'dissolve'], label: 'Kind', animatable: false },
    duration: { type: 'number', default: 0.6, min: 0.01, step: 0.05, unit: 's', label: 'Duration', animatable: false },
    delay: { type: 'number', default: 0, min: 0, step: 0.05, unit: 's', label: 'Delay', animatable: false, description: 'after the in point (in), before the out point (out)' },
    ease: { type: 'enum', default: 'out', options: ['linear', 'in', 'out', 'inOut'], label: 'Curve', animatable: false },
    direction: { type: 'enum', default: 'left', options: ['left', 'right', 'up', 'down'], label: 'Direction', animatable: false, description: 'the side it comes from (wipe)' },
    intensity: { type: 'number', default: 1, min: 0, max: 4, step: 0.05, label: 'Intensity', animatable: false },
    steps: { type: 'number', default: 12, min: 1, max: 400, step: 1, label: 'Letters', animatable: false, description: 'typewriter: how many steps (the letters of a text)' },
  },
  // done (or not started): the layer as it is
  idle: (p, time, span) => {
    const d = Math.max(1e-6, p.duration), u = p.role === 'out' ? (span - p.delay - time) / d : (time - p.delay) / d;
    return u > 1 - 1e-9;
  },
  gl: {
    code: `float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float curve(float u) {
  int e = int(u_ease + 0.5);
  if (e == 0) return u;
  if (e == 1) return u * u * u;
  if (e == 2) return 1.0 - pow(1.0 - u, 3.0);
  return u < 0.5 ? 4.0 * u * u * u : 1.0 - pow(-2.0 * u + 2.0, 3.0) / 2.0;
}
vec4 effect(vec2 uv) {
  float d = max(u_duration, 0.000001);
  float u = u_role < 0.5 ? (uLayerTime - u_delay) / d : (uDuration - u_delay - uLayerTime) / d;
  vec4 c = texture(uImage, uv);
  if (u > 0.99999) return c;
  u = clamp(u, 0.0, 1.0);
  float e = curve(u);
  vec2 lo = uBox.xy, hi = uBox.zw, size = max(hi - lo, vec2(1e-4));
  vec2 q = (uv - lo) / size;
  int k = int(u_kind + 0.5);
  if (k == 0) {
    // wipe: an edge crossing from the side it comes from, soft by the intensity
    int dir = int(u_direction + 0.5);
    float s = dir == 0 ? q.x : dir == 1 ? 1.0 - q.x : dir == 2 ? 1.0 - q.y : q.y;
    float soft = 0.08 * u_intensity;
    float m = 1.0 - smoothstep(e * (1.0 + soft) - soft, e * (1.0 + soft), s);
    return c * m;
  }
  if (k == 1) {
    // iris: a circle opening from the middle of the layer
    vec2 px = (uv - (lo + hi) * 0.5) * uRes;
    float r = length(size * uRes) * 0.5, soft = 0.06 * u_intensity * r;
    float m = 1.0 - smoothstep(e * (r + soft) - soft, e * (r + soft), length(px));
    return c * m;
  }
  if (k == 2) {
    // blur: a ring of taps, wider while it is far from done, and fading in
    float rad = (1.0 - e) * 24.0 * u_intensity * uScale;
    vec4 sum = c;
    for (int i = 0; i < 16; i++) {
      float a = float(i) * 2.39996, rr = rad * sqrt((float(i) + 0.5) / 16.0);
      sum += texture(uImage, uv + vec2(cos(a), sin(a)) * rr / uRes);
    }
    return sum / 17.0 * e;
  }
  if (k == 3) {
    // typewriter: from left to right in as many steps as there are letters
    float n = max(1.0, u_steps), shown = floor(e * n + 0.0001) / n;
    return q.x < shown ? c : vec4(0.0);
  }
  if (k == 4) {
    // glitch: bands torn sideways, colours split, flickering in
    float away = 1.0 - e;
    float band = floor(q.y * 18.0), tick = floor(uLayerTime * 24.0);
    float r = hash2(vec2(band, tick + uSeed * 97.0));
    float shift = (r > 0.55 ? (r - 0.55) * 0.5 : 0.0) * away * u_intensity;
    vec2 off = vec2(shift * size.x, 0.0), split = vec2(0.012 * away * u_intensity * size.x, 0.0);
    vec4 g = texture(uImage, uv - off);
    vec4 o = vec4(texture(uImage, uv - off + split).r, g.g, texture(uImage, uv - off - split).b, g.a);
    float on = step(hash2(vec2(tick, uSeed * 31.0)) * 0.9, e);
    return o * max(on, e * e);
  }
  // dissolve: cells that gather from scattered places, each at its own moment
  float cell = max(2.0, 6.0 * uScale);
  vec2 id = floor(uv * uRes / cell);
  float r = hash2(id + uSeed * 13.0), s = clamp((e - r * 0.6) / 0.4, 0.0, 1.0);
  vec2 fly = (vec2(hash2(id + 3.1), hash2(id + 7.7)) - 0.5) * 2.0 * 80.0 * u_intensity * uScale * (1.0 - s);
  return texture(uImage, uv - fly / uRes) * s;
}`,
  },
};

/** a colour grade in linear light: exposure of the shadows and highlights, saturation, temperature */
export const grade: EffectType<{ lift: number; gain: number; saturation: number; temperature: number }> = {
  type: 'look.grade', title: 'Colour grade', category: 'Finishing', stage: 'finish',
  // what the menu sets, so that it shows at once (plan H1)
  added: { lift: 0.03, gain: 1.1, saturation: 1.2, temperature: 0.25 },
  description: 'warms or cools, lifts the shadows, tames the highlights and sets the saturation of the whole picture',
  props: {
    lift: { type: 'number', default: 0, min: -0.2, max: 0.2, step: 0.005, label: 'Shadows' },
    gain: { type: 'number', default: 1, min: 0, max: 2, step: 0.01, unit: 'x', label: 'Highlights' },
    saturation: { type: 'number', default: 1, min: 0, max: 2, step: 0.01, unit: 'x', label: 'Saturation' },
    temperature: { type: 'number', default: 0, min: -1, max: 1, step: 0.01, label: 'Temperature', description: 'negative cools, positive warms' },
  },
  gl: {
    code: `vec4 effect(vec2 uv) {
  vec4 c = texture(uImage, uv);
  if (c.a <= 0.0) return c;
  vec3 s = c.rgb / c.a;
  s = s * u_gain + u_lift * (1.0 - s);
  s *= vec3(1.0 + 0.12 * u_temperature, 1.0, 1.0 - 0.12 * u_temperature);
  float l = dot(s, vec3(0.2126, 0.7152, 0.0722));
  s = max(mix(vec3(l), s, u_saturation), 0.0);
  return vec4(s * c.a, c.a);
}`,
  },
};

/**
 * A transition between two shots that overlap: on the incoming layer, the
 * outgoing one (`from`) and its own picture mixed by `kind` over `duration`
 * seconds from its in point, then the incoming shot alone. Push, slide and
 * whip blur along their move; a luma wipe opens where a grey picture (`map`)
 * is dark first.
 */
/** the wipe patterns a luma wipe draws itself when it is given no picture (plan G10), in the order of the shader's */
export const WIPE_PATTERNS = ['ink', 'pour', 'smoke', 'brush', 'tear', 'fabric', 'shards', 'iris', 'clock', 'diamond', 'blinds', 'checker', 'dissolve', 'clouds', 'ripples', 'spiral', 'dots', 'diagonal', 'doors', 'cross', 'waves', 'honeycomb', 'cracks', 'bubbles'] as const;

export const transition: EffectType<{ from: string | null; kind: string; duration: number; direction: string; color: string; map: string | null; pattern: string; softness: number; blur: number; motion: [number, number]; motionZoom: number; sound: boolean }> = {
  type: 'fx.transition', title: 'Transition', category: 'Effects', stage: 'layer', transition: true,
  description: 'from the shot under it (from) to this one, over the overlap: crossfade, dip, push, slide, zoom, whip pan, luma wipe, glitch',
  props: {
    from: { type: 'layer', default: null, nullable: true, label: 'From', animatable: false, description: 'the outgoing shot, which this layer overlaps' },
    kind: { type: 'enum', default: 'crossfade', options: ['crossfade', 'dip', 'push', 'slide', 'zoom', 'whip', 'luma', 'glitch'], label: 'Kind', animatable: false },
    duration: { type: 'number', default: 0.5, min: 0.04, step: 0.01, unit: 's', label: 'Duration', animatable: false, description: "from the layer's in point" },
    direction: { type: 'enum', default: 'left', options: ['left', 'right', 'up', 'down'], label: 'Direction', animatable: false, description: 'where the move goes (push, slide, whip)' },
    color: { type: 'color', default: '#000000', label: 'Colour', description: 'the colour dipped to (dip)' },
    map: { type: 'layer', default: null, nullable: true, label: 'Wipe picture', animatable: false, format: 'picture', description: 'a grey picture or video of your own, usually hidden: dark opens first (luma)' },
    pattern: { type: 'enum', default: 'ink', options: [...WIPE_PATTERNS], label: 'Wipe pattern', animatable: false, description: 'what a luma wipe opens along when it is given no picture' },
    softness: { type: 'number', default: 0.1, min: 0, max: 1, step: 0.01, label: 'Softness', description: 'the edge of a luma wipe' },
    blur: { type: 'number', default: 1, min: 0, max: 3, step: 0.05, label: 'Motion blur', description: 'along the move (push, slide, whip, zoom): 1 is a camera\'s, the shutter open half of each frame' },
    motion: { type: 'vec2', default: [0, 0], label: 'Shot movement', animatable: false, description: 'the shots\' own movement at the cut, in pixels a second (the editor measures it): push, slide and whip go its way, push and slide at its speed' },
    motionZoom: { type: 'number', default: 0, step: 0.01, label: 'Shot zoom', animatable: false, description: 'how fast the shots grow at the cut, in times their size a second (the editor measures it): a zoom starts and ends at that pace' },
    sound: { type: 'bool', default: true, label: 'Sound crossfade', animatable: false, description: "the two shots' sounds cross with the picture" },
  },
  gl: {
    code: `float easeIO(float x) { return x < 0.5 ? 4.0 * x * x * x : 1.0 - pow(-2.0 * x + 2.0, 3.0) / 2.0; }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec4 pic(sampler2D s, vec2 uv) { return any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0))) ? vec4(0.0) : texture(s, uv); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s / 0.96875; }
float spread(float x, float lo, float hi) { return clamp((x - lo) / (hi - lo), 0.0, 1.0); }
// cells around p: the nearest centre's distance, the second's, and a number of its own
vec3 cells(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)), o = vec2(hash(i + g), hash(i + g + 19.19));
    float d = length(g + o - f);
    if (d < d1) { d2 = d1; d1 = d; id = hash(i + g + 7.7); } else if (d < d2) d2 = d;
  }
  return vec3(d1, d2, id);
}
// the grey a luma wipe opens along when it has no picture (plan G10): 0 opens first, 1 last; t is 0 at the top
float pattern(vec2 uv) {
  vec2 q = vec2((uv.x - 0.5) * uAspect, uv.y - 0.5);
  float r = clamp(length(q) / length(vec2(0.5 * uAspect, 0.5)), 0.0, 1.0), top = 1.0 - uv.y, PI = 3.14159265;
  int k = int(u_pattern + 0.5);
  if (k == 0) { vec2 p = q * 2.5; return clamp(mix(r, spread(fbm(p + 1.5 * vec2(fbm(p), fbm(p + 5.2))), 0.3, 0.7), 0.6), 0.0, 1.0); }
  if (k == 1) { float c = 0.6 * vnoise(vec2(uv.x * 11.0, 1.0)) + 0.4 * vnoise(vec2(uv.x * 37.0, 3.0)); return clamp(top * (0.45 + 0.55 * c) + 0.08 * c, 0.0, 1.0); }
  if (k == 2) { vec2 p = q * 1.8 + vec2(0.0, 2.0 * fbm(q * 1.3 + 3.1)); return clamp(0.5 * uv.y + 0.5 * spread(fbm(p), 0.3, 0.7), 0.0, 1.0); }
  if (k == 3) {
    float row = floor(top * 7.0), dir = mod(row, 2.0) < 0.5 ? uv.x : 1.0 - uv.x;
    float x = clamp(dir + (vnoise(vec2(uv.x * 3.0, top * 90.0)) - 0.5) * 0.3 + (vnoise(vec2(uv.x * 40.0, top * 300.0)) - 0.5) * 0.08, 0.0, 1.0);
    return (row + x) / 7.0;
  }
  if (k == 4) return clamp(0.5 + (uv.x - 0.5) * 0.85 + (vnoise(vec2(uv.y * 34.0, 0.0)) - 0.5) * 0.12 + (vnoise(vec2(uv.y * 6.0, 4.0)) - 0.5) * 0.3, 0.0, 1.0);
  if (k == 5) {
    vec2 g = q * 14.0, f = fract(g);
    float over = mod(floor(g.x) + floor(g.y), 2.0), thread = over > 0.5 ? abs(f.x - 0.5) : abs(f.y - 0.5);
    return clamp(0.75 * r + 0.5 * thread, 0.0, 1.0);
  }
  if (k == 6) return clamp(0.7 * cells(q * 5.0).z + 0.3 * r, 0.0, 1.0);
  if (k == 7) return r;
  if (k == 8) return (atan(q.x, q.y) + PI) / (2.0 * PI);
  if (k == 9) return clamp((abs(q.x) + abs(q.y)) / (0.5 * uAspect + 0.5), 0.0, 1.0);
  if (k == 10) return fract(top * 8.0);
  if (k == 11) { vec2 g = vec2(uv.x * uAspect, top) * 6.0, f = fract(g) - 0.5; return (mod(floor(g.x) + floor(g.y), 2.0) + max(abs(f.x), abs(f.y)) * 2.0) / 2.0; }
  if (k == 12) return hash(floor(uv * uRes / 2.0));
  if (k == 13) return spread(fbm(q * 3.0 + 2.0), 0.25, 0.75);
  if (k == 14) return clamp(0.85 * r + 0.15 * (0.5 + 0.5 * sin(r * 50.0)), 0.0, 1.0);
  if (k == 15) return clamp((r * 5.0 + (atan(q.y, q.x) + PI) / (2.0 * PI)) / 6.0, 0.0, 1.0);
  if (k == 16) { vec2 f = fract(q * 10.0) - 0.5; return clamp(0.8 * length(f) / 0.7072 + 0.2 * r, 0.0, 1.0); }
  if (k == 17) return clamp((uv.x + top) * 0.5, 0.0, 1.0);
  if (k == 18) return abs(uv.x - 0.5) * 2.0;
  if (k == 19) return clamp(min(abs(uv.x - 0.5), abs(uv.y - 0.5)) * 2.0, 0.0, 1.0);
  if (k == 20) return clamp(uv.x * 0.85 + 0.075 + sin(top * 18.0) * 0.075, 0.0, 1.0);
  if (k == 21) {
    vec2 s = vec2(1.0, 1.7320508), p = q * 8.0;
    vec4 hc = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
    vec4 h = vec4(p - hc.xy * s, p - (hc.zw + 0.5) * s);
    vec4 c = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? vec4(h.xy, hc.xy) : vec4(h.zw, hc.zw + 0.5);
    float inner = clamp(max(dot(abs(c.xy), s * 0.5), abs(c.x)) * 2.0, 0.0, 1.0);
    return clamp(0.7 * clamp(length(c.zw * s) / 8.0 / length(vec2(0.5 * uAspect, 0.5)), 0.0, 1.0) + 0.3 * inner, 0.0, 1.0);
  }
  if (k == 22) { vec3 c = cells(q * 6.0); return clamp(0.6 * clamp((c.y - c.x) * 2.5, 0.0, 1.0) + 0.4 * r, 0.0, 1.0); }
  vec3 c = cells(q * 5.0);
  return clamp(0.5 * clamp(c.x * 1.4, 0.0, 1.0) + 0.5 * c.z, 0.0, 1.0);
}
// where the move goes, in the picture's units: the shots' own movement when it has one (scaled to clear the frame), else the direction
vec2 way() {
  vec2 m = vec2(u_motion.x / uRes.x * uScale, -u_motion.y / uRes.y * uScale);
  if (length(m) > 0.0) return m / max(abs(m.x), abs(m.y));
  return u_direction < 0.5 ? vec2(-1.0, 0.0) : u_direction < 1.5 ? vec2(1.0, 0.0) : u_direction < 2.5 ? vec2(0.0, 1.0) : vec2(0.0, -1.0);
}
// a move from 0 to 1 that starts and ends at slope k (a cubic Hermite): k = 0 eases in and out, k = 1 is even
float paced(float p, float k) { float p2 = p * p, p3 = p2 * p; return (p3 - 2.0 * p2 + p) * k + (-2.0 * p3 + 3.0 * p2) + (p3 - p2) * k; }
float pacedSlope(float p, float k) { return (3.0 * p * p - 4.0 * p + 1.0) * k + (-6.0 * p * p + 6.0 * p) + (3.0 * p * p - 2.0 * p) * k; }
// the slope at the ends that keeps the shots' own pace: their speed over the window, in frames crossed
float pace(float perSecond) { return clamp(perSecond * u_duration, 0.0, 2.5); }
// frames per second (frame over time), and the span the shutter stays open for: half a frame, times the blur setting
// (none in the first and last few hundredths of the window, so its two ends stay the two shots exactly)
float shutter(float p) { float fps = uTime > 0.0 ? clamp(uFrame / uTime, 12.0, 120.0) : 30.0; return 0.5 * u_blur / fps * clamp(16.0 * min(p, 1.0 - p), 0.0, 1.0); }
// the two shots at a step e of a move along d (push: both move; slide: the new one over the old)
vec4 moved(vec2 uv, float e, vec2 d, bool both) {
  vec4 b = pic(uImage, uv - d * (e - 1.0));
  vec4 a = both ? pic(u_from, uv - d * e) : texture(u_from, uv);
  return b + a * (1.0 - b.a);
}
vec4 effect(vec2 uv) {
  float p = clamp(uLayerTime / max(u_duration, 0.001), 0.0, 1.0);
  vec4 b = texture(uImage, uv);
  if (p >= 1.0) return b;
  vec4 a = texture(u_from, uv);
  int k = int(u_kind + 0.5);
  if (k == 0) return mix(a, b, p);
  if (k == 1) { vec4 c = vec4(u_color.rgb * u_color.a, u_color.a); return p < 0.5 ? mix(a, c, p * 2.0) : mix(c, b, p * 2.0 - 1.0); }
  if (k == 2 || k == 3 || k == 5) {
    // the move: a whip hard in the middle; a push or a slide at the shots' own pace at its ends (eased when they hold)
    vec2 d = way();
    // the shots' speed in frames crossed per second, along the longer side of the move
    vec2 m = vec2(u_motion.x / uRes.x, u_motion.y / uRes.y) * uScale;
    float kk = pace(max(abs(m.x), abs(m.y)));
    float h = 2.0 * min(p, 1.0 - p);
    float e = k == 5 ? (p < 0.5 ? 0.5 * pow(h, 5.0) : 1.0 - 0.5 * pow(h, 5.0)) : kk > 0.0 ? paced(p, kk) : easeIO(p);
    float slope = k == 5 ? 5.0 * pow(h, 4.0) : kk > 0.0 ? pacedSlope(p, kk) : 3.0 * h * h;
    // blurred over what it crosses while the shutter is open (plan G11)
    float de = abs(slope) / max(u_duration, 0.001) * shutter(p);
    vec4 sum = vec4(0.0);
    for (int i = 0; i < 24; i++) sum += moved(uv, clamp(e + de * (float(i) / 23.0 - 0.5), 0.0, 1.0), d, k != 3);
    return sum / 24.0;
  }
  if (k == 4) {
    // at the shots' own pace of growing at its ends (the outgoing one grows by 0.6 over the window), blurred along it
    float kk = pace(max(u_motionZoom, 0.0) / 0.6), h = 2.0 * min(p, 1.0 - p);
    float e = kk > 0.0 ? paced(p, kk) : easeIO(p), de = (kk > 0.0 ? abs(pacedSlope(p, kk)) : 3.0 * h * h) / max(u_duration, 0.001) * shutter(p);
    vec2 c = uv - 0.5;
    vec4 sum = vec4(0.0);
    for (int i = 0; i < 8; i++) {
      float f = clamp(e + de * (float(i) / 7.0 - 0.5), 0.0, 1.0);
      vec4 za = texture(u_from, 0.5 + c / (1.0 + 0.6 * f)), zb = pic(uImage, 0.5 + c / (0.7 + 0.3 * f));
      // the incoming shot grows over the outgoing one: around it, the outgoing one alone (the shot is not drawn under)
      sum += mix(za, zb + za * (1.0 - zb.a), f);
    }
    return sum / 8.0;
  }
  if (k == 6) {
    // a picture of its own when it has one, else its pattern
    vec4 m = texture(u_map, uv);
    float luma = u_map_set > 0.5 ? (m.a > 0.0 ? dot(m.rgb / m.a, vec3(0.2126, 0.7152, 0.0722)) : 0.0) : pattern(uv);
    float s = max(u_softness, 0.001), w = smoothstep(luma - s, luma + s, p * (1.0 + 2.0 * s) - s);
    return mix(a, b, w);
  }
  // glitch: blocks of rows thrown aside and the colours split, hardest at the switch
  float g = 1.0 - abs(2.0 * p - 1.0), frame = floor(uLayerTime * 24.0);
  float row = floor(uv.y * 24.0), shift = (hash(vec2(row, frame)) - 0.5) * 0.12 * g * step(0.55, hash(vec2(frame, row + 7.0)));
  vec2 q = uv + vec2(shift, 0.0), split = vec2(0.012 * g, 0.0);
  vec4 r = p < 0.5 ? texture(u_from, q + split) : texture(uImage, q + split);
  vec4 c = p < 0.5 ? texture(u_from, q) : texture(uImage, q);
  vec4 bl = p < 0.5 ? texture(u_from, q - split) : texture(uImage, q - split);
  return vec4(r.r, c.g, bl.b, c.a);
}`,
  },
};

/**
 * A morph between two scenes (plan G9): on a composition layer that follows another (from), over the
 * overlap, the layers at the top of the two compositions paired by name or by the links written here are
 * carried from one scene to the other, the rest dissolving. Drawn by the renderer (it reads both scenes);
 * where none can, the incoming scene shows as it is.
 */
export const morph: EffectType<{ from: string | null; duration: number; links: string }> = {
  type: 'fx.morph', title: 'Morph', category: 'Transitions', stage: 'layer', transition: true,
  description: 'between two scenes, the layers of the same name carried from one to the other: place, size, turn, colour, shape; the rest dissolves',
  props: {
    from: { type: 'layer', default: null, nullable: true, label: 'From', animatable: false, description: 'the scene before, a composition layer this one overlaps' },
    duration: { type: 'number', default: 1, min: 0.04, step: 0.01, unit: 's', label: 'Duration', animatable: false, description: "from the layer's in point" },
    links: { type: 'string', default: '', label: 'Pairs', animatable: false, description: 'layers paired by hand, a layer of the scene before = one of this scene: "logo = mark, title = heading"; the others by the same name' },
  },
  canvas2d: { apply() { /* the renderer draws it from the two scenes (canvas2d.ts, morph) */ } },
};

/**
 * A chroma key: the layer made transparent where its colour is near the key
 * colour, measured on the chroma alone (Cb, Cr in BT.709), so a green screen
 * in shade keys like one in light. Spill takes the key's colour out of what
 * stays (green fringes on hair), choke eats the matte's edge, matte shows it.
 */
export const key: EffectType<{ color: string; tolerance: number; softness: number; spill: number; choke: number; view: 'result' | 'matte' }> = {
  type: 'fx.key', title: 'Chroma key', category: 'Effects', stage: 'layer',
  description: 'a green or blue screen made transparent, its spill taken out of the edges',
  props: {
    color: { type: 'color', default: '#00B140', label: 'Key colour', description: 'the screen colour: pick it in the viewport' },
    tolerance: { type: 'number', default: 0.12, min: 0, max: 1, step: 0.005, label: 'Tolerance', description: 'how far from the key a colour still goes' },
    softness: { type: 'number', default: 0.08, min: 0, max: 1, step: 0.005, label: 'Softness', description: 'the width of the edge between kept and gone' },
    spill: { type: 'number', default: 0.6, min: 0, max: 1, step: 0.01, label: 'Spill', description: 'how much of the key colour is taken out of what stays' },
    choke: { type: 'number', default: 0, min: 0, max: 20, step: 0.5, unit: 'px', label: 'Choke', description: 'eats the edge of the matte' },
    view: { type: 'enum', default: 'result', options: ['result', 'matte'], label: 'View', animatable: false, description: 'matte: white kept, black gone, to judge the key' },
  },
  gl: {
    code: `vec2 chroma(vec3 c) { return vec2(-0.1146 * c.r - 0.3854 * c.g + 0.5 * c.b, 0.5 * c.r - 0.4542 * c.g - 0.0458 * c.b); }
vec3 straight(vec4 p) { return p.a > 0.0 ? p.rgb / p.a : vec3(0.0); }
// the key's own channel (green, blue or red) and how far it stands above the two others: a screen when it stands well above
int screenChannel() { vec3 s = u_color.rgb; return s.g >= s.r && s.g >= s.b ? 1 : s.b >= s.r ? 2 : 0; }
float excess(vec3 c, int ch) { return ch == 1 ? c.g - max(c.r, c.b) : ch == 2 ? c.b - max(c.r, c.g) : c.r - max(c.g, c.b); }
float kept(vec2 uv, vec2 k) {
  vec4 p = texture(uImage, uv);
  vec3 c = straight(p);
  int ch = screenChannel();
  float screen = excess(u_color.rgb, ch);
  if (screen > 0.15) {
    // a green or blue screen, by colour difference: how much of the screen's excess the pixel has is how much of the
    // screen it holds, so a hair or a hand in motion blur is as transparent as it is mixed
    float raw = 1.0 - clamp(excess(c, ch) / screen, 0.0, 1.0);
    return p.a * clamp((raw - u_tolerance) / max(max(u_softness, 0.0001) * 4.0, 0.0001), 0.0, 1.0);
  }
  float d = length(chroma(c) - k);
  return p.a * smoothstep(u_tolerance, u_tolerance + max(u_softness, 0.0001), d);
}
vec4 effect(vec2 uv) {
  vec4 p = texture(uImage, uv);
  vec3 c = straight(p);
  vec2 k = chroma(u_color.rgb);
  float a = kept(uv, k);
  if (u_choke > 0.0) {
    // the matte eroded: the least kept of eight looks around, choke pixels away
    vec2 r = u_choke * uScale / uRes;
    for (int i = 0; i < 8; i++) {
      float t = float(i) * 0.785398;
      a = min(a, kept(uv + vec2(cos(t), sin(t)) * r, k));
    }
  }
  if (u_view > 0.5) return vec4(vec3(a), 1.0);
  // an edge half kept (hair, a hand in motion blur) is the subject mixed with the screen: the screen's share taken out,
  // so its colour is the subject's, without a green or olive fringe
  float m = p.a > 0.0 ? clamp(a / p.a, 0.0, 1.0) : 0.0;
  if (m < 0.999) c = clamp((c - (1.0 - m) * u_color.rgb) / max(m, 0.2), 0.0, 1.0);
  // spill: the part of the colour's chroma that goes the key's way, taken out (its brightness kept)
  vec2 dir = length(k) > 0.0001 ? normalize(k) : vec2(0.0), q = chroma(c);
  float toward = max(0.0, dot(q, dir)) * u_spill;
  vec2 q2 = q - dir * toward;
  float y = dot(c, vec3(0.2126, 0.7152, 0.0722));
  vec3 rgb = clamp(vec3(y + 1.5748 * q2.y, y - 0.1873 * q2.x - 0.4681 * q2.y, y + 1.8556 * q2.x), 0.0, 1.0);
  return vec4(rgb * a, a);
}`,
  },
};

/** a LUT: the colours of the layer through a .cube table (a grade, a log footage's conversion), at a strength */
export const lut: EffectType<{ lut: string | null; strength: number }> = {
  type: 'fx.lut', title: 'LUT', category: 'Colour', stage: 'layer',
  // nothing to see without it: the inspector asks for it (plan H1)
  needs: 'lut',
  description: 'the colours through a .cube table: a look, or the conversion of log footage',
  props: {
    lut: { type: 'asset', default: null, nullable: true, assetType: 'lut', label: 'LUT', animatable: false, description: 'a .cube file imported into the project' },
    strength: { type: 'number', default: 1, min: 0, max: 1, step: 0.01, label: 'Strength' },
  },
  gl: {
    dither: true,
    code: `vec4 effect(vec2 uv) {
  vec4 p = texture(uImage, uv);
  if (u_lut_size < 2.0 || p.a <= 0.0) return p;
  vec3 c = p.rgb / p.a;
  vec3 x = clamp((c - u_lut_min) / max(u_lut_max - u_lut_min, vec3(0.00001)), 0.0, 1.0);
  // the centres of the table's first and last cells, so its ends are read exactly
  vec3 g = texture(u_lut, x * (u_lut_size - 1.0) / u_lut_size + 0.5 / u_lut_size).rgb;
  return vec4(mix(c, g, u_strength) * p.a, p.a);
}`,
  },
};

const IDENTITY = { v: [[0, 0], [1, 1]], closed: false };

/** tone curves: the master curve on the three channels, then one curve each for red, green and blue */
export const curves: EffectType<{ master: unknown; red: unknown; green: unknown; blue: unknown; strength: number }> = {
  type: 'fx.curves', title: 'Curves', category: 'Colour', stage: 'layer',
  // what the menu sets, so that it shows at once (plan H1)
  added: { master: { v: [[0, 0], [0.25, 0.16], [0.75, 0.86], [1, 1]], closed: false } },
  description: 'tone curves: contrast, a lifted black, a colour cast, by points on a curve',
  props: {
    master: { type: 'path', format: 'curve', default: IDENTITY, label: 'Master', description: 'the brightness: points from 0 (black) to 1 (white)' },
    red: { type: 'path', format: 'curve', default: IDENTITY, label: 'Red' },
    green: { type: 'path', format: 'curve', default: IDENTITY, label: 'Green' },
    blue: { type: 'path', format: 'curve', default: IDENTITY, label: 'Blue' },
    strength: { type: 'number', default: 1, min: 0, max: 1, step: 0.01, label: 'Strength' },
  },
  gl: {
    dither: true,
    code: `float through(sampler2D curve, float x) { return texture(curve, vec2(clamp(x, 0.0, 1.0) * (255.0 / 256.0) + 0.5 / 256.0, 0.5)).r; }
vec4 effect(vec2 uv) {
  vec4 p = texture(uImage, uv);
  if (p.a <= 0.0) return p;
  vec3 c = p.rgb / p.a;
  vec3 m = vec3(through(u_master, c.r), through(u_master, c.g), through(u_master, c.b));
  vec3 g = vec3(through(u_red, m.r), through(u_green, m.g), through(u_blue, m.b));
  return vec4(mix(c, g, u_strength) * p.a, p.a);
}`,
  },
};

const W0: [number, number] = [0, 0];

/**
 * Colour wheels: lift (the shadows), gamma (the mid tones) and gain (the
 * highlights), each a hue and an amount (a point on its wheel: its angle,
 * its distance from the centre) and a level, as a colourist grades.
 */
export const wheels: EffectType<{ lift: [number, number]; liftLevel: number; gamma: [number, number]; gammaLevel: number; gain: [number, number]; gainLevel: number }> = {
  type: 'fx.wheels', title: 'Colour wheels', category: 'Colour', stage: 'layer',
  // what the menu sets, so that it shows at once (plan H1)
  added: { lift: [-0.06, 0.1], gain: [0.12, -0.05], gainLevel: 0.05 },
  description: 'lift, gamma and gain: the shadows, the mid tones and the highlights pushed toward a colour, and their levels',
  props: {
    lift: { type: 'vec2', format: 'wheel', default: W0, label: 'Lift', group: 'Shadows', description: 'the colour the shadows lean toward' },
    liftLevel: { type: 'number', default: 0, min: -0.5, max: 0.5, step: 0.005, label: 'Lift level', group: 'Shadows', description: 'raises (or crushes) the blacks' },
    gamma: { type: 'vec2', format: 'wheel', default: W0, label: 'Gamma', group: 'Mid tones', description: 'the colour the mid tones lean toward' },
    gammaLevel: { type: 'number', default: 0, min: -0.8, max: 0.8, step: 0.005, label: 'Gamma level', group: 'Mid tones', description: 'brightens (or darkens) the mid tones' },
    gain: { type: 'vec2', format: 'wheel', default: W0, label: 'Gain', group: 'Highlights', description: 'the colour the highlights lean toward' },
    gainLevel: { type: 'number', default: 0, min: -1, max: 1, step: 0.005, label: 'Gain level', group: 'Highlights', description: 'brightens (or dims) the whites' },
  },
  gl: {
    dither: true,
    code: `${WHEEL_GLSL}
vec4 effect(vec2 uv) {
  vec4 p = texture(uImage, uv);
  if (p.a <= 0.0) return p;
  vec3 c = p.rgb / p.a;
  vec3 lift = u_liftLevel + wheelTint(u_lift) * 0.25;
  vec3 gain = 1.0 + u_gainLevel + wheelTint(u_gain) * 0.5;
  vec3 gamma = max(vec3(0.05), 1.0 + u_gammaLevel + wheelTint(u_gamma) * 0.5);
  vec3 o = clamp(gain * (c + lift * (1.0 - c)), 0.0, 1.0);
  return vec4(pow(o, 1.0 / gamma) * p.a, p.a);
}`,
  },
};
