// Caption styles (plan F8): a look for the film's captions in one gesture, on every captions layer of the film or
// only the chosen ones. Each sets how the spoken word stands out (its colour, a box, grown, underlined, filling as it
// is said, one word at a time), the type and its colours, a background, effects, and an open family of the catalogue
// brought in when it names one. Lengths are shares of the layer's type size; the size, the place, the transcript, the
// rhythm the person set and the words stay as they are.

import { applyOps, pointer, type Op, type ToolType, type TrammeDoc } from '@tramme/core';
import { bringStyleFamily, styleColours, valueOf, withStyleEffects, type StyleColours } from './text-styles.ts';

export interface CaptionStyle {
  id: string;
  title: string;
  description: string;
  /** the family of the catalogue the captions are set in (its name) */
  font?: string;
  weight?: number;
  /** the layer's settings, lengths given in em of its size (`em(x)` gives pixels) */
  props: (em: (x: number) => number, c: StyleColours) => Record<string, unknown>;
  effects?: (em: (x: number) => number, c: StyleColours) => { type: string; props?: Record<string, unknown> }[];
}

/** what a caption style may set: reset to the layer's default where the new style gives none */
export const CAPTION_STYLE_PROPS = ['weight', 'uppercase', 'lineHeight', 'color', 'activeColor', 'highlight', 'saidColor', 'keywordsAuto', 'keywordColor', 'wordAnimation', 'animation', 'box', 'boxPadding', 'boxRadius', 'stroke', 'strokeWidth'] as const;

const pad = (em: (x: number) => number, x: number, y: number) => [em(x), em(y)];

export const CAPTION_STYLES: CaptionStyle[] = [
  { id: 'spoken-colour', title: 'Spoken word in colour', description: 'white words, the one being said in the accent, a dark outline', weight: 800,
    props: (em, c) => ({ highlight: 'color', activeColor: c.accent2, stroke: '#000000', strokeWidth: em(0.06), animation: 'pop' }) },
  { id: 'boxed-word', title: 'Boxed word', description: 'the word being said on a pill of the accent', weight: 800,
    props: (em, c) => ({ highlight: 'box', activeColor: c.accent, box: 'rgba(11,15,18,0.66)', boxPadding: pad(em, 0.35, 0.18), boxRadius: em(0.22), animation: 'pop' }) },
  { id: 'grown-word', title: 'Grown word', description: 'the word being said grows a little and takes the accent', weight: 900, font: 'Montserrat',
    props: (em, c) => ({ highlight: 'scale', activeColor: c.accent2, stroke: '#000000', strokeWidth: em(0.07), animation: 'pop' }) },
  { id: 'underlined', title: 'Underlined', description: 'a line of the accent under the word being said', weight: 700, font: 'Inter',
    props: (_em, c) => ({ highlight: 'underline', activeColor: c.accent, animation: 'rise' }) },
  { id: 'progressive-fill', title: 'Progressive fill', description: 'each word fills with colour as it is said, karaoke-like', weight: 800,
    props: (em, c) => ({ highlight: 'fill', activeColor: c.accent2, color: 'rgba(255,255,255,0.55)', stroke: '#000000', strokeWidth: em(0.05), animation: 'fade' }) },
  { id: 'one-word', title: 'One word at a time', description: 'a single big word on screen, in step with the voice', weight: 400, font: 'Anton',
    props: (em) => ({ highlight: 'one-word', uppercase: true, stroke: '#000000', strokeWidth: em(0.06), animation: 'pop', wordAnimation: 'pop-letters' }) },
  { id: 'two-lines', title: 'Two sober lines', description: 'two calm lines of plain white words on a soft band, nothing that moves', weight: 500, font: 'Inter',
    props: (em) => ({ highlight: 'none', lineHeight: 1.25, box: 'rgba(0,0,0,0.5)', boxPadding: pad(em, 0.3, 0.14), boxRadius: em(0.08), animation: 'fade' }) },
  { id: 'cinema', title: 'Cinema', description: 'film subtitles: a light serif, soft white, a thin shadow', weight: 500, font: 'Cormorant Garamond',
    props: () => ({ highlight: 'none', color: '#F2F0EA', lineHeight: 1.2, animation: 'fade' }),
    effects: (em) => [{ type: 'fx.shadow', props: { color: 'rgba(0,0,0,0.8)', blur: em(0.12), offset: [0, em(0.03)] } }] },
  { id: 'bubble', title: 'Speech bubble', description: 'dark words in a round white bubble, the word said in bold', weight: 600, font: 'Nunito',
    props: (em) => ({ highlight: 'bold', color: '#15171C', activeColor: '#15171C', box: '#FFFFFF', boxPadding: pad(em, 0.45, 0.25), boxRadius: em(0.6), animation: 'pop' }),
    effects: (em) => [{ type: 'fx.shadow', props: { color: 'rgba(0,0,0,0.35)', blur: em(0.2), offset: [0, em(0.06)] } }] },
  { id: 'neon', title: 'Neon', description: 'glowing tubes, the word said lit in the second accent', weight: 400, font: 'Tilt Neon',
    props: (_em, c) => ({ highlight: 'color', color: '#FFF6FD', activeColor: c.accent2, animation: 'fade' }),
    effects: (em, c) => [{ type: 'fx.glow', props: { color: c.accent, radius: em(0.35), strength: 1.5 } }] },
  { id: 'typewriter', title: 'Typewriter', description: 'struck letter by letter on a strip of paper', weight: 400, font: 'Special Elite',
    props: (em) => ({ highlight: 'none', color: '#1E1E1E', box: '#F4EFE3', boxPadding: pad(em, 0.3, 0.15), boxRadius: 0, wordAnimation: 'typewriter', animation: 'none' }) },
  { id: 'karaoke', title: 'Karaoke', description: 'the words said stay in the accent, those to come wait in white', weight: 900, font: 'Rubik',
    props: (em, c) => ({ highlight: 'fill', activeColor: c.accent, saidColor: c.accent, stroke: '#101010', strokeWidth: em(0.06), animation: 'none' }) },
  { id: 'bold-pop', title: 'Bold pop', description: 'heavy capitals with a thick outline that pop in letter by letter', weight: 900, font: 'Montserrat',
    props: (em, c) => ({ highlight: 'color', activeColor: c.accent2, uppercase: true, stroke: '#000000', strokeWidth: em(0.12), wordAnimation: 'pop-letters', animation: 'pop' }) },
  { id: 'fading-said', title: 'Said words fade', description: 'the words already said dim, the voice stays ahead of the eye', weight: 700, font: 'Lexend',
    props: () => ({ highlight: 'color', activeColor: '#FFFFFF', color: '#FFFFFF', saidColor: 'rgba(255,255,255,0.4)', animation: 'fade' }),
    effects: (em) => [{ type: 'fx.shadow', props: { color: 'rgba(0,0,0,0.7)', blur: em(0.3), offset: [0, 0] } }] },
  { id: 'key-words', title: 'Key words', description: 'plain words, the figures, names and rare words set apart in the second accent', weight: 700,
    props: (em, c) => ({ highlight: 'none', keywordsAuto: true, keywordColor: c.accent2, stroke: '#000000', strokeWidth: em(0.05), animation: 'rise' }) },
  { id: 'outline', title: 'Outline', description: 'hollow letters drawn as one line, the word said filled in', weight: 400, font: 'Archivo Black',
    props: (em, c) => ({ highlight: 'color', color: 'rgba(0,0,0,0)', activeColor: c.accent2, stroke: '#FFFFFF', strokeWidth: em(0.035), animation: 'pop' }) },
  { id: 'minimal', title: 'Minimal', description: 'thin quiet words, nothing set apart, just the voice written', weight: 400, font: 'Inter',
    props: () => ({ highlight: 'none', color: 'rgba(255,255,255,0.92)', lineHeight: 1.3, animation: 'fade' }) },
  { id: 'retro', title: 'Retro screen', description: 'a pixel screen\'s letters in amber, scan lines across', weight: 400, font: 'VT323',
    props: () => ({ highlight: 'color', color: '#FFB000', activeColor: '#FFE7A3', uppercase: true, animation: 'none' }),
    effects: (em) => [{ type: 'fx.scanlines', props: { spacing: Math.max(2, Math.round(em(0.06))), strength: 0.4 } }, { type: 'fx.glow', props: { color: '#FFB000', radius: em(0.2), strength: 0.6 } }] },
  { id: 'comic', title: 'Comic book', description: 'inked capitals on a yellow box, the word said in red', weight: 400, font: 'Bangers',
    props: (em) => ({ highlight: 'color', color: '#111111', activeColor: '#E63946', uppercase: true, box: '#FFD23F', boxPadding: pad(em, 0.3, 0.15), boxRadius: em(0.05), animation: 'pop' }),
    effects: (em) => [{ type: 'fx.shadow', props: { color: '#111111', blur: 0, offset: [em(0.08), em(0.08)] } }] },
  { id: 'news', title: 'News band', description: 'capitals on a solid band of the ink, the word said in the accent', weight: 700, font: 'Oswald',
    props: (em, c) => ({ highlight: 'color', color: c.plate, activeColor: c.accent, uppercase: true, box: c.ink, boxPadding: pad(em, 0.35, 0.15), boxRadius: 0, animation: 'rise' }) },
];

export const captionStyle = (id: string) => CAPTION_STYLES.find((s) => s.id === id) ?? null;

/** the captions layers a style goes on: the chosen ones of the composition shown, else every captions layer of the film */
export function captionTargets(doc: TrammeDoc, compId: string, selection: readonly string[], scope: 'auto' | 'film' | 'selection' = 'auto'): { compId: string; id: string }[] {
  const chosen = selection.filter((id) => doc.compositions[compId]?.layers[id]?.type === 'captions').map((id) => ({ compId, id }));
  if (scope === 'selection' || (scope === 'auto' && chosen.length)) return chosen;
  return Object.entries(doc.compositions).flatMap(([cid, c]) => Object.keys(c.layers).filter((id) => c.layers[id].type === 'captions').map((id) => ({ compId: cid, id })));
}

/** a caption style laid on captions layers, as operations (one change); its font when given */
export function captionStyleOps(doc: TrammeDoc, targets: readonly { compId: string; id: string }[], s: CaptionStyle, font: string | null = null): Op[] {
  const c = styleColours(doc), ops: Op[] = [];
  for (const { compId, id } of targets) {
    const layer = doc.compositions[compId]?.layers[id];
    if (!layer || layer.type !== 'captions') continue;
    const lp = pointer('compositions', compId, 'layers', id), props = { ...(layer.props ?? {}) } as Record<string, unknown>;
    const size = valueOf(props.size, 72), em = (x: number) => Math.round(x * size * 100) / 100;
    for (const k of CAPTION_STYLE_PROPS) delete props[k];
    Object.assign(props, { ...(s.weight !== undefined ? { weight: s.weight } : {}), ...s.props(em, c), ...(font ? { font } : {}) });
    ops.push({ op: layer.props ? 'replace' : 'add', path: `${lp}/props`, value: props });
    ops.push({ op: layer.effects ? 'replace' : 'add', path: `${lp}/effects`, value: withStyleEffects(layer.effects, s.effects?.(em, c) ?? []) });
  }
  return ops;
}

export const captionStyleTool: ToolType<{ style: string; scope?: 'auto' | 'film' | 'selection' }> = {
  name: 'caption-style', title: 'Caption style', description: 'gives the film\'s captions a look in one gesture: how the spoken word stands out (colour, box, grown, underlined, filling, one word at a time), the type and its colours, a background, effects, an open family of the catalogue; on every captions layer of the film or only the chosen ones; the words, their size, place and rhythm stay',
  input: {
    type: 'object',
    properties: {
      style: { type: 'string', title: 'Style', enum: CAPTION_STYLES.map((s) => s.id), description: CAPTION_STYLES.map((s) => `${s.id}: ${s.description}`).join('; ') },
      scope: { type: 'string', title: 'Where', enum: ['auto', 'film', 'selection'], description: 'film: every captions layer; selection: the chosen ones; auto (default): the chosen ones, else the whole film' },
    },
    required: ['style'],
  },
  ai: { when: 'the captions need a look or a different one, for the whole film or one captions layer', avoid: 'a loud style on long interviews; two styles in the same film unless asked' },
  async run(a, ctx) {
    const s = captionStyle(a.style);
    if (!s) return { text: `No caption style called "${a.style}". The styles: ${CAPTION_STYLES.map((x) => x.id).join(', ')}.` };
    const targets = captionTargets(ctx.doc, ctx.compId, ctx.selection, a.scope);
    if (!targets.length) return { text: a.scope === 'selection' ? 'Choose a captions layer first.' : 'The film has no captions yet: add them first (the captions tool, from a transcript).' };
    const { ops, font, said } = await bringStyleFamily(ctx, s.font, s.weight);
    const doc = ops.length ? applyOps(ctx.doc, ops).doc : ctx.doc;
    ops.push(...captionStyleOps(doc, targets, s, font));
    return { ops, label: `Caption style ${s.title}`, text: `${s.title} laid on ${targets.length} captions layer(s)${font ? ` in ${s.font}` : ''}.${said}` };
  },
};

export const CAPTION_STYLE_TOOLS: ToolType[] = [captionStyleTool as ToolType];
