// Text styles (plan F4): a look for a text layer in one gesture. Each names an open family of the catalogue (brought
// into the project when the style is laid on), a weight and a spacing, the project's colours, the layer's own
// settings (outlines, a background, a marker), effects, and an entrance that goes with it. Every length is a share
// of the layer's type size, so a style fits a caption as well as a poster. Laying a style on keeps the words.

import { applyOps, pointer, withTextAnimation, type Op, type Registry, type TextAnimator, type ToolType, type TrammeDoc } from '@tramme/core';
import { loadCatalogue } from './typefaces/catalogue.ts';
import { findFamily } from './typefaces/search.ts';
import { bringTypeface } from './typefaces/tools.ts';
import { style as kitStyle } from './recipes.ts';
import { freshId } from './model.ts';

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
];

export const textStyle = (id: string) => TEXT_STYLES.find((s) => s.id === id) ?? null;

/** the project's colours, as tokens where it has them */
export function styleColours(doc: TrammeDoc): StyleColours {
  const k = kitStyle(doc);
  return { accent: k.accent, accent2: k.accent2, ink: k.ink, plate: k.plate ?? '#111318' };
}

/** the static value of a property, or its default */
const valueOf = (v: unknown, d: number) => (typeof v === 'number' ? v : v && typeof v === 'object' && '$v' in (v as object) && typeof (v as { $v: unknown }).$v === 'number' ? (v as { $v: number }).$v : d);

/**
 * A style laid on text layers, as operations (one change): the settings it gives, the ones it does not reset, its
 * effects in place of those another style laid (their ids start style-), its entrance, its font when given.
 */
export function textStyleOps(doc: TrammeDoc, compId: string, selection: readonly string[], s: TextStyle, reg: Registry, font: string | null = null): Op[] {
  const comp = doc.compositions[compId], c = styleColours(doc), ops: Op[] = [];
  for (const id of selection) {
    const layer = comp.layers[id];
    if (!layer || !reg.hasNode(layer.type) || !('stroke2' in reg.node(layer.type).props)) continue;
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
    const kept = (layer.effects ?? []).filter((e) => !e.id.startsWith('style-'));
    const taken: Record<string, unknown> = Object.fromEntries(kept.map((e) => [e.id, 1]));
    const effects = [...kept, ...(s.effects?.(em, c) ?? []).map((e) => { const eid = freshId(taken, `style-${e.type.replace(/^fx\./, '')}`); taken[eid] = 1; return { id: eid, ...e }; })];
    ops.push({ op: layer.props ? 'replace' : 'add', path: `${lp}/props`, value: props });
    ops.push({ op: layer.effects ? 'replace' : 'add', path: `${lp}/effects`, value: effects });
  }
  return ops;
}

/** the asset id of a family already in the project, in the weight asked if it has it */
function fontInProject(doc: TrammeDoc, family: string, weight?: number): string | null {
  const fonts = Object.entries(doc.assets).filter(([, a]) => a.type === 'font' && a.family === family);
  const w = (a: { weight?: unknown }) => String(a.weight ?? '400');
  return (fonts.find(([, a]) => w(a as { weight?: unknown }) === String(weight ?? 400) || w(a as { weight?: unknown }).includes(' ')) ?? fonts[0])?.[0] ?? null;
}

export const textStyleTool: ToolType<{ style: string; layers?: string[] }> = {
  name: 'text-style', title: 'Text style', description: 'lays a look on text layers in one gesture: an open family of the catalogue (brought into the project), its weight and spacing, the project\'s colours, outlines, a background or a marker, effects, and an entrance that goes with it; the words stay as they are',
  input: {
    type: 'object',
    properties: {
      style: { type: 'string', title: 'Style', enum: TEXT_STYLES.map((s) => s.id), description: TEXT_STYLES.map((s) => `${s.id}: ${s.description}`).join('; ') },
      layers: { type: 'array', items: { type: 'string' }, title: 'Layers', description: 'the text layers to style (the selection by default)' },
    },
    required: ['style'],
  },
  ai: { when: 'a title or a word that needs a look (neon, chrome, a sticker, a comic book...), on text layers already written', avoid: 'more than one or two styles in a film; a loud style on a long paragraph' },
  async run(a, ctx) {
    const s = textStyle(a.style);
    if (!s) return { text: `No text style called "${a.style}". The styles: ${TEXT_STYLES.map((x) => x.id).join(', ')}.` };
    const comp = ctx.doc.compositions[ctx.compId];
    const ids = (a.layers?.length ? a.layers : ctx.selection).filter((id) => comp?.layers[id] && ctx.registry.hasNode(comp.layers[id].type) && 'stroke2' in ctx.registry.node(comp.layers[id].type).props);
    if (!ids.length) return { text: 'Choose one or more text layers first: a style is laid on texts already written.' };
    const ops: Op[] = [];
    let font: string | null = null, said = '';
    if (s.font) {
      font = fontInProject(ctx.doc, s.font, s.weight);
      // the family brought in when the project can be written to; else the layer keeps its own font
      if (!font && ctx.writeFile) {
        try {
          const found = findFamily(await loadCatalogue(), s.font).font;
          if (found) {
            const r = await bringTypeface(found, 'display', { doc: ctx.doc, writeFile: ctx.writeFile, readText: ctx.readText, signal: ctx.signal }, { weights: s.weight ? [s.weight] : undefined, italic: s.italic });
            ops.push(...r.ops);
            font = r.ids[0] ?? null;
            if (!font) said = ` ${r.text}`;
          }
        } catch (e) { said = ` ${s.font} could not be brought in (${(e as Error).message}); the layers keep their font.`; }
      }
    }
    const doc = ops.length ? applyOps(ctx.doc, ops).doc : ctx.doc;
    ops.push(...textStyleOps(doc, ctx.compId, ids, s, ctx.registry, font));
    return { ops, label: `Text style ${s.title}`, text: `${s.title} laid on ${ids.length} text layer(s)${font ? ` in ${s.font}` : ''}.${said}` };
  },
};

export const TEXT_STYLE_TOOLS: ToolType[] = [textStyleTool as ToolType];
