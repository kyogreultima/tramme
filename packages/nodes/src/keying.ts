// Mattes and keys (plan H13): tightening a matte (and steadying it over time), feathering an edge inward, the
// background's light wrapping onto the subject, keys by brightness, by difference with a clean plate and by up to
// four picked colours, and masks drawn by a gradient or by a depth map. A mask by a layer or by an image is the
// track matte (fx.matte) with that layer as its source.

import type { EffectType } from '@tramme/core';

/** the straight colour of a premultiplied pixel */
const STRAIGHT = 'vec3 unmul(vec4 p) { return p.a > 0.0 ? p.rgb / p.a : vec3(0.0); }';
const px = (d: number, label: string, o: Record<string, unknown> = {}) => ({ type: 'number' as const, default: d, step: 0.5, unit: 'px' as const, label, ...o });
const unit = (d: number, label: string, o: Record<string, unknown> = {}) => ({ type: 'number' as const, default: d, min: 0, max: 1, step: 0.01, label, ...o });
const view = { type: 'enum' as const, default: 'result', options: ['result', 'matte'], label: 'View', animatable: false, description: 'matte: white kept, black gone, to judge it' };
/** the result, or the matte in black and white */
const SHOW = 'vec4 shown(vec4 p, float a) { return u_view > 0.5 ? vec4(vec3(a), 1.0) : vec4(unmul(p) * a, a); }';

export const matteChoke: EffectType<{ choke: number; feather: number; smooth: number; view: string; frames: string | null }> = {
  type: 'fx.matteChoke', title: 'Matte choke', category: 'Keying', stage: 'layer',
  description: 'tightens or spreads the edge of a keyed or cut-out layer, softens it, and steadies a matte that crawls from one frame to the next; after the key',
  added: { choke: 1, feather: 1 },
  props: {
    choke: px(0, 'Choke', { min: -30, max: 30, description: 'eats into the edge; below 0 spreads it' }),
    feather: px(0, 'Feather', { min: 0, max: 40, description: 'how soft the edge is' }),
    smooth: unit(0, 'Steady', { description: 'blends the matte with the three frames before it, so a crawling edge holds still' }),
    view,
    frames: { type: 'layer', default: null, nullable: true, label: 'Frames', animatable: false, hidden: true, reads: 'frames' },
  },
  frames: (p, t, fps) => (p.smooth > 0 ? [1, 2, 3].map((i) => t - i / fps) : []),
  canvas2d: { reach: (p) => Math.max(0, -p.choke) + p.feather * 2 },
  gl: {
    passes: [
      // the matte eroded (the least of a ring of looks) or dilated (the most), and blended with the ones before
      { code: `#include <frames>
vec4 effect(vec2 uv) {
  float a = texture(uImage, uv).a, r = abs(u_choke) * uScale;
  if (r > 0.25) for (int ring = 1; ring <= 2; ring++) for (int i = 0; i < 16; i++) {
    float t = float(i) * 0.3926991, k = r * float(ring) / 2.0;
    float b = texture(uImage, uv + vec2(cos(t), sin(t)) * k / uRes).a;
    a = u_choke > 0.0 ? min(a, b) : max(a, b);
  }
  if (u_frames_grid.z > 0.5) {
    float past = 0.0;
    for (int i = 0; i < 3; i++) past += frameOf(u_frames, u_frames_grid, float(i), uv).a;
    a = mix(a, (a + past) / (1.0 + u_frames_grid.z), u_smooth);
  }
  return vec4(a);
}` },
      { code: `#include <blur>
vec4 effect(vec2 uv) { return blur1d(uImage, uv, vec2(1.0, 0.0), u_feather * uScale * 0.5, uRes); }` },
      { code: `#include <blur>
${STRAIGHT}
${SHOW}
vec4 effect(vec2 uv) {
  vec4 s = texture(uSource, uv);
  // where the matte spread past the layer, the colour of what is around
  if (s.a < 0.99) { float r = (abs(u_choke) + u_feather) * uScale + 1.0; for (int i = 0; i < 16; i++) { float t = float(i) * 0.3926991; s += texture(uSource, uv + vec2(cos(t), sin(t)) * r / uRes) * 0.25; } }
  return shown(s, clamp(blur1d(uImage, uv, vec2(0.0, 1.0), u_feather * uScale * 0.5, uRes).a, 0.0, 1.0));
}` },
    ],
  },
};

export const edgeFeather: EffectType<{ feather: number }> = {
  type: 'fx.edgeFeather', title: 'Edge feather', category: 'Keying', stage: 'layer',
  description: 'softens the layer\'s edge inward, so it melts into what is behind it without growing past its outline',
  added: { feather: 12 },
  props: { feather: px(8, 'Feather', { min: 0, max: 200, description: 'how far in from the edge it fades' }) },
  canvas2d: { reach: () => 0 },
  gl: {
    passes: [
      { code: `#include <blur>
vec4 effect(vec2 uv) { return vec4(blur1d(uImage, uv, vec2(1.0, 0.0), u_feather * uScale * 0.5, uRes).a); }` },
      { code: `#include <blur>
vec4 effect(vec2 uv) {
  // the blurred outline is a half at the edge and whole well inside: the layer kept from the half up, eased
  float b = blur1d(uImage, uv, vec2(0.0, 1.0), u_feather * uScale * 0.5, uRes).a;
  return texture(uSource, uv) * smoothstep(0.5, 1.0, b);
}` },
    ],
  },
};

export const lightWrap: EffectType<{ width: number; strength: number; under: string | null }> = {
  type: 'fx.lightWrap', title: 'Light wrap', category: 'Keying', stage: 'layer',
  description: 'the light of what is behind the layer spills over its edge, so a keyed subject sits in its background instead of being pasted on it',
  added: { strength: 0.8 },
  props: {
    width: px(12, 'Width', { min: 1, max: 100, description: 'how far in from the edge the light reaches' }),
    strength: unit(0.6, 'Strength'),
    under: { type: 'layer', default: null, nullable: true, label: 'Under', animatable: false, hidden: true, reads: 'under' },
  },
  canvas2d: { reach: () => 0 },
  gl: {
    passes: [
      // the background and the layer's outline blurred together: rgb the background, alpha the outline
      { code: `#include <blur>
vec4 effect(vec2 uv) { float s = u_width * uScale * 0.5; return vec4(u_under_set > 0.5 ? blur1d(u_under, uv, vec2(1.0, 0.0), s, uRes).rgb : vec3(0.0), blur1d(uSource, uv, vec2(1.0, 0.0), s, uRes).a); }` },
      { code: `#include <blur>
vec4 effect(vec2 uv) { return blur1d(uImage, uv, vec2(0.0, 1.0), u_width * uScale * 0.5, uRes); }` },
      { code: `vec4 effect(vec2 uv) {
  vec4 c = texture(uSource, uv), b = texture(uImage, uv);
  // inside the layer, near its edge (where the blurred outline falls short of whole), the background screened over it
  float e = c.a * clamp((1.0 - b.a) * 2.0, 0.0, 1.0) * u_strength;
  return vec4(c.rgb + (c.a - c.rgb) * clamp(b.rgb, 0.0, 1.0) * e, c.a);
}` },
    ],
  },
};

export const keyLuma: EffectType<{ keep: 'keepBright' | 'keepDark'; threshold: number; softness: number; view: string }> = {
  type: 'fx.keyLuma', title: 'Luma key', category: 'Keying', stage: 'layer',
  description: 'makes the dark (or the bright) parts transparent: fire, smoke or sparks shot on black, a logo on white',
  props: {
    keep: { type: 'enum', default: 'keepBright', options: ['keepBright', 'keepDark'], label: 'Keeps', animatable: false, description: 'the bright: the dark goes; the dark: the bright goes' },
    threshold: unit(0.25, 'Threshold', { description: 'where it starts to go' }),
    softness: unit(0.2, 'Softness'),
    view,
  },
  gl: {
    code: `${STRAIGHT}
${SHOW}
vec4 effect(vec2 uv) {
  vec4 p = texture(uImage, uv);
  float y = dot(unmul(p), vec3(0.2126, 0.7152, 0.0722)), k = smoothstep(u_threshold, u_threshold + max(u_softness, 1e-3), y);
  return shown(p, p.a * (u_keep > 0.5 ? 1.0 - k : k));
}`,
  },
};

export const keyDifference: EffectType<{ source: string | null; tolerance: number; softness: number; view: string }> = {
  type: 'fx.keyDifference', title: 'Difference key', category: 'Keying', stage: 'layer',
  description: 'makes transparent what is the same as a clean plate (the empty set, shot without the subject): what came in stays',
  needs: 'source',
  props: {
    source: { type: 'layer', default: null, nullable: true, label: 'Clean plate', animatable: false, description: 'the same shot without the subject, usually hidden' },
    tolerance: unit(0.08, 'Tolerance', { description: 'how different a pixel must be to stay' }),
    softness: unit(0.08, 'Softness'),
    view,
  },
  gl: {
    code: `${STRAIGHT}
${SHOW}
vec4 effect(vec2 uv) {
  vec4 p = texture(uImage, uv), q = texture(u_source, uv);
  float d = u_source_set > 0.5 ? length(unmul(p) - unmul(q)) / 1.7320508 : 1.0;
  return shown(p, p.a * smoothstep(u_tolerance, u_tolerance + max(u_softness, 1e-3), d));
}`,
  },
};

export const colorKeyMulti: EffectType<{ color1: string; color2: string; color3: string; color4: string; tolerance: number; softness: number; view: string }> = {
  type: 'fx.colorKeyMulti', title: 'Colour key', category: 'Keying', stage: 'layer',
  description: 'makes up to four picked colours transparent: an uneven screen, a backdrop of several colours',
  props: {
    color1: { type: 'color', default: '#00B140', label: 'Colour 1', description: 'pick it on the picture' },
    color2: { type: 'color', default: '#00000000', label: 'Colour 2', description: 'left transparent: not used' },
    color3: { type: 'color', default: '#00000000', label: 'Colour 3' },
    color4: { type: 'color', default: '#00000000', label: 'Colour 4' },
    tolerance: unit(0.1, 'Tolerance'),
    softness: unit(0.08, 'Softness'),
    view,
  },
  gl: {
    code: `#include <color>
${STRAIGHT}
${SHOW}
float away(vec3 lab, vec4 k) { return k.a < 0.5 ? 9.0 : length(lab - linearToOklab(srgbToLinear(k.rgb))) / 0.4; }
vec4 effect(vec2 uv) {
  vec4 p = texture(uImage, uv);
  vec3 lab = linearToOklab(srgbToLinear(unmul(p)));
  float d = min(min(away(lab, u_color1), away(lab, u_color2)), min(away(lab, u_color3), away(lab, u_color4)));
  return shown(p, p.a * smoothstep(u_tolerance, u_tolerance + max(u_softness, 1e-3), d));
}`,
  },
};

export const gradientMask: EffectType<{ kind: 'linear' | 'radial'; from: [number, number]; to: [number, number]; invert: boolean }> = {
  type: 'fx.gradientMask', title: 'Gradient mask', category: 'Keying', stage: 'layer',
  description: 'fades the layer out along a line or out from a point: a sky that melts away, a vignette on one layer',
  props: {
    kind: { type: 'enum', default: 'linear', options: ['linear', 'radial'], label: 'Kind', animatable: false },
    from: { type: 'vec2', default: [0.5, 0.3], label: 'Shown at', description: 'in the layer\'s box: fully shown there (the centre of a radial one)' },
    to: { type: 'vec2', default: [0.5, 0.9], label: 'Gone at', description: 'in the layer\'s box: fully gone there' },
    invert: { type: 'bool', default: false, label: 'Invert' },
  },
  handles: (p) => [{ prop: 'from', at: p.from }, { prop: 'to', at: p.to }],
  gl: {
    code: `vec4 effect(vec2 uv) {
  // the two points from the layer's box to pixels (uBox is in uv, y up), so a radial one stays round
  vec2 q = uv * uRes, a = vec2(mix(uBox.x, uBox.z, u_from.x), mix(uBox.w, uBox.y, u_from.y)) * uRes, b = vec2(mix(uBox.x, uBox.z, u_to.x), mix(uBox.w, uBox.y, u_to.y)) * uRes;
  float k = u_kind < 0.5 ? dot(q - a, b - a) / max(dot(b - a, b - a), 1e-3) : length(q - a) / max(length(b - a), 1e-3);
  k = smoothstep(0.0, 1.0, clamp(k, 0.0, 1.0));
  return texture(uImage, uv) * (u_invert > 0.5 ? k : 1.0 - k);
}`,
  },
};

export const depthMask: EffectType<{ source: string | null; near: number; far: number; softness: number; invert: boolean }> = {
  type: 'fx.depthMask', title: 'Depth mask', category: 'Keying', stage: 'layer',
  description: 'keeps only what lies within a band of distance on a depth map (the depth tool makes one): the subject without its background, or the background alone',
  needs: 'source',
  props: {
    source: { type: 'layer', default: null, nullable: true, label: 'Depth layer', animatable: false, description: 'usually hidden; grey levels, bright = near' },
    near: unit(1, 'Nearest', { description: 'the nearest depth kept (1 the nearest of all)' }),
    far: unit(0.5, 'Furthest', { description: 'the furthest depth kept' }),
    softness: unit(0.05, 'Softness'),
    invert: { type: 'bool', default: false, label: 'Invert', description: 'keeps what lies outside the band' },
  },
  gl: {
    code: `vec4 effect(vec2 uv) {
  vec4 m = texture(u_source, uv);
  float d = m.a > 0.0 ? dot(m.rgb / m.a, vec3(0.2126, 0.7152, 0.0722)) : 0.0, s = max(u_softness, 1e-3);
  float lo = min(u_near, u_far), hi = max(u_near, u_far);
  float k = smoothstep(lo - s, lo, d) * (1.0 - smoothstep(hi, hi + s, d));
  if (u_source_set < 0.5) k = 1.0;
  return texture(uImage, uv) * (u_invert > 0.5 ? 1.0 - k : k);
}`,
  },
};

export const KEYING = [matteChoke, edgeFeather, lightWrap, keyLuma, keyDifference, colorKeyMulti, gradientMask, depthMask];
