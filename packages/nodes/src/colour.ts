// Colour corrections (plan H12): levels, a channel mixer, colour balance, temperature, invert, colour
// replacement, selective colour, bleach bypass, cross processing and skin tones. Each works on the layer's
// straight colour, in linear light where light is mixed and in the screen's values where the tool has always
// worked on them (levels, curves of a cross process), with the shared colour GLSL of the grading effects.

import type { EffectType, PropSchema } from '@tramme/core';
import { COLOUR_GLSL } from './grading.ts';

const num = (d: number, label: string, group: string | undefined, o: Partial<PropSchema[string]> = {}): PropSchema[string] =>
  ({ type: 'number', default: d, step: 0.01, label, ...(group ? { group } : {}), ...o }) as PropSchema[string];
const amount = num(1, 'Amount', undefined, { min: 0, max: 1 });

/** the picture's straight colour at uv, changed by `body` (which sets `vec3 c` from `vec3 c` and may read `vec4 p`), mixed by u_amount when the effect has one, back premultiplied */
const wrap = (body: string, head = '', mix = true) => `${COLOUR_GLSL}${head}
vec4 effect(vec2 uv) {
  vec4 p = straight(texture(uImage, uv));
  if (p.a <= 0.0) return vec4(0.0);
  vec3 c = p.rgb, c0 = p.rgb;
  ${body}
  c = clamp(${mix ? 'mix(c0, c, u_amount)' : 'c'}, 0.0, 1.0);
  return vec4(c * p.a, p.a);
}`;

const CHANNELS = ['All', 'Red', 'Green', 'Blue'] as const;
const levelProps: PropSchema = Object.fromEntries(CHANNELS.flatMap((ch) => {
  const k = ch === 'All' ? '' : ch.toLowerCase();
  const name = (s: string) => (k ? k + s[0].toUpperCase() + s.slice(1) : s);
  return [
    [name('inBlack'), num(0, 'Input black', ch, { min: 0, max: 1, description: 'what is this dark or darker becomes black' })],
    [name('inWhite'), num(1, 'Input white', ch, { min: 0, max: 1, description: 'what is this bright or brighter becomes white' })],
    [name('gamma'), num(1, 'Gamma', ch, { min: 0.1, max: 10, description: 'above 1 lightens the mid tones, below darkens them' })],
    [name('outBlack'), num(0, 'Output black', ch, { min: 0, max: 1 })],
    [name('outWhite'), num(1, 'Output white', ch, { min: 0, max: 1 })],
  ];
}));

export const levels: EffectType = {
  type: 'fx.levels', title: 'Levels', category: 'Colour', stage: 'layer',
  description: 'sets where black and white sit and how bright the mid tones are, for the whole picture and for each of red, green and blue',
  added: { inBlack: 0.06, inWhite: 0.94 },
  props: levelProps,
  gl: {
    dither: true,
    code: wrap(`c = vec3(lv(c.r, u_redInBlack, u_redInWhite, u_redGamma, u_redOutBlack, u_redOutWhite), lv(c.g, u_greenInBlack, u_greenInWhite, u_greenGamma, u_greenOutBlack, u_greenOutWhite), lv(c.b, u_blueInBlack, u_blueInWhite, u_blueGamma, u_blueOutBlack, u_blueOutWhite));
  c = vec3(lv(c.r, u_inBlack, u_inWhite, u_gamma, u_outBlack, u_outWhite), lv(c.g, u_inBlack, u_inWhite, u_gamma, u_outBlack, u_outWhite), lv(c.b, u_inBlack, u_inWhite, u_gamma, u_outBlack, u_outWhite));`,
    `float lv(float v, float ib, float iw, float g, float ob, float ow) { float x = clamp((v - ib) / max(iw - ib, 1e-4), 0.0, 1.0); return mix(ob, ow, pow(x, 1.0 / max(g, 0.01))); }`, false),
  },
};

const MIX: [string, string, number][] = (['Red', 'Green', 'Blue'] as const).flatMap((out) => (['Red', 'Green', 'Blue'] as const).map((src): [string, string, number] => [`${out.toLowerCase()}From${src}`, out, out === src ? 1 : 0]));

export const channelMixer: EffectType = {
  type: 'fx.channelMixer', title: 'Channel mixer', category: 'Colour', stage: 'layer',
  description: 'makes each of red, green and blue from a mix of the three: swaps channels, warms or cools by their balance, or a black and white of your own recipe',
  added: { redFromGreen: 0.2, blueFromBlue: 0.85 },
  props: {
    ...Object.fromEntries(MIX.map(([k, out, d]) => [k, num(d, `From ${k.slice(k.indexOf('From') + 4).toLowerCase()}`, out, { min: -2, max: 2 })])),
    monochrome: { type: 'bool', default: false, label: 'Monochrome', description: 'a black and white made by the red row: red, green and blue in those parts' },
    amount,
  },
  gl: {
    dither: true,
    code: wrap(`vec3 l = toLinear(c);
  vec3 o = vec3(dot(l, vec3(u_redFromRed, u_redFromGreen, u_redFromBlue)), dot(l, vec3(u_greenFromRed, u_greenFromGreen, u_greenFromBlue)), dot(l, vec3(u_blueFromRed, u_blueFromGreen, u_blueFromBlue)));
  if (u_monochrome > 0.5) o = vec3(o.r);
  c = toScreen(o);`),
  },
};

const RANGES = ['Shadows', 'Midtones', 'Highlights'] as const;
export const colorBalance: EffectType = {
  type: 'fx.colorBalance', title: 'Colour balance', category: 'Colour', stage: 'layer',
  description: 'leans the shadows, the mid tones and the highlights each toward red or cyan, green or magenta, blue or yellow',
  added: { highlightsRed: 0.4, shadowsBlue: 0.4 },
  props: {
    ...Object.fromEntries(RANGES.flatMap((r) => {
      const k = r.toLowerCase();
      return [
        [`${k}Red`, num(0, 'Cyan to red', r, { min: -1, max: 1 })],
        [`${k}Green`, num(0, 'Magenta to green', r, { min: -1, max: 1 })],
        [`${k}Blue`, num(0, 'Yellow to blue', r, { min: -1, max: 1 })],
      ];
    })),
    preserve: { type: 'bool', default: true, label: 'Keep brightness', description: 'the colour changes, the brightness stays' },
    amount,
  },
  gl: {
    dither: true,
    code: wrap(`float y = dot(c, LUMA);
  // each range's weight: the shadows below the middle, the highlights above, the mid tones around it
  float ws = 1.0 - smoothstep(0.0, 0.5, y), wh = smoothstep(0.5, 1.0, y), wm = 1.0 - abs(y - 0.5) * 2.0;
  vec3 shift = ws * vec3(u_shadowsRed, u_shadowsGreen, u_shadowsBlue) + wm * vec3(u_midtonesRed, u_midtonesGreen, u_midtonesBlue) + wh * vec3(u_highlightsRed, u_highlightsGreen, u_highlightsBlue);
  c = c + shift * 0.3;
  if (u_preserve > 0.5) c = c + (y - dot(c, LUMA));`),
  },
};

export const temperature: EffectType = {
  type: 'fx.temperature', title: 'Temperature', category: 'Colour', stage: 'layer',
  description: 'warms or cools the picture, and leans it to green or magenta, as a white balance does: the brightness kept',
  added: { temperature: 0.3 },
  props: {
    temperature: num(0, 'Temperature', undefined, { min: -1, max: 1, description: 'negative cools, positive warms' }),
    tint: num(0, 'Tint', undefined, { min: -1, max: 1, description: 'negative toward green, positive toward magenta' }),
    amount,
  },
  gl: { dither: true, code: wrap('c = toScreen(whiteBalance(u_temperature, u_tint) * toLinear(c));') },
};

export const invert: EffectType = {
  type: 'fx.invert', title: 'Invert', category: 'Colour', stage: 'layer',
  description: 'turns the colours to their opposites, as a negative: all of them, only the brightness (the hues kept), or one channel',
  props: {
    channel: { type: 'enum', default: 'rgb', options: ['rgb', 'luminance', 'red', 'green', 'blue'], label: 'Channels', animatable: false },
    amount,
  },
  gl: {
    code: wrap(`if (u_channel < 0.5) c = 1.0 - c;
  else if (u_channel < 1.5) { vec3 lab = oklab(toLinear(c)); lab.x = 1.0 - lab.x; c = toScreen(fromOklab(lab)); }
  else if (u_channel < 2.5) c.r = 1.0 - c.r;
  else if (u_channel < 3.5) c.g = 1.0 - c.g;
  else c.b = 1.0 - c.b;`),
  },
};

/** how much a colour (lightness, chroma, hue) is near a picked one, 0 to 1, by hue and chroma first and lightness a little */
const NEAR = `float nearness(vec3 l, vec3 k, float range, float softness) {
  float dh = abs(wrapAngle(l.z - k.z)) * min(l.y, k.y) / 0.12, dc = abs(l.y - k.y) / 0.12, dl = abs(l.x - k.x) * 0.5;
  float d = sqrt(dh * dh + dc * dc + dl * dl);
  return 1.0 - smoothstep(range * (1.0 - softness), range * (1.0 + softness) + 1e-4, d);
}`;

export const replaceColor: EffectType = {
  type: 'fx.replaceColor', title: 'Replace colour', category: 'Colour', stage: 'layer',
  description: 'turns one colour into another (a red car blue, a shirt in the brand\'s colour), its light and shade kept',
  props: {
    color: { type: 'color', default: '#D93A2B', label: 'Colour', description: 'the colour to replace: pick it on the picture' },
    to: { type: 'color', default: '#2B6FD9', label: 'With' },
    range: num(0.5, 'Range', undefined, { min: 0, max: 2, description: 'how far from the colour the replacement reaches' }),
    softness: num(0.5, 'Softness', undefined, { min: 0, max: 1 }),
    amount,
  },
  gl: {
    dither: true,
    code: wrap(`vec3 l = lch(oklab(toLinear(c))), k = lch(oklab(toLinear(u_color.rgb))), t = lch(oklab(toLinear(u_to.rgb)));
  float w = nearness(l, k, u_range, u_softness);
  // the new hue and chroma, scaled as this pixel's chroma is to the picked one's; the lightness moved by the difference of the two colours
  vec3 n = vec3(clamp(l.x + t.x - k.x, 0.0, 1.0), t.y * clamp(l.y / max(k.y, 1e-3), 0.0, 2.0), t.z);
  c = mix(c, toScreen(fromOklab(fromLch(n))), w);`, NEAR),
  },
};

const SELECTIVE = ['reds', 'yellows', 'greens', 'cyans', 'blues', 'magentas', 'whites', 'neutrals', 'blacks'] as const;
const INKS = ['cyan', 'magenta', 'yellow', 'black'] as const;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export const selectiveColor: EffectType = {
  type: 'fx.selectiveColor', title: 'Selective colour', category: 'Colour', stage: 'layer',
  description: 'adds or takes away cyan, magenta, yellow and black in one family of colours at a time (the reds, the blues, the whites, the neutrals…), as a printer corrects',
  added: { redsYellow: 0.3, bluesCyan: 0.3 },
  props: {
    ...Object.fromEntries(SELECTIVE.flatMap((r) => INKS.map((i) => [`${r}${cap(i)}`, num(0, cap(i), cap(r), { min: -1, max: 1 })]))),
    relative: { type: 'bool', default: true, label: 'Relative', description: 'by how much of each ink is there already; off: the same amount everywhere' },
    amount,
  },
  gl: {
    dither: true,
    code: wrap(`float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), sat = mx - mn;
  // the share of each family: the six hues by where the colour falls between them, the whites, neutrals and blacks by brightness, all weighted by how coloured it is
  float h = 0.0;
  if (sat > 1e-4) { h = mx == c.r ? mod((c.g - c.b) / sat, 6.0) : mx == c.g ? (c.b - c.r) / sat + 2.0 : (c.r - c.g) / sat + 4.0; }
  float w[9];
  for (int i = 0; i < 6; i++) { float d = abs(mod(h - float(i) * 1.0 + 3.0, 6.0) - 3.0); w[i] = sat * max(0.0, 1.0 - d); }
  float y = dot(c, LUMA);
  w[6] = smoothstep(0.5, 1.0, mn); w[7] = (1.0 - sat) * (1.0 - abs(y - 0.5) * 2.0); w[8] = 1.0 - smoothstep(0.0, 0.5, mx);
  vec4 ink = vec4(0.0);
  ${SELECTIVE.map((r, i) => `ink += w[${i}] * vec4(${INKS.map((k) => `u_${r}${cap(k)}`).join(', ')});`).join('\n  ')}
  // cyan takes red away, magenta green, yellow blue, black all three; relative: by how much of the ink the colour holds already
  vec3 cmy = 1.0 - c;
  vec3 d = ink.xyz + ink.w;
  vec3 room = mix(cmy, c, step(0.0, d));
  c = c - d * (u_relative > 0.5 ? room : vec3(1.0));`),
  },
};

export const bleach: EffectType = {
  type: 'fx.bleach', title: 'Bleach bypass', category: 'Colour', stage: 'layer',
  description: 'the silver left in the film: colours washed out, contrast hard, a gritty war-film look',
  added: { amount: 0.8 },
  props: { amount: num(0.6, 'Amount', undefined, { min: 0, max: 1 }) },
  gl: {
    dither: true,
    code: wrap(`float y = dot(c, LUMA);
  // the picture laid over its own grey in overlay: contrast up, colour down
  vec3 g = vec3(y), o = mix(2.0 * c * g, 1.0 - 2.0 * (1.0 - c) * (1.0 - g), step(0.5, g));
  c = mix(o, vec3(dot(o, LUMA)), 0.35);`),
  },
};

export const crossProcess: EffectType = {
  type: 'fx.crossProcess', title: 'Cross process', category: 'Colour', stage: 'layer',
  description: 'slide film developed as negative: hard greens and yellows, cyan shadows, blown highlights, the look of a lomography print',
  added: { amount: 0.8 },
  props: { amount: num(0.7, 'Amount', undefined, { min: 0, max: 1 }) },
  gl: {
    dither: true,
    code: wrap(`// each channel through its own curve: red and green steep in the middle, blue flattened and lifted
  vec3 s = c * c * (3.0 - 2.0 * c);
  c = vec3(mix(c.r, s.r, 0.9), mix(c.g, s.g * 1.05 + 0.02, 0.8), c.b * 0.6 + 0.2);
  c = mix(c, c * vec3(1.05, 1.08, 0.88) + vec3(0.0, 0.02, 0.0), smoothstep(0.4, 1.0, dot(c, LUMA)));`),
  },
};

export const skinTone: EffectType = {
  type: 'fx.skinTone', title: 'Skin tones', category: 'Colour', stage: 'layer',
  description: 'brings the skins back to their line (the one the vectorscope shows): hues near skin drawn toward it, the rest left alone',
  added: { amount: 0.7 },
  props: {
    hue: num(60, 'Skin hue', undefined, { min: 0, max: 120, step: 1, unit: 'deg', description: 'the line skins sit on, in OKLab hue: about 60' }),
    range: num(35, 'Range', undefined, { min: 5, max: 90, step: 1, unit: 'deg', description: 'how far from the line a hue still counts as skin' }),
    amount: num(0.5, 'Amount', undefined, { min: 0, max: 1, description: 'how far they are drawn toward it' }),
    smooth: num(0, 'Even out', undefined, { min: 0, max: 1, description: 'evens out the saturation of the skins too' }),
  },
  gl: {
    dither: true,
    code: wrap(`vec3 l = lch(oklab(toLinear(c)));
  float line = radians(u_hue), d = wrapAngle(l.z - line), r = radians(u_range);
  // a skin has some colour and is neither black nor white; the nearer the line, the more it counts
  float w = (1.0 - smoothstep(r * 0.6, r, abs(d))) * smoothstep(0.02, 0.05, l.y) * smoothstep(0.15, 0.3, l.x) * (1.0 - smoothstep(0.92, 0.99, l.x));
  l.z = line + d * (1.0 - w * u_amount);
  l.y = mix(l.y, 0.085, w * u_smooth);
  c = toScreen(fromOklab(fromLch(l)));`, '', false),
  },
};

export const COLOUR_FX = [levels, channelMixer, colorBalance, temperature, invert, replaceColor, selectiveColor, bleach, crossProcess, skinTone];
