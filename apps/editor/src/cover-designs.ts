// Twelve thumbnail designs (plan S14.2), laid over the frame of a cover composition (S14.1): a big title, the person
// cut out and outlined over the words, before and after, a number, a question, an arrow, a band, a ring, a split, a
// quote, a quiet one and a versus. Each is made of ordinary layers (text, shapes, a copy of the frame), in the
// project's accent and font, inside the safe area (on a tall frame, out of what a vertical app covers) and out of the
// lower right corner, where the platforms print the video's length. Everything stays editable afterwards.

import { applyOps, pointer, type Layer, type Op, type ToolType, type TrammeDoc } from '@tramme/core';
import { legibleSize } from './cover.ts';
import { usableArea } from './end-screens.ts';
import { fit } from './fit.ts';
import { m, t } from './i18n/index.ts';
import { freshId } from './model.ts';
import { look } from './templates.ts';

export const COVER_DESIGNS = ['big-title', 'cut-out', 'before-after', 'number', 'question', 'arrow', 'band', 'ring', 'split', 'quote', 'quiet', 'versus'] as const;
export type CoverDesign = (typeof COVER_DESIGNS)[number];

export const COVER_DESIGN_NAMES: Record<CoverDesign, string> = {
  'big-title': m('coverd.name.big-title'), 'cut-out': m('coverd.name.cut-out'), 'before-after': m('coverd.name.before-after'), number: m('coverd.name.number'),
  question: m('coverd.name.question'), arrow: m('coverd.name.arrow'), band: m('coverd.name.band'), ring: m('coverd.name.ring'),
  split: m('coverd.name.split'), quote: m('coverd.name.quote'), quiet: m('coverd.name.quiet'), versus: m('coverd.name.versus'),
};

/** the names the shapes are given in the layers' list */
const PART: Record<string, string> = {
  shade: m('coverd.part.shade'), matte: m('coverd.part.matte'), grey: m('coverd.part.grey'), divider: m('coverd.part.divider'), band: m('coverd.part.band'), plate: m('coverd.part.plate'), edge: m('coverd.part.edge'), line: m('coverd.part.line'), arrow: m('coverd.part.arrow'), ring: m('coverd.part.ring'), disc: m('coverd.part.disc'),
};

export interface CoverFields {
  /** the title on the thumbnail */
  text?: string;
  /** a second line (the right side of a versus) */
  subtitle?: string;
  /** the figure of « number » */
  number?: string;
  /** the words over the two halves of « before-after » */
  before?: string;
  after?: string;
  /** « cut-out »: the layer of the person cut out of the frame, put over the title and outlined */
  subject?: string;
}

/** the share of the frame the platforms cover with the video's length, lower right (width, height) */
export const LENGTH_BADGE: [number, number] = [0.2, 0.16];

type Box = { x: number; y: number; w: number; h: number };

/** the design's layers laid over the composition's frame; with a subject, the title passes under it */
export function coverDesignOps(doc: TrammeDoc, compId: string, design: CoverDesign, fields: CoverFields = {}): { ops: Op[]; ids: string[] } {
  if (!COVER_DESIGNS.includes(design)) throw new Error(`${design}: no such thumbnail design (${COVER_DESIGNS.join(', ')})`);
  const c = doc.compositions[compId], W = c.width, H = c.height, u = Math.min(W, H), tall = H > W * 1.2;
  const A = usableArea(W, H), { accent, font } = look(doc), r = Math.round, least = legibleSize(W);
  const frame = c.order.find((k) => c.layers[k]?.type === 'image') ?? null;
  const subject = fields.subject && c.layers[fields.subject] ? fields.subject : null;
  const taken: Record<string, unknown> = { ...c.layers }, ids: string[] = [], layers: [string, Layer][] = [];
  const add = (base: string, layer: Record<string, unknown>) => { const k = freshId(taken, base); taken[k] = 1; ids.push(k); layers.push([k, layer as unknown as Layer]); return k; };
  const shadow = { id: 'shadow', type: 'fx.shadow', props: { color: 'rgba(0,0,0,0.55)', blur: r(u * 0.02), offset: [0, r(u * 0.008)] } };
  const outline = (w: number, colour = '#000000') => ({ id: 'outline', type: 'fx.outline', props: { width: Math.max(2, r(w)), position: 'outside', color: colour } });
  // words fitted in a box, on one to three lines; aligned left, centre or right, top or middle of the box
  const words = (base: string, text: string, box: Box, o: { max: number; lines?: number; weight?: number; colour?: string; upper?: boolean; align?: 'left' | 'center' | 'right'; middle?: boolean; italic?: boolean; effects?: unknown[] }) => {
    const s = o.upper === false ? text : text.toLocaleUpperCase(), weight = o.weight ?? 900, align = o.align ?? 'center';
    // as large as the box's width allows, then smaller until its lines fit its height too
    let max = Math.min(o.max, box.h), f = fit(doc, s, { width: box.w, lines: o.lines ?? 2, max, min: least, weight, font });
    for (let i = 0; i < 4 && f.size * 1.05 * f.lines.length > box.h && f.size > least; i++) {
      max = Math.max(least, box.h / (1.05 * f.lines.length));
      f = fit(doc, s, { width: box.w, lines: o.lines ?? 2, max, min: least, weight, font });
    }
    const size = Math.floor(f.size), th = size * (1 + (f.lines.length - 1) * 1.05);
    const x = align === 'left' ? box.x : align === 'right' ? box.x + box.w : box.x + box.w / 2, y = o.middle === false ? box.y : box.y + Math.max(0, (box.h - th) / 2);
    return add(base, {
      type: 'text', name: s.slice(0, 40), transform: { position: [r(x), r(y)] },
      props: { text: f.text, size, weight, align, baseline: 'top', lineHeight: 1.05, color: o.colour ?? '#FFFFFF', ...(o.italic ? { italic: true } : {}), ...(font ? { font } : {}) },
      effects: o.effects ?? [shadow],
    });
  };
  const rect = (base: string, b: Box, fill: unknown, more: Record<string, unknown> = {}) => add(base, { type: 'shape.rect', name: t(PART[base]), transform: { position: [r(b.x + b.w / 2), r(b.y + b.h / 2)] }, props: { size: [r(b.w), r(b.h)], fill, ...more } });
  // the area left of the length badge, and its upper part
  const title = fields.text?.trim() || t('coverd.title');
  const badge = { w: W * LENGTH_BADGE[0], h: H * LENGTH_BADGE[1] };
  const low = { x: A.x, y: A.y + A.h * 0.5, w: Math.min(A.w, W - badge.w - A.x), h: Math.min(A.h * 0.5, H - badge.h - (A.y + A.h * 0.5)) };
  const big = r(u * (tall ? 0.16 : 0.2));
  const darken = (from: number) => rect('shade', { x: 0, y: H * from, w: W, h: H * (1 - from) }, { type: 'linear', from: [0, -H * (1 - from) / 2], to: [0, H * (1 - from) / 2], stops: [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.72)']] });

  if (design === 'big-title') {
    darken(0.35);
    words('title', title, tall ? { x: A.x, y: A.y + A.h * 0.55, w: A.w, h: A.h * 0.4 } : { ...low, y: low.y - A.h * 0.1, h: low.h + A.h * 0.1 }, { max: big, lines: 3, align: 'left' });
  }
  if (design === 'cut-out') {
    // the words big across the upper part, the person over them, outlined: the title passes behind them
    words('title', title, { x: A.x, y: A.y, w: A.w, h: A.h * (tall ? 0.36 : 0.5) }, { max: r(u * 0.26), lines: 2, colour: accent, effects: [outline(u * 0.006)] });
  }
  if (design === 'before-after') {
    // the left half drawn again in grey through a hidden half of the frame, a line between the two, a word over each
    if (frame) {
      const half = rect('matte', tall ? { x: 0, y: 0, w: W, h: H / 2 } : { x: 0, y: 0, w: W / 2, h: H }, '#FFFFFF');
      layers.find(([k]) => k === half)![1].visible = false;
      const f = c.layers[frame];
      add('grey', { type: 'image', name: t(PART.grey), transform: f.transform ?? { position: [W / 2, H / 2] }, props: { ...f.props }, effects: [{ id: 'grey', type: 'fx.color', props: { saturation: 0, contrast: 0.9, brightness: 0.92 } }, { id: 'half', type: 'fx.matte', props: { source: half } }] });
    }
    rect('divider', tall ? { x: 0, y: H / 2 - u * 0.006, w: W, h: u * 0.012 } : { x: W / 2 - u * 0.006, y: 0, w: u * 0.012, h: H }, '#FFFFFF');
    const side = (k: 'before' | 'after', b: Box) => words(k, fields[k]?.trim() || (k === 'before' ? t('coverd.before') : t('coverd.after')), b, { max: r(u * 0.12), lines: 1, colour: k === 'after' ? accent : '#FFFFFF', middle: false, effects: [outline(u * 0.005)] });
    if (tall) { side('before', { x: A.x, y: A.y, w: A.w, h: A.h * 0.2 }); side('after', { x: A.x, y: H / 2 + u * 0.04, w: A.w, h: A.h * 0.2 }); }
    else { side('before', { x: A.x, y: A.y, w: W / 2 - A.x - u * 0.03, h: A.h * 0.25 }); side('after', { x: W / 2 + u * 0.03, y: A.y, w: W / 2 - A.x - u * 0.03, h: A.h * 0.25 }); }
  }
  if (design === 'number') {
    const n = fields.number?.trim() || '5';
    if (tall) {
      words('figure', n, { x: A.x, y: A.y, w: A.w, h: A.h * 0.42 }, { max: r(u * 0.6), lines: 1, colour: accent, effects: [outline(u * 0.01)] });
      darken(0.5);
      words('title', title, { x: A.x, y: A.y + A.h * 0.6, w: A.w, h: A.h * 0.35 }, { max: big, lines: 3 });
    } else {
      words('figure', n, { x: A.x, y: A.y, w: A.w * 0.4, h: A.h }, { max: r(u * 0.75), lines: 1, colour: accent, effects: [outline(u * 0.01)] });
      words('title', title, { x: A.x + A.w * 0.44, y: A.y, w: A.w * 0.56, h: A.h * 0.75 }, { max: r(u * 0.16), lines: 3, align: 'left' });
    }
  }
  if (design === 'question') {
    darken(0.4);
    words('mark', '?', tall ? { x: A.x + A.w * 0.6, y: A.y, w: A.w * 0.4, h: A.h * 0.3 } : { x: A.x + A.w * 0.72, y: A.y, w: A.w * 0.28, h: A.h * 0.6 }, { max: r(u * 0.6), lines: 1, colour: accent, effects: [outline(u * 0.01)] });
    words('title', title.endsWith('?') ? title : `${title} ?`, tall ? { x: A.x, y: A.y + A.h * 0.55, w: A.w, h: A.h * 0.4 } : { ...low, w: Math.min(low.w, A.w * 0.7) }, { max: big, lines: 3, align: 'left' });
  }
  if (design === 'arrow') {
    // an arrow from the title toward the middle of the picture, where the eye should go
    const b = tall ? { x: A.x, y: A.y + A.h * 0.62, w: A.w, h: A.h * 0.3 } : { x: A.x, y: A.y, w: A.w * 0.5, h: A.h * 0.45 };
    words('title', title, b, { max: big, lines: 3, align: 'left', middle: false });
    const from = tall ? [W * 0.3, b.y - u * 0.05] : [b.x + b.w * 0.6, b.y + b.h + u * 0.03], to = tall ? [W * 0.55, H * 0.42] : [W * 0.62, H * 0.62];
    const mid = [(from[0] + to[0]) / 2 + (tall ? u * 0.12 : -u * 0.06), (from[1] + to[1]) / 2 + (tall ? 0 : u * 0.1)];
    add('arrow', { type: 'shape.path', name: t(PART.arrow), transform: { position: [0, 0] }, props: { path: { v: [from.map(r), mid.map(r), to.map(r)], closed: false }, fill: null, stroke: accent, strokeWidth: r(u * 0.022), lineCap: 'round', lineJoin: 'round', corner: r(u * 0.2), endHead: 'triangle', headSize: 3 }, effects: [shadow] });
  }
  if (design === 'band') {
    // a band of the accent across, the title in it
    const b = tall ? { x: 0, y: A.y + A.h * 0.58, w: W, h: A.h * 0.2 } : { x: 0, y: A.y + A.h * 0.55, w: W - badge.w, h: A.h * 0.28 };
    rect('band', b, accent);
    words('title', title, { x: A.x, y: b.y + b.h * 0.1, w: b.w - A.x * 2, h: b.h * 0.8 }, { max: big, lines: 2, colour: '#FFFFFF', align: tall ? 'center' : 'left', effects: [] });
  }
  if (design === 'ring') {
    // a ring around what matters in the picture, the title in a corner
    const d = u * (tall ? 0.5 : 0.48), at = tall ? [W * 0.5, H * 0.4] : [W * 0.64, H * 0.45];
    add('ring', { type: 'shape.ellipse', name: t(PART.ring), transform: { position: at.map(r) }, props: { size: [r(d), r(d)], fill: null, stroke: accent, strokeWidth: r(u * 0.02) }, effects: [shadow] });
    darken(0.5);
    words('title', title, tall ? { x: A.x, y: A.y + A.h * 0.66, w: A.w, h: A.h * 0.3 } : { ...low, w: Math.min(low.w, A.w * 0.5) }, { max: big, lines: 3, align: 'left' });
  }
  if (design === 'split') {
    // a solid part beside (on a tall frame, above) the picture, the title in it
    const b = tall ? { x: 0, y: 0, w: W, h: H * 0.42 } : { x: 0, y: 0, w: W * 0.44, h: H };
    rect('plate', b, '#111418');
    rect('edge', tall ? { x: 0, y: b.h - u * 0.012, w: W, h: u * 0.012 } : { x: b.w - u * 0.012, y: 0, w: u * 0.012, h: H }, accent);
    words('title', title, tall ? { x: A.x, y: A.y, w: A.w, h: b.h - A.y - u * 0.05 } : { x: A.x, y: A.y, w: b.w - A.x - u * 0.06, h: A.h }, { max: big, lines: 4, align: 'left', effects: [] });
  }
  if (design === 'quote') {
    rect('shade', { x: 0, y: 0, w: W, h: H }, 'rgba(0,0,0,0.45)');
    words('mark', '«', { x: A.x, y: A.y, w: A.w * 0.3, h: A.h * 0.3 }, { max: r(u * 0.35), lines: 1, colour: accent, align: 'left', middle: false, effects: [] });
    words('title', title, { x: A.x + A.w * 0.08, y: A.y + A.h * 0.22, w: A.w * 0.84, h: A.h * (tall ? 0.5 : 0.6) }, { max: r(u * 0.14), lines: 3, italic: true, upper: false, weight: 800, align: 'left' });
  }
  if (design === 'quiet') {
    // the title alone, mixed case, a short line of the accent under it
    darken(0.55);
    const b = tall ? { x: A.x, y: A.y + A.h * 0.7, w: A.w, h: A.h * 0.22 } : { ...low, y: low.y + low.h * 0.2, h: low.h * 0.6 };
    words('title', title, b, { max: r(u * 0.11), lines: 2, upper: false, weight: 700, align: 'left', middle: false });
    rect('line', { x: b.x, y: b.y - u * 0.035, w: u * 0.16, h: u * 0.012 }, accent);
  }
  if (design === 'versus') {
    // two words face to face, « VS » in a disc of the accent between them
    const other = fields.subtitle?.trim() || t('coverd.other');
    const halfW = tall ? A.w : (A.w - u * 0.24) / 2;
    if (tall) {
      words('left', title, { x: A.x, y: A.y, w: A.w, h: A.h * 0.25 }, { max: big, lines: 2 });
      words('right', other, { x: A.x, y: A.y + A.h * 0.62, w: A.w, h: A.h * 0.25 }, { max: big, lines: 2, colour: accent });
    } else {
      words('left', title, { x: A.x, y: A.y, w: halfW, h: A.h * 0.6 }, { max: big, lines: 3, align: 'left' });
      words('right', other, { x: W - A.x - halfW, y: A.y, w: halfW, h: A.h * 0.6 }, { max: big, lines: 3, align: 'right', colour: accent });
    }
    const d = u * 0.26, at = tall ? [W / 2, A.y + A.h * 0.45] : [W / 2, A.y + A.h * 0.3];
    add('disc', { type: 'shape.ellipse', name: t(PART.disc), transform: { position: at.map(r) }, props: { size: [r(d), r(d)], fill: accent }, effects: [shadow] });
    words('vs', 'VS', { x: at[0] - d / 2, y: at[1] - d / 2, w: d, h: d }, { max: r(d * 0.55), lines: 1, effects: [] });
  }

  const ops: Op[] = layers.map(([k, l]) => ({ op: 'add', path: pointer('compositions', compId, 'layers', k), value: l }) as Op);
  // over the frame and what was there; with a subject, the subject goes back on top and gets its outline
  let order = [...c.order.filter((k) => k !== subject), ...ids];
  if (subject) {
    order = [...order, subject];
    const l = c.layers[subject];
    const kept = (l.effects ?? []).filter((e) => e.type !== 'fx.outline' && e.id !== 'outline');
    ops.push({ op: l.effects ? 'replace' : 'add', path: pointer('compositions', compId, 'layers', subject, 'effects'), value: [...kept, outline(u * 0.012, '#FFFFFF')] } as Op);
  }
  ops.push({ op: 'replace', path: pointer('compositions', compId, 'order'), value: order });
  applyOps(doc, ops);
  return { ops, ids };
}

interface Input { design?: CoverDesign; text?: string; subtitle?: string; number?: string; before?: string; after?: string; subject?: string }

const coverDesign: ToolType<Input> = {
  name: 'cover-design', title: 'Thumbnail design',
  description: 'lays one of twelve thumbnail designs (big title, person over the title, before and after, number, question, arrow, band, ring, split, quote, quiet, versus) over the frame of a cover composition, as ordinary layers clear of the corner where the platforms print the length; none lists them',
  input: {
    type: 'object',
    properties: {
      design: { enum: [...COVER_DESIGNS], title: 'Design', description: 'which one; none lists them' },
      text: { type: 'string', title: 'Title', description: 'a few strong words, read at a glance' },
      subtitle: { type: 'string', title: 'Other side', description: 'versus: the right side' },
      number: { type: 'string', title: 'Number', description: 'number: the figure (5 by default)' },
      before: { type: 'string', title: 'Before', description: 'before-after: the word over the grey half' },
      after: { type: 'string', title: 'After', description: 'before-after: the word over the coloured half' },
      subject: { type: 'string', format: 'layer', title: 'Person', description: 'cut-out: the layer of the person cut out of the frame (remove-bg places it), put over the title and outlined' },
    },
  },
  ai: { when: 'the thumbnail of a film, once its cover composition exists (Create the thumbnail)', avoid: 'more than five or six words on a thumbnail' },
  async run(a, ctx) {
    if (!a.design) return { text: `Thumbnail designs: ${COVER_DESIGNS.join(', ')}. Call cover-design again with one.`, label: t('coverd.design') };
    const { ops } = coverDesignOps(ctx.doc, ctx.compId, a.design, a);
    return { ops, label: t('coverd.made', { name: t(COVER_DESIGN_NAMES[a.design]) }), text: `Design "${a.design}" laid over the cover's frame as ordinary layers.` };
  },
};

export const COVER_DESIGN_TOOLS: ToolType[] = [coverDesign as unknown as ToolType];

/** the layers a design is laid over and keeps: the frame and the person cut out of it */
const UNDER = ['frame', 'person'];

/** a cover's design taken off and another laid in its place: the ops, from the document as it is */
export function redesignOps(doc: TrammeDoc, compId: string, design: CoverDesign, fields: CoverFields = {}): Op[] {
  const c = doc.compositions[compId], off = c.order.filter((k) => !UNDER.includes(k));
  const text = fields.text ?? off.map((k) => c.layers[k]).find((l) => l?.type === 'text' && /\s/.test(String(l.props?.text ?? '')))?.props?.text;
  const bare: Op[] = [...off.map((k): Op => ({ op: 'remove', path: pointer('compositions', compId, 'layers', k) })), { op: 'replace', path: pointer('compositions', compId, 'order'), value: c.order.filter((k) => UNDER.includes(k)) }];
  const staged = applyOps(doc, bare).doc;
  const subject = staged.compositions[compId].layers.person ? 'person' : undefined;
  const words = typeof text === 'string' ? text.replace(/\n/g, ' ') : undefined;
  return [...bare, ...coverDesignOps(staged, compId, design, { ...fields, ...(words ? { text: words } : {}), subject }).ops];
}

export interface CoverVersion { compId: string; doc: TrammeDoc; name: string; design?: CoverDesign; ops?: Op[] }

/** three versions of a film's thumbnail to compare (plan S14.3): its covers, this one first, then designs tried on this one */
export function coverVersions(doc: TrammeDoc, compId: string, tried: CoverDesign[] = ['band', 'split', 'quiet']): CoverVersion[] {
  const c = doc.compositions[compId], film = c.cover ?? compId;
  const covers = [compId, ...Object.keys(doc.compositions).filter((k) => k !== compId && doc.compositions[k].cover === film)].filter((k) => doc.compositions[k].cover).slice(0, 3);
  const out: CoverVersion[] = covers.map((k) => ({ compId: k, doc, name: doc.compositions[k].name }));
  if (!c.cover) return out;
  for (const design of tried) {
    if (out.length >= 3) break;
    const ops = redesignOps(doc, compId, design);
    out.push({ compId, doc: applyOps(doc, ops).doc, name: t(COVER_DESIGN_NAMES[design]), design, ops });
  }
  return out;
}
