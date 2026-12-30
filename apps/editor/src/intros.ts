// Introductions (plan F12.1): twelve openings of 3 to 6 seconds, each a background (a plate or a moving
// surface), a title from the cards of F5, the project's logo when it has one, an accent figure, and the whole
// leaving with a fade. Everything is in the brand: the plate, ink and accent tokens (added when the project has
// none, so one change of them later restyles the opening) and the project's font.

import { applyOps, motionOps, motionTarget, pointer, safeArea, type Layer, type Op, type Registry, type ToolType, type TrammeDoc } from '@tramme/core';
import { m, t } from './i18n/index.ts';
import { freshId } from './model.ts';
import { surfaceLayer, type SurfaceKind } from './surfaces.ts';
import { cardOps, type CardFields } from './title-cards.ts';

export interface Intro {
  id: string;
  /** seconds, 3 to 6 */
  duration: number;
  /** the plate, or a surface drawn in the plate and accent colours */
  ground: 'plate' | SurfaceKind;
  /** the title: one of the opening cards */
  card: string;
  /** the accent figure: bars closing in, panels opening, a circle growing, a bar sweeping across */
  figure?: 'bars' | 'panels' | 'circle' | 'sweep';
}

export const INTROS: Intro[] = [
  { id: 'logo-pop', duration: 3.5, ground: 'plate', card: 'open-classic' },
  { id: 'title-sweep', duration: 4, ground: 'plate', card: 'open-boxed', figure: 'sweep' },
  { id: 'giant-slam', duration: 3, ground: 'plate', card: 'open-giant' },
  { id: 'gradient-rise', duration: 4, ground: 'mesh', card: 'open-plate' },
  { id: 'retro-glitch', duration: 4, ground: 'retro', card: 'open-plate' },
  { id: 'aurora-calm', duration: 5, ground: 'aurora', card: 'open-cinema' },
  { id: 'split-reveal', duration: 4, ground: 'plate', card: 'open-kicker', figure: 'panels' },
  { id: 'type-on', duration: 4, ground: 'softNoise', card: 'open-type' },
  { id: 'circle-burst', duration: 3.5, ground: 'plate', card: 'open-plate', figure: 'circle' },
  { id: 'cinema-bars', duration: 6, ground: 'smoke', card: 'open-cinema', figure: 'bars' },
  { id: 'tunnel-rush', duration: 3, ground: 'tunnel', card: 'open-plate' },
  { id: 'paper-cut', duration: 4, ground: 'cutout', card: 'open-outline' },
];

export const INTRO_NAMES: Record<string, string> = {
  'logo-pop': m('intros.name.logo-pop'), 'title-sweep': m('intros.name.title-sweep'), 'giant-slam': m('intros.name.giant-slam'), 'gradient-rise': m('intros.name.gradient-rise'),
  'retro-glitch': m('intros.name.retro-glitch'), 'aurora-calm': m('intros.name.aurora-calm'), 'split-reveal': m('intros.name.split-reveal'), 'type-on': m('intros.name.type-on'),
  'circle-burst': m('intros.name.circle-burst'), 'cinema-bars': m('intros.name.cinema-bars'), 'tunnel-rush': m('intros.name.tunnel-rush'), 'paper-cut': m('intros.name.paper-cut'),
};

/** the brand's colours when the project has none: a night plate, a light ink, a teal accent (one change of these tokens restyles everything built on them) */
export const BRAND_DEFAULTS = { plate: '#0B0F12', ink: '#F4F5F7', accent: '#2EC4B6' } as const;

/** the operations giving the project the plate, ink and accent tokens it lacks */
export function brandTokenOps(doc: TrammeDoc): Op[] {
  return (Object.keys(BRAND_DEFAULTS) as (keyof typeof BRAND_DEFAULTS)[])
    .filter((k) => doc.tokens?.[k]?.type !== 'color')
    .map((k) => ({ op: 'add', path: pointer('tokens', k), value: { type: 'color', value: BRAND_DEFAULTS[k] } }) as Op);
}

const OUT: [number, number, number, number] = [0.16, 1, 0.3, 1], INOUT: [number, number, number, number] = [0.65, 0, 0.35, 1];
const r = (n: number) => Math.round(n);

/**
 * An introduction laid on a composition from `at`: its layers (the ground at the bottom of the composition, the rest on top),
 * the brand tokens it needs, and the title's group. `fields`: the title, a subtitle or a kicker; `logo`: an image asset of the project.
 */
export function introOps(doc: TrammeDoc, compId: string, reg: Registry, id: string, fields: CardFields & { logo?: string }, at = 0, opts: { samples?: boolean } = {}): { group: string; ops: Op[] } {
  const intro = INTROS.find((x) => x.id === id);
  if (!intro) throw new Error(`${id}: no such introduction (${INTROS.map((x) => x.id).join(', ')})`);
  const tokens = brandTokenOps(doc);
  let staged = applyOps(doc, tokens).doc;
  const c = staged.compositions[compId], u = Math.min(c.width, c.height), end = +(at + intro.duration).toFixed(3), span = { in: at, out: end };
  const area = safeArea(c.width, c.height);
  const logo = fields.logo && staged.assets[fields.logo]?.type === 'image' ? fields.logo : undefined;
  const ops: Op[] = [...tokens], taken: Record<string, unknown> = { ...c.layers }, top: string[] = [], bottom: string[] = [];
  const fadeOut = { $k: [{ t: end - 0.45, v: 1, ease: INOUT }, { t: end, v: 0 }] };
  const put = (base: string, layer: Record<string, unknown>, under = false) => {
    const lid = freshId(taken, base);
    taken[lid] = true;
    ops.push({ op: 'add', path: pointer('compositions', compId, 'layers', lid), value: layer });
    (under ? bottom : top).push(lid);
    return lid;
  };
  // the ground: the plate, or a surface in the brand's colours, looping over the introduction
  const ground = intro.ground === 'plate'
    ? { type: 'shape.rect', name: t('intros.ground'), ...span, transform: { position: [c.width / 2, c.height / 2], opacity: fadeOut }, props: { size: [c.width, c.height], fill: '@plate' } }
    : { ...surfaceLayer(intro.ground, c, ['@plate', '@accent'], { name: t('intros.ground'), span, amount: 0.55 }), transform: { position: [c.width / 2, c.height / 2], opacity: fadeOut } };
  put('intro-ground', ground, true);
  // the accent figure, under the title
  const cx = c.width / 2, cy = c.height / 2;
  if (intro.figure === 'bars') for (const [k, sign] of [['top', -1], ['bottom', 1]] as const) {
    const h = r(c.height * 0.12), y = sign < 0 ? h / 2 : c.height - h / 2, from = sign < 0 ? -h / 2 : c.height + h / 2;
    put(`intro-bar-${k}`, { type: 'shape.rect', name: t('intros.bar'), ...span, transform: { position: { $k: [{ t: at, v: [cx, from], ease: OUT }, { t: at + 0.8, v: [cx, y] }] }, opacity: fadeOut }, props: { size: [c.width, h], fill: '#000000' } });
  }
  if (intro.figure === 'panels') for (const [k, sign] of [['left', -1], ['right', 1]] as const) {
    const w = r(c.width / 2) + 2, x = cx + sign * w / 2;
    put(`intro-panel-${k}`, { type: 'shape.rect', name: t('intros.panel'), ...span, transform: { position: { $k: [{ t: at + 0.25, v: [x, cy], ease: INOUT }, { t: at + 1.05, v: [x + sign * w, cy] }] } }, props: { size: [w, c.height], fill: '@accent' } });
  }
  if (intro.figure === 'circle') {
    const d = r(u * 0.78);
    put('intro-circle', { type: 'shape.ellipse', name: t('intros.circle'), ...span, transform: { position: [cx, cy], scale: { $k: [{ t: at, v: [0, 0], ease: OUT }, { t: at + 0.6, v: [1, 1] }] }, opacity: fadeOut }, props: { size: [d, d], fill: '@accent' } });
  }
  if (intro.figure === 'sweep') {
    const h = r(u * 0.012), w = r(c.width * 0.5);
    put('intro-sweep', { type: 'shape.rect', name: t('intros.bar'), ...span, transform: { position: { $k: [{ t: at, v: [-w / 2, r(area.y + area.h * 0.78)], ease: INOUT }, { t: at + 0.9, v: [c.width + w / 2, r(area.y + area.h * 0.78)] }] } }, props: { size: [w, h], fill: '@accent' } });
  }
  // the title: an opening card, its own entrance and exit; a little lower when the logo stands above it
  staged = applyOps(staged, ops.slice(tokens.length)).doc;
  // the words after the figure's panels, after the logo when there is one (it lands first, then the title: plan S1.1), and otherwise just after
  // the ground, not with it (plan S1.5)
  const wait = intro.figure === 'panels' ? 0.5 : logo ? 0.6 : 0.3;
  const card = cardOps(staged, compId, reg, intro.card, fields, +(at + wait).toFixed(3), +(intro.duration - wait).toFixed(3), opts);
  let cardOpsList = card.ops;
  if (logo) {
    // the logo above a centred title, the two centred together in the safe area; beside a title set in a corner, in the opposite corner
    const gap = r(u * 0.03), b = card.box, centred = b.x + b.w / 2 > area.x + area.w * 0.4 && b.x + b.w / 2 < area.x + area.w * 0.6 && b.y > area.y + 1;
    let size = r(u * 0.2), lx: number, ly: number, dy = 0;
    if (centred) {
      size = Math.max(r(u * 0.08), Math.min(size, area.h - gap - b.h));
      const stackTop = area.y + Math.max(0, (area.h - size - gap - b.h) / 2);
      lx = cx; ly = r(stackTop + size / 2); dy = r(stackTop + size + gap - b.y);
    } else {
      size = Math.max(r(u * 0.08), Math.min(size, area.y + area.h - (b.y + b.h) - gap));
      lx = r(area.x + area.w - size / 2); ly = r(area.y + area.h - size / 2);
    }
    if (dy) cardOpsList = cardOpsList.map((o) => (o.op === 'add' && o.path === pointer('compositions', compId, 'layers', card.group) ? { ...o, value: shifted(o.value as Layer, dy) } : o));
    const lid = freshId({ ...taken, [card.group]: 1 }, 'intro-logo');
    taken[lid] = true;
    const layer = { type: 'image', name: t('intros.logo'), ...span, transform: { position: [lx, ly] }, props: { image: logo, size: [size, size], fit: 'contain' } } as unknown as Layer;
    const withLogo = applyOps(staged, [{ op: 'add', path: pointer('compositions', compId, 'layers', lid), value: layer }]).doc;
    ops.push({ op: 'add', path: pointer('compositions', compId, 'layers', lid), value: layer });
    // the exit added to what the entrance wrote (from the state before the entrance, the exit's fade replaced the entrance's)
    const enter = motionOps(withLogo, compId, lid, 'in', { kind: 'zoomIn', settings: { delay: 0.1 } }, motionTarget(reg, layer), c.fps);
    const entered = applyOps(withLogo, enter).doc;
    ops.push(...enter, ...motionOps(entered, compId, lid, 'out', { kind: 'fade' }, motionTarget(reg, entered.compositions[compId].layers[lid]), c.fps));
    top.push(lid);
  }
  // the order: the introduction over what the composition had (it covers the frame while it plays), its ground, figure, title and logo in that order (the card's own add to the order left out)
  const orderPath = pointer('compositions', compId, 'order', '-');
  const logos = top.filter((x) => x.startsWith('intro-logo')), figures = top.filter((x) => !logos.includes(x));
  const final: Op[] = [...ops, ...cardOpsList.filter((o) => o.path !== orderPath)];
  final.push({ op: 'replace', path: pointer('compositions', compId, 'order'), value: [...c.order, ...bottom, ...figures, card.group, ...logos] });
  return { group: card.group, ops: final };
}

/** a group moved down by dy (its position, keyframed or not) */
function shifted(layer: Layer, dy: number): Layer {
  const p = layer.transform?.position as unknown;
  const move = (v: number[]) => [v[0], v[1] + dy];
  const position = Array.isArray(p) ? move(p as number[]) : p && typeof p === 'object' && '$k' in (p as object) ? { ...(p as object), $k: (p as { $k: { v: number[] }[] }).$k.map((k) => ({ ...k, v: move(k.v) })) } : p;
  return { ...layer, transform: { ...layer.transform, position } } as Layer;
}

interface Input { intro?: string; text?: string; subtitle?: string; kicker?: string; logo?: string; at?: number }

const intro: ToolType<Input> = {
  name: 'intro', title: 'Introduction',
  description: 'lays one of twelve openings of 3 to 6 s at the start of the film (or at a time): a plate or a moving background, the title fitted to the frame, the logo if given, an accent figure, all in the brand\'s colours and font; none lists them',
  input: {
    type: 'object',
    properties: {
      intro: { enum: INTROS.map((x) => x.id), title: 'Introduction', description: 'which opening; none lists them' },
      text: { type: 'string', title: 'Title' },
      subtitle: { type: 'string', title: 'Subtitle' },
      kicker: { type: 'string', title: 'Kicker', description: 'a short line above the title, for the openings that have one' },
      logo: { type: 'string', format: 'asset', title: 'Logo', description: 'an image of the project, shown above the title' },
      at: { type: 'number', minimum: 0, title: 'Start (s)', description: '0 by default' },
    },
  },
  ai: { when: 'the film opens on its name: an introduction of 3 to 6 s before the first shot', avoid: 'an introduction longer than the film needs (a short opens straight on its hook)' },
  async run(a, ctx) {
    if (!a.intro) return { text: `Introductions:\n${INTROS.map((x) => `- ${x.id}: ${x.duration} s on ${x.ground}, title ${x.card}${x.figure ? `, ${x.figure}` : ''}`).join('\n')}\nCall intro again with one and its title.`, label: t('intros.listed') };
    if (!a.text?.trim()) throw new Error('an introduction needs its title (text)');
    const { ops, group } = introOps(ctx.doc, ctx.compId, ctx.registry, a.intro, { text: a.text, subtitle: a.subtitle, kicker: a.kicker, logo: a.logo }, a.at ?? 0);
    const d = INTROS.find((x) => x.id === a.intro)!.duration;
    return { ops, label: t('intros.made', { name: t(INTRO_NAMES[a.intro]) }), text: `Introduction "${a.intro}" laid from ${a.at ?? 0} s for ${d} s, its title in the group ${group}, in the brand's plate, ink and accent tokens.` };
  },
};

export const INTRO_TOOLS: ToolType[] = [intro as unknown as ToolType];
