// End screens (plan F12.2): ten closing screens of 5 to 20 seconds that ask the viewer for what comes next
// (subscribe, follow links, watch the next video). Each lays its words and the places where the platform's own
// end screen elements go (a video's frame in 16:9, the subscribe button's circle), as outlined slots to put
// those elements on; everything stays inside the safe area and out of what a vertical app's interface covers.
// In the brand's plate, ink and accent tokens and its font, like the introductions.

import { applyOps, motionOps, motionTarget, pointer, readableSize, safeArea, type Layer, type Op, type Registry, type ToolType, type TrammeDoc } from '@tramme/core';
import { DESTINATIONS } from './destinations.ts';
import { fit } from './fit.ts';
import { m, t } from './i18n/index.ts';
import { brandTokenOps } from './intros.ts';
import { freshId } from './model.ts';
import { surfaceLayer } from './surfaces.ts';
import { look } from './templates.ts';

type Slot = 'title' | 'handle' | 'video' | 'playlist' | 'subscribe' | 'links' | 'logo' | 'kicker';
/** a part of the screen: what it is and its box in the usable area (shares of its width and height) */
type Part = [Slot, number, number, number, number];
export interface EndScreen { id: string; ground: 'plate' | 'mesh' | 'softNoise' | 'stripes'; wide: Part[]; tall: Part[] }

export const END_SCREENS: EndScreen[] = [
  { id: 'two-videos', ground: 'plate', wide: [['title', 0, 0, 1, 0.18], ['video', 0, 0.26, 0.47, 0.5], ['video', 0.53, 0.26, 0.47, 0.5], ['subscribe', 0.42, 0.8, 0.16, 0.2]], tall: [['title', 0, 0, 1, 0.12], ['video', 0.05, 0.16, 0.9, 0.3], ['video', 0.05, 0.5, 0.9, 0.3], ['subscribe', 0.35, 0.84, 0.3, 0.16]] },
  { id: 'one-video', ground: 'mesh', wide: [['title', 0, 0.2, 0.42, 0.3], ['subscribe', 0.12, 0.56, 0.18, 0.26], ['video', 0.48, 0.15, 0.52, 0.7]], tall: [['title', 0, 0, 1, 0.16], ['video', 0, 0.22, 1, 0.42], ['subscribe', 0.3, 0.72, 0.4, 0.24]] },
  { id: 'video-playlist', ground: 'plate', wide: [['title', 0, 0, 1, 0.16], ['video', 0, 0.24, 0.47, 0.56], ['playlist', 0.53, 0.24, 0.47, 0.56], ['handle', 0, 0.86, 1, 0.14]], tall: [['title', 0, 0, 1, 0.12], ['video', 0.05, 0.15, 0.9, 0.32], ['playlist', 0.05, 0.5, 0.9, 0.32], ['handle', 0, 0.86, 1, 0.14]] },
  { id: 'subscribe-center', ground: 'softNoise', wide: [['title', 0, 0.02, 1, 0.22], ['subscribe', 0.38, 0.3, 0.24, 0.42], ['handle', 0, 0.78, 1, 0.16]], tall: [['title', 0, 0.05, 1, 0.2], ['subscribe', 0.2, 0.3, 0.6, 0.34], ['handle', 0, 0.7, 1, 0.12]] },
  { id: 'links-list', ground: 'plate', wide: [['title', 0, 0, 1, 0.2], ['links', 0.1, 0.28, 0.8, 0.6]], tall: [['title', 0, 0, 1, 0.16], ['links', 0, 0.22, 1, 0.66]] },
  { id: 'next-up', ground: 'stripes', wide: [['kicker', 0, 0.02, 1, 0.1], ['video', 0.2, 0.15, 0.6, 0.6], ['title', 0, 0.8, 1, 0.2]], tall: [['kicker', 0, 0.06, 1, 0.08], ['video', 0, 0.18, 1, 0.38], ['title', 0, 0.62, 1, 0.2]] },
  { id: 'thanks-logo', ground: 'mesh', wide: [['logo', 0.4, 0, 0.2, 0.34], ['title', 0, 0.4, 1, 0.24], ['subscribe', 0.43, 0.72, 0.14, 0.26]], tall: [['logo', 0.3, 0.04, 0.4, 0.2], ['title', 0, 0.3, 1, 0.2], ['subscribe', 0.3, 0.6, 0.4, 0.22]] },
  { id: 'grid-four', ground: 'plate', wide: [['title', 0, 0, 1, 0.14], ['video', 0, 0.2, 0.48, 0.38], ['video', 0.52, 0.2, 0.48, 0.38], ['video', 0, 0.62, 0.48, 0.38], ['video', 0.52, 0.62, 0.48, 0.38]], tall: [['title', 0, 0, 1, 0.1], ['video', 0, 0.13, 1, 0.2], ['video', 0, 0.35, 1, 0.2], ['video', 0, 0.57, 1, 0.2], ['video', 0, 0.79, 1, 0.2]] },
  { id: 'social-handles', ground: 'softNoise', wide: [['title', 0, 0.02, 1, 0.22], ['links', 0.2, 0.32, 0.6, 0.6]], tall: [['title', 0, 0.06, 1, 0.18], ['links', 0, 0.3, 1, 0.56]] },
  { id: 'split', ground: 'plate', wide: [['title', 0, 0.18, 0.44, 0.34], ['handle', 0, 0.54, 0.44, 0.12], ['subscribe', 0.13, 0.7, 0.18, 0.28], ['video', 0.5, 0.15, 0.5, 0.7]], tall: [['video', 0, 0.04, 1, 0.4], ['title', 0, 0.5, 1, 0.16], ['handle', 0, 0.68, 1, 0.08], ['subscribe', 0.3, 0.8, 0.4, 0.2]] },
];

export const END_SCREEN_NAMES: Record<string, string> = {
  'two-videos': m('ends.name.two-videos'), 'one-video': m('ends.name.one-video'), 'video-playlist': m('ends.name.video-playlist'), 'subscribe-center': m('ends.name.subscribe-center'),
  'links-list': m('ends.name.links-list'), 'next-up': m('ends.name.next-up'), 'thanks-logo': m('ends.name.thanks-logo'), 'grid-four': m('ends.name.grid-four'),
  'social-handles': m('ends.name.social-handles'), split: m('ends.name.split'),
};

/** the word inside a slot */
const SLOT_WORDS = { video: m('ends.video'), playlist: m('ends.playlist') };

/** what a vertical app's interface covers (its bar, its buttons, its caption), as shares of the frame: the shorts' figures */
const TALL_UI = DESTINATIONS.find((d) => d.id === 'short')?.hidden ?? { top: 0.14, right: 0.13, bottom: 0.35, left: 0.06 };

/** the area an end screen may use: the safe area, and on a vertical frame out of what the app's interface covers */
export function usableArea(w: number, h: number): { x: number; y: number; w: number; h: number } {
  const a = safeArea(w, h);
  if (h <= w * 1.5) return a;
  const x0 = Math.max(a.x, w * TALL_UI.left), x1 = Math.min(a.x + a.w, w * (1 - TALL_UI.right)), y0 = Math.max(a.y, h * TALL_UI.top), y1 = Math.min(a.y + a.h, h * (1 - TALL_UI.bottom));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export interface EndFields { text?: string; subtitle?: string; kicker?: string; items?: string; logo?: string }

/** an end screen laid on a composition from `at`, `duration` seconds (5 to 20, 10 by default) */
export function endScreenOps(doc: TrammeDoc, compId: string, reg: Registry, id: string, fields: EndFields, at: number, duration = 10): { ops: Op[]; slots: { kind: Slot; box: [number, number, number, number] }[] } {
  const screen = END_SCREENS.find((x) => x.id === id);
  if (!screen) throw new Error(`${id}: no such end screen (${END_SCREENS.map((x) => x.id).join(', ')})`);
  const d = Math.min(20, Math.max(5, duration)), end = +(at + d).toFixed(3), span = { in: at, out: end };
  const tokens = brandTokenOps(doc), staged = applyOps(doc, tokens).doc;
  const c = staged.compositions[compId], u = Math.min(c.width, c.height), R = usableArea(c.width, c.height), readable = readableSize(c.width, c.height) + 1;
  const { font } = look(staged), logo = fields.logo && staged.assets[fields.logo]?.type === 'image' ? fields.logo : undefined;
  const taken: Record<string, unknown> = { ...c.layers }, ids: string[] = [], layers: [string, Layer][] = [], slots: { kind: Slot; box: [number, number, number, number] }[] = [];
  const add = (base: string, layer: Record<string, unknown>) => { const k = freshId(taken, base); taken[k] = 1; ids.push(k); layers.push([k, { ...layer, ...span } as unknown as Layer]); return k; };
  const r = Math.round;
  // the ground
  add('end-ground', screen.ground === 'plate'
    ? { type: 'shape.rect', name: t('ends.ground'), transform: { position: [c.width / 2, c.height / 2] }, props: { size: [c.width, c.height], fill: '@plate' } }
    : surfaceLayer(screen.ground, c, ['@plate', '@accent'], { name: t('ends.ground'), amount: screen.ground === 'stripes' ? 0.12 : 0.45, loop: d }));
  // words fitted in a box, centred in it, on one to three lines
  const words = (text: string, box: { x: number; y: number; w: number; h: number }, o: { max: number; lines: number; weight: number; colour?: string; upper?: boolean; tracking?: number }) => {
    const s = o.upper ? text.toLocaleUpperCase() : text;
    const f = fit(staged, s, { width: box.w, lines: o.lines, max: Math.max(readable, Math.min(o.max, box.h)), min: readable, weight: o.weight, font, tracking: o.tracking });
    const size = r(f.size), th = size * (1 + (f.lines.length - 1) * 1.2);
    return { type: 'text', name: s.slice(0, 40), transform: { position: [r(box.x + box.w / 2), r(box.y + Math.max(0, (box.h - th) / 2))] }, props: { text: f.text, size, weight: o.weight, align: 'center', baseline: 'top', color: o.colour ?? '@ink', ...(o.tracking ? { tracking: o.tracking } : {}), ...(font ? { font } : {}) } };
  };
  const stroke = Math.max(2, r(u * 0.004));
  for (const [kind, px, py, pw, ph] of screen[R.w >= R.h ? 'wide' : 'tall']) {
    const box = { x: R.x + px * R.w, y: R.y + py * R.h, w: pw * R.w, h: ph * R.h };
    if (kind === 'title') add('end-title', words(fields.text ?? t('ends.thanks'), box, { max: r(u * 0.075), lines: 2, weight: 800 }));
    if (kind === 'kicker') add('end-kicker', words(fields.kicker ?? t('ends.nextUp'), box, { max: r(u * 0.035), lines: 1, weight: 700, colour: '@accent', upper: true, tracking: 0.12 }));
    if (kind === 'handle' && fields.subtitle) add('end-handle', words(fields.subtitle, box, { max: r(u * 0.04), lines: 1, weight: 500 }));
    if (kind === 'links') {
      const lines = (fields.items ?? '').split(/\n|;\s*/).map((x) => x.trim()).filter(Boolean).slice(0, 5);
      const rowH = box.h / Math.max(3, lines.length);
      lines.forEach((line, i) => add('end-link', words(line, { x: box.x, y: box.y + i * rowH, w: box.w, h: rowH * 0.8 }, { max: r(u * 0.05), lines: 1, weight: i === 0 ? 700 : 500 })));
    }
    if (kind === 'video' || kind === 'playlist') {
      // a video's frame in 16:9, as large as its box allows, centred in it, outlined in the accent, its word inside
      const w = Math.min(box.w, (box.h * 16) / 9), h = (w * 9) / 16, x = box.x + (box.w - w) / 2, y = box.y + (box.h - h) / 2;
      add(`end-${kind}`, { type: 'shape.rect', name: t(SLOT_WORDS[kind]), transform: { position: [r(x + w / 2), r(y + h / 2)] }, props: { size: [r(w), r(h)], radius: r(u * 0.012), fill: 'rgba(255,255,255,0.06)', stroke: '@accent', strokeWidth: stroke } });
      add(`end-${kind}-word`, words(t(SLOT_WORDS[kind]), { x: x + w * 0.1, y: y + h * 0.35, w: w * 0.8, h: h * 0.3 }, { max: r(u * 0.035), lines: 1, weight: 600, colour: '@accent' }));
      slots.push({ kind, box: [r(x), r(y), r(w), r(h)] });
    }
    if (kind === 'subscribe') {
      const dd = Math.min(box.w, box.h), x = box.x + box.w / 2, y = box.y + box.h / 2;
      add('end-subscribe', { type: 'shape.ellipse', name: t('ends.subscribe'), transform: { position: [r(x), r(y)] }, props: { size: [r(dd), r(dd)], fill: 'rgba(255,255,255,0.06)', stroke: '@accent', strokeWidth: stroke } });
      slots.push({ kind, box: [r(x - dd / 2), r(y - dd / 2), r(dd), r(dd)] });
    }
    if (kind === 'logo' && logo) { const s = Math.min(box.w, box.h); add('end-logo', { type: 'image', name: t('intros.logo'), transform: { position: [r(box.x + box.w / 2), r(box.y + box.h / 2)] }, props: { image: logo, size: [r(s), r(s)], fit: 'contain' } }); }
  }
  // everything over what the composition had, entering one after the other (a quarter of a second apart, so the eye follows: plan S1.1), leaving together
  const ops: Op[] = [...tokens, ...layers.map(([k, l]) => ({ op: 'add', path: pointer('compositions', compId, 'layers', k), value: l }) as Op)];
  let next = applyOps(staged, ops.slice(tokens.length)).doc;
  ids.forEach((k, i) => {
    if (i === 0) return;
    // the entrance written first, the exit added to what it wrote (computed from the state before it, the exit replaced the entrance)
    const enter = motionOps(next, compId, k, 'in', { kind: 'rise', settings: { delay: +(0.15 + (i - 1) * 0.25).toFixed(2) } }, motionTarget(reg, next.compositions[compId].layers[k]), c.fps);
    next = applyOps(next, enter).doc;
    const leave = motionOps(next, compId, k, 'out', { kind: 'fade' }, motionTarget(reg, next.compositions[compId].layers[k]), c.fps);
    next = applyOps(next, leave).doc;
    ops.push(...enter, ...leave);
  });
  ops.push({ op: 'replace', path: pointer('compositions', compId, 'order'), value: [...c.order, ...ids] });
  return { ops, slots };
}

interface Input { screen?: string; text?: string; subtitle?: string; kicker?: string; items?: string; logo?: string; at?: number; duration?: number }

const endScreen: ToolType<Input> = {
  name: 'end-screen', title: 'End screen',
  description: 'lays one of ten end screens (subscribe, links, the next video) at the end of the film: the words fitted, and outlined slots where the platform\'s end screen elements go (a video in 16:9, the subscribe button), inside the safe area and out of what a vertical app covers; none lists them',
  input: {
    type: 'object',
    properties: {
      screen: { enum: END_SCREENS.map((x) => x.id), title: 'End screen', description: 'which one; none lists them' },
      text: { type: 'string', title: 'Title', description: 'the line said at the end (a thank you by default)' },
      subtitle: { type: 'string', title: 'Handle', description: 'the channel\'s or the account\'s name' },
      kicker: { type: 'string', title: 'Kicker', description: 'the line over the next video' },
      items: { type: 'string', title: 'Links', description: 'one line per link or handle' },
      logo: { type: 'string', format: 'asset', title: 'Logo' },
      at: { type: 'number', minimum: 0, title: 'Start (s)', description: 'the last 10 s of the composition by default' },
      duration: { type: 'number', minimum: 5, maximum: 20, title: 'Length (s)', description: '10 by default; platforms take 5 to 20' },
    },
  },
  ai: { when: 'the end of a film published on a video platform: what to watch or follow next', avoid: 'an end screen on a short that loops (it has none)' },
  async run(a, ctx) {
    if (!a.screen) return { text: `End screens:\n${END_SCREENS.map((x) => `- ${x.id}: ${[...new Set(x.wide.map((p) => p[0]))].join(', ')}`).join('\n')}\nCall end-screen again with one.`, label: t('ends.listed') };
    const c = ctx.doc.compositions[ctx.compId], d = Math.min(20, Math.max(5, a.duration ?? 10));
    const at = a.at ?? Math.max(0, +(c.duration - d).toFixed(3));
    const { ops, slots } = endScreenOps(ctx.doc, ctx.compId, ctx.registry, a.screen, a, at, d);
    return { ops, label: t('ends.made', { name: t(END_SCREEN_NAMES[a.screen]) }), text: `End screen "${a.screen}" from ${at} s for ${d} s. Slots for the platform's elements (x, y, width, height in px): ${slots.map((s) => `${s.kind} ${s.box.join(' ')}`).join('; ') || 'none'}.` };
  },
};

export const END_SCREEN_TOOLS: ToolType[] = [endScreen as unknown as ToolType];
