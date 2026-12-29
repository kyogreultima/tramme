// Text styles (plan F4): a look for a text layer in one gesture. Each names an open family of the catalogue (brought
// into the project when the style is laid on), a weight and a spacing, the project's colours, the layer's own
// settings (outlines, a background, a marker), effects, and an entrance that goes with it. Every length is a share
// of the layer's type size, so a style fits a caption as well as a poster. Laying a style on keeps the words.

import { applyOps, pointer, withTextAnimation, type Op, type Registry, type Layer, type TextAnimator, type ToolContext, type ToolType, type TrammeDoc } from '@tramme/core';
import { loadCatalogue } from './typefaces/catalogue.ts';
import { findFamily } from './typefaces/search.ts';
import { bringTypeface } from './typefaces/tools.ts';
import { style as kitStyle } from './recipes.ts';
import { freshId, isToolAsset, linkedTransform, siblingsOf } from './model.ts';

/** the project's colours a style is drawn in: its accent, its second accent, its ink, its plate */
export interface StyleColours { accent: string; accent2: string; ink: string; plate: string }

export interface TextStyle {
  id: string;
  title: string;
  description: string;
  /** the family of the catalogue the style is set in (its name) */
  font?: string;
  weight?: number;
  italic?: boolean;
  /** letter spacing, in em */
  tracking?: number;
  lineHeight?: number;
  /** the layer's settings, lengths given in em of its size (`em(x)` gives pixels) */
  props?: (em: (x: number) => number, c: StyleColours) => Record<string, unknown>;
  effects?: (em: (x: number) => number, c: StyleColours) => { type: string; props?: Record<string, unknown> }[];
  /** the entrance that goes with it, one of the text animations */
  entrance?: string;
  /** the style takes the layer's colours away from the project's: the text's colour itself */
  color?: (c: StyleColours) => string | Record<string, unknown>;
  /**
   * a layer laid beside the text: `fill`, a picture or footage of the project seen through the letters (the text hidden,
   * serving as its matte); `cut`, the letters cut out of the text's own background (a hidden copy of the letters as
   * the matte)
   */
  partner?: 'fill' | 'cut';
}

/** what a style sets that the layer keeps otherwise: every setting a style may give, reset where the new one gives none */
export const STYLE_PROPS = ['color', 'stroke', 'strokeWidth', 'strokePosition', 'strokeJoin', 'stroke2', 'stroke2Width', 'box', 'boxRadius', 'boxMode', 'padding', 'highlight', 'underline', 'underlineWidth', 'underlineOffset', 'underlineColor', 'tracking', 'weight', 'italic', 'lineHeight'] as const;

const gold = (from: string, to: string, mid?: string) => ({ type: 'linear', from: [0, -40], to: [0, 10], stops: mid ? [[0, from], [0.5, mid], [1, to]] : [[0, from], [1, to]] });

export const TEXT_STYLES: TextStyle[] = [
  {
    id: 'neon', title: 'Neon', description: 'tubes of light in three colours, a slow flicker', font: 'Tilt Neon', weight: 400, tracking: 0.02,
    color: () => '#FFF6FD',
    effects: (em, c) => [{ type: 'fx.neon', props: { color: c.accent, glow: em(0.22), intensity: 1.4, flicker: 0.15 } }, { type: 'fx.glow', props: { color: c.accent2, radius: em(0.5), strength: 1.2 } }],
    entrance: 'random-letters',
  },
  {
    id: 'outline', title: 'Outline', description: 'the letters drawn as one line, hollow inside', font: 'Archivo Black', weight: 400, tracking: 0.01,
    props: (em, c) => ({ stroke: c.ink, strokeWidth: em(0.035), strokePosition: 'front' }),
    color: () => 'rgba(0,0,0,0)', entrance: 'fade-letters',
  },
  {
    id: 'double-outline', title: 'Double outline', description: 'two outlines around the letters, in the accent and the ink', font: 'Bungee', weight: 400,
    props: (em, c) => ({ stroke: c.plate, strokeWidth: em(0.05), stroke2: c.accent, stroke2Width: em(0.07), strokePosition: 'behind' }),
    color: (c) => c.ink, entrance: 'pop-letters',
  },
  {
    id: 'long-shadow', title: 'Long shadow', description: 'a flat shadow running far to the bottom right', font: 'Anton', weight: 400, tracking: 0.02,
    effects: (em, c) => [{ type: 'fx.longShadow', props: { angle: 45, length: em(1.6), color: c.accent, fade: 0.6 } }],
    color: (c) => c.ink, entrance: 'slide-words',
  },
  {
    id: 'retro-extrude', title: 'Retro extrusion', description: 'letters lifted off the page in depth, as on a seventies sleeve', font: 'Shrikhand', weight: 400,
    effects: (em, c) => [{ type: 'fx.extrude', props: { depth: em(0.35), angle: 135, color: c.accent, color2: c.accent2 } }],
    color: () => '#FFF3D6', entrance: 'drop-letters',
  },
  {
    id: 'chrome', title: 'Chrome', description: 'polished metal: a sky above the horizon line, a ground below it, a light that sweeps', font: 'Monoton', weight: 400,
    color: () => gold('#E9F6FF', '#3B4756', '#6F8AA6'),
    effects: (em) => [{ type: 'fx.bevel', props: { size: em(0.06), angle: 120, depth: 1 } }, { type: 'fx.lightSweep', props: { angle: 20, width: 0.12, duration: 1.2, repeat: 2, delay: 0.4, color: '#FFFFFF', strength: 0.9 } }],
    entrance: 'tracking-in',
  },
  {
    id: 'gold', title: 'Gold', description: 'warm gold with an engraved edge and a glint', font: 'Cinzel', weight: 700, tracking: 0.08,
    color: () => gold('#FFF2B5', '#8A5A12', '#E2B13C'),
    effects: (em) => [{ type: 'fx.bevel', props: { size: em(0.05), angle: 120, depth: 0.8 } }, { type: 'fx.shimmer', props: { angle: 15, width: 0.3, speed: 0.6, strength: 0.35 } }],
    entrance: 'blur-in',
  },
  {
    id: 'glass', title: 'Glass', description: 'clear letters with a bright rim and a soft inner light', font: 'Unbounded', weight: 600,
    color: () => 'rgba(255,255,255,0.28)',
    props: (em) => ({ stroke: 'rgba(255,255,255,0.85)', strokeWidth: em(0.015), strokePosition: 'front' }),
    effects: (em) => [{ type: 'fx.innerGlow', props: { color: '#FFFFFF', size: em(0.12), strength: 0.6 } }, { type: 'fx.shadow', props: { color: 'rgba(0,0,0,0.25)', blur: em(0.25), offset: [0, em(0.06)] } }],
    entrance: 'blur-in',
  },
  {
    id: 'sticker', title: 'Sticker', description: 'cut out of a sticker sheet: a white border and a drop shadow', font: 'Fredoka', weight: 700,
    effects: (em) => [{ type: 'fx.sticker', props: { width: em(0.12), color: '#FFFFFF', shadow: 0.4 } }],
    color: (c) => c.accent, entrance: 'pop-letters',
  },
  {
    id: 'chalk', title: 'Chalk', description: 'written with chalk on a board: dusty, slightly broken', font: 'Gloria Hallelujah', weight: 400,
    color: () => 'rgba(245,245,240,0.92)',
    effects: (em) => [{ type: 'fx.turbulence', props: { amount: em(0.025), size: em(0.4), speed: 0, detail: 4 } }, { type: 'fx.dither', props: { method: 'blueNoise', levels: 3, palette: 'colour', size: 1 } }],
    entrance: 'typewriter',
  },
  {
    id: 'typewriter', title: 'Typewriter', description: 'struck letter by letter on a sheet of paper, the ink uneven', font: 'Special Elite', weight: 400,
    props: (em) => ({ box: '#F4EFE3', boxMode: 'block', padding: em(0.25) }),
    color: () => '#1E1E1E',
    effects: (em) => [{ type: 'fx.turbulence', props: { amount: em(0.008), size: em(0.15), speed: 0, detail: 2 } }],
    entrance: 'typewriter',
  },
  {
    id: 'label', title: 'Label', description: 'a tight label in the accent behind each line', font: 'Space Grotesk', weight: 700, tracking: 0.01,
    props: (em, c) => ({ box: c.accent, boxMode: 'line', padding: em(0.18), boxRadius: em(0.08) }),
    color: (c) => c.plate, entrance: 'slide-words',
  },
  {
    id: 'highlighter', title: 'Highlighter', description: 'a marker stroke drawn across the lower half of the words', font: 'Inter', weight: 700,
    props: (em, c) => ({ highlight: c.accent2 }),
    color: (c) => c.plate, entrance: 'word-by-word',
  },
  {
    id: 'stamp', title: 'Stamp', description: 'inked by a rubber stamp: worn edges, a frame around it', font: 'Black Ops One', weight: 400, tracking: 0.06,
    props: (em) => ({ stroke: '#C8102E', strokeWidth: em(0.02), strokePosition: 'front', box: null }),
    color: () => '#C8102E',
    effects: (em) => [{ type: 'fx.turbulence', props: { amount: em(0.02), size: em(0.2), speed: 0, detail: 3 } }, { type: 'fx.outline', props: { width: em(0.08), position: 'outside', color: '#C8102E' } }],
    entrance: 'pop-letters',
  },
  {
    id: 'animated-gradient', title: 'Animated gradient', description: 'colours flowing through the letters', font: 'Syne', weight: 800,
    color: (c) => c.ink,
    effects: (_em, c) => [{ type: 'fx.gradientOverlay', props: { kind: 'linear', from: c.accent, to: c.accent2, angle: { $k: [{ t: 0, v: 0 }, { t: 4, v: 360 }], $mod: [{ type: 'loop', mode: 'cycle' }] } as unknown as number, opacity: 1, mode: 'normal' } }],
    entrance: 'colour-in',
  },
  {
    id: 'glitch', title: 'Glitch', description: 'a broken signal: blocks that slip, colours that split', font: 'Chakra Petch', weight: 700,
    color: (c) => c.ink,
    effects: (em) => [{ type: 'fx.glitch', props: { blocks: 0.5, lines: 0.4, rate: 1.5, length: 0.2, colour: 0.7 } }, { type: 'fx.rgbSplit', props: { amount: em(0.04), angle: 0 } }],
    entrance: 'random-letters',
  },
  {
    id: 'vhs', title: 'VHS', description: 'a worn tape: smeared colour, a jitter, scan lines', font: 'VT323', weight: 400, tracking: 0.04,
    color: (c) => c.ink,
    effects: (em) => [{ type: 'fx.vhs', props: { smear: em(0.06), chroma: em(0.05), jitter: 1.5, noise: 0.3 } }, { type: 'fx.scanlines', props: { spacing: Math.max(2, Math.round(em(0.05))), strength: 0.35 } }],
    entrance: 'typewriter',
  },
  {
    id: 'pixel', title: 'Pixel', description: 'an old game screen\'s letters, square by square', font: 'Press Start 2P', weight: 400,
    color: (c) => c.accent2,
    effects: (em) => [{ type: 'fx.pixelate', props: { size: Math.max(2, Math.round(em(0.06))), shape: 'square' } }, { type: 'fx.shadow', props: { color: 'rgba(0,0,0,0.6)', blur: 0, offset: [em(0.06), em(0.06)] } }],
    entrance: 'random-letters',
  },
  {
    id: 'comic', title: 'Comic book', description: 'inked and dotted like a page of a comic', font: 'Bangers', weight: 400, tracking: 0.03,
    props: (em) => ({ stroke: '#111111', strokeWidth: em(0.06), strokePosition: 'behind' }),
    color: () => '#FFD23F',
    effects: (em) => [{ type: 'fx.halftone', props: { cell: Math.max(3, Math.round(em(0.08))), angle: 45, mode: 'dots', ink: '#E63946', paper: '#FFD23F', amount: 0.35 } }, { type: 'fx.shadow', props: { color: '#111111', blur: 0, offset: [em(0.07), em(0.07)] } }],
    entrance: 'pop-letters',
  },
  {
    id: 'magazine', title: 'Magazine', description: 'a cover line: a high-contrast serif, tight, in italics', font: 'Playfair Display', weight: 800, italic: true, tracking: -0.02, lineHeight: 1.05,
    color: (c) => c.ink, entrance: 'lines-rise',
  },
  {
    id: 'swiss', title: 'Swiss minimal', description: 'a plain grotesque, tight and set flush left, nothing else', font: 'Inter', weight: 600, tracking: -0.03, lineHeight: 1.05,
    props: () => ({ align: 'left' }),
    color: (c) => c.ink, entrance: 'lines-rise',
  },
  {
    id: 'media-fill', title: 'Picture fill', description: 'the letters filled with a picture or footage of the project, or with flowing colour when it has none', font: 'Anton', weight: 400, tracking: 0.01, lineHeight: 0.95,
    partner: 'fill', entrance: 'lines-rise',
  },
  {
    id: 'knockout', title: 'Knockout', description: 'the letters cut out of a solid plate, the picture behind seen through them', font: 'Archivo Black', weight: 400, tracking: 0.02,
    props: (em, c) => ({ box: c.ink, boxMode: 'block', padding: em(0.3), boxRadius: em(0.06) }),
    color: (c) => c.ink, partner: 'cut',
  },
  {
    id: 'sport', title: 'Sport condensed', description: 'tall condensed letters in italics, a hard shadow, the speed of a scoreboard', font: 'Barlow Condensed', weight: 800, italic: true, tracking: 0.01, lineHeight: 0.92,
    props: (em, c) => ({ stroke: c.plate, strokeWidth: em(0.04), strokePosition: 'behind' }),
    color: (c) => c.ink,
    effects: (em, c) => [{ type: 'fx.shadow', props: { color: c.accent, blur: 0, offset: [em(0.06), em(0.05)] } }],
    entrance: 'skew-in',
  },
  {
    id: 'luxury', title: 'Luxury', description: 'a fine light serif, widely spaced, in ivory, slow to appear', font: 'Cormorant Garamond', weight: 300, tracking: 0.22, lineHeight: 1.25,
    color: () => '#F3EBDD',
    effects: (em) => [{ type: 'fx.glow', props: { color: '#E8D3A8', radius: em(0.3), strength: 0.35 } }],
    entrance: 'tracking-in',
  },
  {
    id: 'handwritten', title: 'Handwritten', description: 'a quick hand with a felt pen, written word by word', font: 'Caveat', weight: 600, tracking: 0, lineHeight: 1.1,
    color: (c) => c.ink, entrance: 'word-by-word',
  },
  {
    id: 'creator-bold', title: 'Creator bold', description: 'a short-video caption: heavy white letters, a thick black outline, a soft shadow', font: 'Montserrat', weight: 900, lineHeight: 1.05,
    props: (em) => ({ stroke: '#000000', strokeWidth: em(0.12), strokePosition: 'behind', strokeJoin: 'round' }),
    color: () => '#FFFFFF',
    effects: (em) => [{ type: 'fx.shadow', props: { color: 'rgba(0,0,0,0.45)', blur: em(0.12), offset: [0, em(0.05)] } }],
    entrance: 'pop-letters',
  },
  {
    id: 'creator-boxed', title: 'Creator boxed', description: 'black words on a rounded white box behind each line', font: 'Poppins', weight: 600,
    props: (em) => ({ box: '#FFFFFF', boxMode: 'line', padding: em(0.22), boxRadius: em(0.25) }),
    color: () => '#111111', entrance: 'lines-rise',
  },
  {
    id: 'creator-pill', title: 'Creator pill', description: 'each word on its own pill of the accent', font: 'Rubik', weight: 700,
    props: (em, c) => ({ box: c.accent, boxMode: 'word', padding: em(0.16), boxRadius: em(0.5) }),
    color: () => '#FFFFFF', entrance: 'word-by-word',
  },
  {
    id: 'creator-pop', title: 'Creator pop', description: 'round heavy letters in the second accent, a dark outline and a bounce', font: 'Nunito', weight: 900,
    props: (em) => ({ stroke: '#1A1A1A', strokeWidth: em(0.08), strokePosition: 'behind', strokeJoin: 'round' }),
    color: (c) => c.accent2, entrance: 'drop-letters',
  },
  {
    id: 'creator-soft', title: 'Creator soft', description: 'plain white words on a soft dark haze, easy on the eye', font: 'Lexend', weight: 500,
    color: () => '#FFFFFF',
    effects: (em) => [{ type: 'fx.shadow', props: { color: 'rgba(0,0,0,0.75)', blur: em(0.45), offset: [0, 0] } }],
    entrance: 'blur-in',
  },
  {
    id: 'creator-meme', title: 'Creator meme', description: 'tall white block letters with a black outline, the joke format', font: 'Anton', weight: 400, tracking: 0.02,
    props: (em) => ({ stroke: '#000000', strokeWidth: em(0.07), strokePosition: 'behind' }),
    color: () => '#FFFFFF', entrance: 'fade-letters',
  },
  {
    id: 'creator-glow', title: 'Creator glow', description: 'bright letters with a coloured halo, for a night clip', font: 'Rubik', weight: 800,
    color: () => '#FFFFFF',
    effects: (em, c) => [{ type: 'fx.glow', props: { color: c.accent, radius: em(0.35), strength: 1.6 } }, { type: 'fx.outline', props: { width: em(0.03), position: 'outside', color: c.accent2 } }],
    entrance: 'from-centre',
  },
  {
    id: 'creator-story', title: 'Creator story', description: 'a story caption: words on a translucent block, the letters in the accent', font: 'Poppins', weight: 700,
    props: (em) => ({ box: 'rgba(0,0,0,0.55)', boxMode: 'block', padding: em(0.3), boxRadius: em(0.18) }),
    color: (c) => c.accent2, entrance: 'slide-words',
  },
  {
    id: 'creator-tag', title: 'Creator tag', description: 'a slanted tag in the accent with a hard offset shadow', font: 'Rubik', weight: 900, italic: true,
    props: (em, c) => ({ box: c.accent, boxMode: 'line', padding: em(0.14) }),
    color: () => '#FFFFFF',
    effects: (em) => [{ type: 'fx.shadow', props: { color: '#000000', blur: 0, offset: [em(0.08), em(0.08)] } }],
    entrance: 'skew-in',
  },
  {
    id: 'cinema', title: 'Cinema', description: 'a film title: a light serif, very wide spacing, a warm halo, a slow fade', font: 'Cormorant Garamond', weight: 500, tracking: 0.35,
    color: () => '#FFFFFF',
    effects: (em) => [{ type: 'fx.halation', props: { threshold: 0.5, radius: em(0.25), strength: 0.5, color: '#FF8A4C' } }, { type: 'fx.anamorphic', props: { threshold: 0.6, length: em(1.6), strength: 0.3 } }],
    entrance: 'blur-in',
  },
  {
    id: 'credits', title: 'Credits', description: 'small spaced capitals of a film\'s credits, calm and even', font: 'Montserrat', weight: 500, tracking: 0.28, lineHeight: 1.6,
    color: () => '#E8E8E8', entrance: 'lines-rise',
  },
  {
    id: 'legible', title: 'Legible on anything', description: 'a caption that stays readable on any picture: clear letters on a dark band behind each line', font: 'Inter', weight: 600, lineHeight: 1.25,
    props: (em) => ({ box: 'rgba(0,0,0,0.72)', boxMode: 'line', padding: em(0.18), boxRadius: em(0.08) }),
    color: () => '#FFFFFF', entrance: 'fade-letters',
  },
  {
    id: 'headline', title: 'Newspaper headline', description: 'a serif headline in black on newsprint, a rule beneath it', font: 'Libre Baskerville', weight: 700, tracking: -0.01, lineHeight: 1.1,
    props: (em) => ({ box: '#F2EEE3', boxMode: 'block', padding: em(0.3), underline: true, underlineWidth: em(0.04), underlineOffset: em(0.12), underlineColor: '#1A1A1A' }),
    color: () => '#1A1A1A', entrance: 'lines-rise',
  },
  {
    id: 'code', title: 'Code', description: 'a terminal line: green monospace on a black panel, typed key by key', font: 'JetBrains Mono', weight: 500,
    props: (em) => ({ box: '#0D1117', boxMode: 'block', padding: em(0.35), boxRadius: em(0.1) }),
    color: () => '#3FB950',
    effects: (em) => [{ type: 'fx.glow', props: { color: '#3FB950', radius: em(0.15), strength: 0.5 } }],
    entrance: 'typewriter',
  },
  {
    id: 'poster', title: 'Poster', description: 'huge tall letters packed tight in the accent, as on a printed poster', font: 'Bebas Neue', weight: 400, tracking: 0.01, lineHeight: 0.88,
    color: (c) => c.accent,
    effects: (em) => [{ type: 'fx.film', props: { halation: 0, bloom: 0, grain: 0.6 } }, { type: 'fx.turbulence', props: { amount: em(0.006), size: em(0.1), speed: 0, detail: 2 } }],
    entrance: 'from-centre',
  },
];

export const textStyle = (id: string) => TEXT_STYLES.find((s) => s.id === id) ?? null;

/** the project's colours, as tokens where it has them */
export function styleColours(doc: TrammeDoc): StyleColours {
  const k = kitStyle(doc);
  return { accent: k.accent, accent2: k.accent2, ink: k.ink, plate: k.plate ?? '#111318' };
}

/**
 * A style laid on text layers, as operations (one change): the settings it gives, the ones it does not reset, its
 * effects in place of those another style laid (their ids start style-), its entrance, its font when given.
 */
/** a layer a text style is laid on: a text (its second outline and its words; the shapes have a second stroke too since plan J3.2) */
const takesTextStyle = (reg: Registry, type: string) => reg.hasNode(type) && 'stroke2' in reg.node(type).props && 'text' in reg.node(type).props;

export function textStyleOps(doc: TrammeDoc, compId: string, selection: readonly string[], s: TextStyle, reg: Registry, font: string | null = null, media: string | null = null): Op[] {
  const comp = doc.compositions[compId], c = styleColours(doc), ops: Op[] = [];
  const layerIds: Record<string, unknown> = { ...comp.layers };
  const lists = new Map<string, { path: string[]; list: string[]; was: string }>();
  const listOf = (id: string) => {
    const { path, list } = siblingsOf(comp, id), key = path.join('/');
    if (!lists.has(key)) lists.set(key, { path, list: [...list], was: list.join() });
    return lists.get(key)!;
  };
  for (const id of selection) {
    const layer = comp.layers[id];
    if (!layer || !takesTextStyle(reg, layer.type)) continue;
    // the layer another style laid beside this text goes, and the text shows again
    const partners = partnersOf(comp, id);
    for (const pid of partners) {
      ops.push({ op: 'remove', path: pointer('compositions', compId, 'layers', pid) });
      const sib = listOf(pid);
      sib.list.splice(sib.list.indexOf(pid), 1);
      delete layerIds[pid];
    }
    if (partners.length && layer.visible === false) ops.push({ op: 'remove', path: pointer('compositions', compId, 'layers', id, 'visible') });
    const lp = pointer('compositions', compId, 'layers', id), props = { ...(layer.props ?? {}) } as Record<string, unknown>;
    const size = valueOf(props.size, 64), em = (x: number) => Math.round(x * size * 100) / 100;
    // what another style set and this one does not give goes back to the layer's default
    for (const k of STYLE_PROPS) delete props[k];
    Object.assign(props, {
      ...(s.weight !== undefined ? { weight: s.weight } : {}), ...(s.italic ? { italic: true } : {}),
      ...(s.tracking !== undefined ? { tracking: s.tracking } : {}), ...(s.lineHeight !== undefined ? { lineHeight: s.lineHeight } : {}),
      ...(s.color ? { color: s.color(c) } : {}), ...(s.props?.(em, c) ?? {}), ...(font ? { font } : {}),
    });
    // its entrance, in place of the one there was
    if (s.entrance) props.animators = withTextAnimation(Array.isArray(props.animators) ? props.animators as TextAnimator[] : undefined, s.entrance, size);
    const effects = withStyleEffects(layer.effects, s.effects?.(em, c) ?? []);
    if (s.partner) {
      const pid = freshId(layerIds, `${id}-style-${s.partner}`);
      layerIds[pid] = 1;
      const timing = { ...(layer.in !== undefined ? { in: layer.in } : {}), ...(layer.out !== undefined ? { out: layer.out } : {}) };
      const name = layer.name ?? id;
      if (s.partner === 'fill') {
        // the picture over the whole frame, seen only through the letters; the text itself hidden, as the matte
        ops.push({ op: 'add', path: pointer('compositions', compId, 'layers', pid), value: { ...fillLayer(doc, comp, c, media), name: `${name} · fill`, ...timing, effects: [{ id: 'style-matte', type: 'fx.matte', props: { source: id, mode: 'alpha' } }] } });
        ops.push({ op: 'add', path: `${lp}/visible`, value: false });
      } else {
        // a hidden copy of the letters, following the text, cuts them out of its background
        const linked = Object.fromEntries(Object.keys(props).filter((k) => LETTER_PROPS.has(k)).map((k) => [k, { $link: `${id}.${k}` }]));
        ops.push({ op: 'add', path: pointer('compositions', compId, 'layers', pid), value: { type: layer.type, name: `${name} · letters`, visible: false, ...timing, transform: linkedTransform(id, layer), props: { ...linked, color: '#FFFFFF' } } });
        effects.push({ id: freshId(Object.fromEntries(effects.map((e) => [e.id, 1])), 'style-matte'), type: 'fx.matte', props: { source: pid, mode: 'alpha-inverted' } });
      }
      const sib = listOf(id);
      sib.list.splice(sib.list.indexOf(id) + 1, 0, pid);
    }
    ops.push({ op: layer.props ? 'replace' : 'add', path: `${lp}/props`, value: props });
    ops.push({ op: layer.effects ? 'replace' : 'add', path: `${lp}/effects`, value: effects });
  }
  for (const { path, list, was } of lists.values()) if (list.join() !== was) ops.push({ op: 'replace', path: pointer('compositions', compId, ...path), value: list });
  return ops;
}

/** a layer's effects with a style's in place of another style's (theirs start style-), the person's own kept first */
export function withStyleEffects(effects: Layer['effects'], added: { type: string; props?: Record<string, unknown> }[]): NonNullable<Layer['effects']> {
  const kept = (effects ?? []).filter((e) => !e.id.startsWith('style-'));
  const taken: Record<string, unknown> = Object.fromEntries(kept.map((e) => [e.id, 1]));
  return [...kept, ...added.map((e) => { const eid = freshId(taken, `style-${e.type.replace(/^fx\./, '')}`); taken[eid] = 1; return { id: eid, ...e }; })] as NonNullable<Layer['effects']>;
}

/** the static value of a property, or its default */
export const valueOf = (v: unknown, d: number) => (typeof v === 'number' ? v : v && typeof v === 'object' && '$v' in (v as object) && typeof (v as { $v: unknown }).$v === 'number' ? (v as { $v: number }).$v : d);

/** what lays the letters out: what the hidden copy of a knockout takes from its text */
const LETTER_PROPS = new Set(['text', 'font', 'size', 'weight', 'italic', 'tracking', 'align', 'direction', 'lineHeight', 'baseline', 'width', 'height', 'wrap', 'verticalAlign', 'justify', 'fit', 'minSize', 'maxLines', 'padding', 'list', 'bullet', 'listIndent', 'columns', 'columnGap', 'dropCap', 'tabSize', 'wdth', 'slnt', 'opsz', 'axes', 'features']);

/** the layers a style laid beside a text (a fill, the letters of a knockout) */
export function partnersOf(comp: TrammeDoc['compositions'][string], id: string): string[] {
  return Object.keys(comp.layers).filter((pid) => pid.startsWith(`${id}-style-`) && (comp.layers[pid].effects?.some((e) => e.type === 'fx.matte' && e.props?.source === id) || comp.layers[id]?.effects?.some((e) => e.type === 'fx.matte' && e.props?.source === pid)));
}

/** flowing colour in the project's two accents, for a fill when the project has no picture */
const FLOW = `vec4 shade(vec2 uv) {
  float t = uTime * 0.25, v = 0.0;
  vec2 p = uv * 3.0;
  for (int i = 1; i < 5; i++) { p += vec2(sin(p.y * float(i) + t), cos(p.x * float(i) - t)) * 0.4 / float(i); }
  v = 0.5 + 0.5 * sin(p.x + p.y);
  return mix(uColorA, uColorB, smoothstep(0.15, 0.85, v));
}`;

/** what fills the letters: the picture or footage asked, else the newest of the project's, else flowing colour */
function fillLayer(doc: TrammeDoc, comp: TrammeDoc['compositions'][string], c: StyleColours, media: string | null): Record<string, unknown> {
  const W = comp.width, H = comp.height, centre = { position: [W / 2, H / 2] };
  const id = media ?? Object.entries(doc.assets).filter(([aid, a]) => (a.type === 'image' || a.type === 'video') && !isToolAsset(aid, a as { src?: string })).at(-1)?.[0];
  const a = id ? doc.assets[id] : undefined;
  if (a?.type === 'video') return { type: 'video', transform: centre, props: { video: id, size: [W, H], fit: 'cover', muted: true } };
  if (a?.type === 'image') return { type: 'image', transform: centre, props: { image: id, size: [W, H], fit: 'cover' } };
  return { type: 'shader', transform: centre, props: { code: FLOW, size: [W, H], colorA: c.accent, colorB: c.accent2 } };
}

/** the asset id of a family already in the project, in the weight asked if it has it */
function fontInProject(doc: TrammeDoc, family: string, weight?: number): string | null {
  const fonts = Object.entries(doc.assets).filter(([, a]) => a.type === 'font' && a.family === family);
  const w = (a: { weight?: unknown }) => String(a.weight ?? '400');
  return (fonts.find(([, a]) => w(a as { weight?: unknown }) === String(weight ?? 400) || w(a as { weight?: unknown }).includes(' ')) ?? fonts[0])?.[0] ?? null;
}

/**
 * The family a style is set in, as a font asset of the project: the one already there, else brought in from the
 * catalogue when the project can be written to; else none, and the layers keep their own font (said).
 */
export async function bringStyleFamily(ctx: ToolContext, family: string | undefined, weight?: number, italic?: boolean): Promise<{ ops: Op[]; font: string | null; said: string }> {
  const ops: Op[] = [];
  if (!family) return { ops, font: null, said: '' };
  let font = fontInProject(ctx.doc, family, weight), said = '';
  if (!font && ctx.writeFile) {
    try {
      const found = findFamily(await loadCatalogue(), family).font;
      if (found) {
        const r = await bringTypeface(found, 'display', { doc: ctx.doc, writeFile: ctx.writeFile, readText: ctx.readText, signal: ctx.signal }, { weights: weight ? [weight] : undefined, italic });
        ops.push(...r.ops);
        font = r.ids[0] ?? null;
        if (!font) said = ` ${r.text}`;
      }
    } catch (e) { said = ` ${family} could not be brought in (${(e as Error).message}); the layers keep their font.`; }
  }
  return { ops, font, said };
}

export const textStyleTool: ToolType<{ style: string; layers?: string[]; media?: string }> = {
  name: 'text-style', title: 'Text style', description: 'lays a look on text layers in one gesture: an open family of the catalogue (brought into the project), its weight and spacing, the project\'s colours, outlines, a background or a marker, effects, and an entrance that goes with it; the words stay as they are',
  input: {
    type: 'object',
    properties: {
      style: { type: 'string', title: 'Style', enum: TEXT_STYLES.map((s) => s.id), description: TEXT_STYLES.map((s) => `${s.id}: ${s.description}`).join('; ') },
      layers: { type: 'array', items: { type: 'string' }, title: 'Layers', description: 'the text layers to style (the selection by default)' },
      media: { type: 'string', title: 'Picture', description: 'for a picture fill: the picture or footage seen through the letters (an asset id; the newest of the project by default)' },
    },
    required: ['style'],
  },
  ai: { when: 'a title or a word that needs a look (neon, chrome, a sticker, a comic book...), on text layers already written', avoid: 'more than one or two styles in a film; a loud style on a long paragraph' },
  async run(a, ctx) {
    const s = textStyle(a.style);
    if (!s) return { text: `No text style called "${a.style}". The styles: ${TEXT_STYLES.map((x) => x.id).join(', ')}.` };
    const comp = ctx.doc.compositions[ctx.compId];
    const ids = (a.layers?.length ? a.layers : ctx.selection).filter((id) => comp?.layers[id] && takesTextStyle(ctx.registry, comp.layers[id].type));
    if (!ids.length) return { text: 'Choose one or more text layers first: a style is laid on texts already written.' };
    const { ops, font, said } = await bringStyleFamily(ctx, s.font, s.weight, s.italic);
    const doc = ops.length ? applyOps(ctx.doc, ops).doc : ctx.doc;
    const media = a.media && (ctx.doc.assets[a.media]?.type === 'image' || ctx.doc.assets[a.media]?.type === 'video') ? a.media : null;
    ops.push(...textStyleOps(doc, ctx.compId, ids, s, ctx.registry, font, media));
    return { ops, label: `Text style ${s.title}`, text: `${s.title} laid on ${ids.length} text layer(s)${font ? ` in ${s.font}` : ''}.${said}` };
  },
};

export const TEXT_STYLE_TOOLS: ToolType[] = [textStyleTool as ToolType];
