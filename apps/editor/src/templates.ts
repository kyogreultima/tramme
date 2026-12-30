import type { AiNotes } from '@tramme/core';
// Ready-made dressings for a talking video: captions, section titles, key
// words, a lower third. Each builds ordinary layers (text, shapes, captions)
// with keyframed entrances and exits, in the project's colours and font, laid
// out for the composition's format. The assistant uses them so the result is
// clean and consistent; the user can edit every layer afterwards.

import { layoutDirection, mirroredLayer, plainText, pointer, readableSize, safeArea, ToolError, type ComponentParam, type Layer, type Op, type TrammeDoc } from '@tramme/core';
import { descent, fit } from './fit.ts';
import { freshId, slug } from './model.ts';
import { locale, t } from './i18n/index.ts';

export interface TemplateArgs {
  /** composition time (s) the dressing appears */
  at: number;
  /** seconds on screen (default per template) */
  duration?: number;
  text?: string;
  subtitle?: string;
  /** captions: transcript asset id */
  transcript?: string;
  /** where on screen */
  place?: 'top' | 'center' | 'bottom';
}

export interface Template {
  title: string;
  description: string;
  /** when the assistant reaches for it, and what to keep clear of (plan R4) */
  ai?: AiNotes;
  build(doc: TrammeDoc, compId: string, a: TemplateArgs): { label: string; ops: Op[] };
}

const OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];
const IN: [number, number, number, number] = [0.7, 0, 0.84, 0];

/** the project's look: accent colour token, a font if there is one */
export function look(doc: TrammeDoc) {
  const tokens = Object.entries(doc.tokens ?? {});
  const accent = doc.tokens?.accent?.type === 'color' ? '@accent' : tokens.find(([, t]) => t.type === 'color' && !/fond|bg|background|nuit/i.test(String(t.value)))?.[0];
  const font = Object.entries(doc.assets).find(([, a]) => a.type === 'font')?.[0] ?? null;
  return { accent: accent ? (accent.startsWith('@') ? accent : `@${accent}`) : '#2EC4B6', font };
}

/**
 * A layer added at the top of the composition, its id kept free. In a project written from the right (Arabic,
 * Hebrew...), each layer is laid out for that side: its place mirrored, its alignments swapped (plan I11).
 */
export function adder(doc: TrammeDoc, compId: string) {
  const c = doc.compositions[compId];
  const rtl = layoutDirection(undefined, typeof doc.meta?.lang === 'string' ? doc.meta.lang : undefined) === 'rtl';
  const taken: Record<string, unknown> = { ...c.layers };
  const ops: Op[] = [];
  const order = [...c.order];
  // layers written as plain JSON (the document's own form), checked when the proposal is validated
  const add = (base: string, layer0: Record<string, unknown>, top = true) => {
    // a layer of the composition mirrored across its middle, a layer inside a group across the group's origin
    const layer = rtl ? mirroredLayer(layer0, top ? c.width : 0) : layer0;
    const id = freshId(taken, base);
    taken[id] = 1;
    ops.push({ op: 'add', path: pointer('compositions', compId, 'layers', id), value: layer });
    if (top) order.push(id);
    return id;
  };
  const done = () => [...ops, { op: 'replace' as const, path: pointer('compositions', compId, 'order'), value: order }];
  return { c, add, done };
}

/** keys of an entrance at `at` and an exit before `end` */
const fade = (at: number, end: number) => ({ $k: [{ t: at, v: 0, ease: OUT }, { t: at + 0.35, v: 1 }, { t: end - 0.3, v: 1, ease: IN }, { t: end, v: 0 }] });

export const TEMPLATES: Record<string, Template> = {
  captions: {
    title: 'Captions',
    description: 'the words said, a few at a time, the spoken word in color on its pill (transcript required)',
    ai: { when: 'every film where someone speaks, once the voice is transcribed: the words on screen as they are said', avoid: 'a film with no voice; a second set of captions where captions already run' },
    build(doc, compId, a) {
      if (!a.transcript || !doc.assets[a.transcript]) throw new ToolError('no-transcript', 'captions: a transcription asset is expected (transcript)');
      const { c, add, done } = adder(doc, compId);
      const { accent, font } = look(doc);
      const u = Math.min(c.width, c.height), vertical = c.height > c.width;
      const y = a.place === 'top' ? c.height * 0.16 : a.place === 'center' ? c.height * 0.5 : c.height * (vertical ? 0.7 : 0.84);
      add('captions', {
        type: 'captions', name: t('templates.captions'), in: a.at, ...(a.duration ? { out: a.at + a.duration } : {}),
        transform: { position: [c.width / 2, Math.round(y)] },
        props: {
          transcript: a.transcript, start: 0, size: Math.round(u * (vertical ? 0.075 : 0.06)), weight: 800, width: Math.round(c.width * 0.82),
          maxWords: vertical ? 3 : 5, highlight: 'box', activeColor: accent, animation: 'pop', box: 'rgba(11,15,18,0.66)', boxPadding: [Math.round(u * 0.025), Math.round(u * 0.012)],
          ...(font ? { font } : {}),
        },
      });
      return { label: t('templates.captions'), ops: done() };
    },
  },

  title: {
    title: 'Section title',
    description: 'a title and, below it, a smaller line, with a colored bar that draws itself',
    ai: { when: 'the opening of a film or a chapter head: a short line, a subtitle if needed', avoid: 'a sentence longer than a line; a title over a face (run subjects first)' },
    build(doc, compId, a) {
      const { c, add, done } = adder(doc, compId);
      const { accent, font } = look(doc);
      const u = Math.min(c.width, c.height), end = a.at + (a.duration ?? 3), area = safeArea(c.width, c.height);
      // the title on two balanced lines at most, smaller when it must be; the line under it on two as well
      const head = fit(doc, a.text ?? t('templates.title'), { width: area.w, lines: 2, max: Math.round(u * 0.085), min: Math.round(u * 0.045), weight: 800, font, tracking: -0.01 });
      const size = Math.round(head.size), lh = 1.2, rise = size * 0.4;
      const sub = a.subtitle ? fit(doc, a.subtitle, { width: area.w, lines: 2, max: Math.max(readableSize(c.width, c.height), Math.round(size * 0.42)), min: readableSize(c.width, c.height), weight: 500, font }) : null;
      // the bar just under the descenders of the last line, measured with the title's font (plan C3)
      const barH = Math.round(u * 0.008), barAt = descent(doc, size, 800, font) + Math.max(2, size * 0.08) + barH / 2;
      const below = (head.lines.length - 1) * size * lh, subSize = sub ? Math.round(sub.size) : 0;
      const subAt = Math.max(below + size * 1.1, below + barAt + barH / 2 + subSize * 0.95);
      // the block from the first line's cap to the last line under it, kept inside the safe area (the entrance's rise included)
      const top = size * 0.8, bottom = sub ? subAt + subSize * (0.2 + (sub.lines.length - 1) * lh) + rise : below + barAt + barH / 2 + rise;
      const want = a.place === 'bottom' ? c.height * 0.72 : a.place === 'top' ? c.height * 0.2 : c.height * 0.45;
      const y = Math.min(Math.max(want, area.y + top), area.y + area.h - bottom);
      // centred on the safe area, which a vertical frame shifts left of the platforms' buttons
      const cx = Math.round(area.x + area.w / 2);
      const lift = (dy: number) => ({ $k: [{ t: a.at, v: [cx, Math.round(y + dy + rise)], ease: OUT }, { t: a.at + 0.6, v: [cx, Math.round(y + dy)] }] });
      add('title', { type: 'text', name: t('templates.title'), in: a.at, out: end, transform: { position: lift(0), opacity: fade(a.at, end) }, props: { text: head.text, size, weight: 800, align: 'center', color: '#FFFFFF', tracking: -0.01, ...(font ? { font } : {}) } });
      add('bar', {
        type: 'shape.rect', name: t('templates.bar'), in: a.at, out: end,
        transform: { position: [cx, Math.round(y + below + barAt)], opacity: fade(a.at, end) },
        props: { size: { $k: [{ t: a.at + 0.15, v: [0, barH], ease: OUT }, { t: a.at + 0.85, v: [Math.round(u * 0.16), barH] }] }, radius: Math.round(u * 0.004), fill: accent },
      });
      if (sub) add('subtitle', { type: 'text', name: t('templates.subtitle'), in: a.at + 0.2, out: end, transform: { position: lift(subAt), opacity: fade(a.at + 0.2, end) }, props: { text: sub.text, size: subSize, weight: 500, align: 'center', color: 'rgba(255,255,255,0.82)', ...(font ? { font } : {}) } });
      return { label: t('templates.titleText', { text: a.text ?? '' }), ops: done() };
    },
  },

  keyword: {
    title: 'Keyword',
    description: 'a word or a short phrase in large type, popping up the moment it is said',
    ai: { when: 'one word the voice stresses, shown big for a moment', avoid: 'more than one word every few seconds; a word the voice does not say' },
    build(doc, compId, a) {
      const { c, add, done } = adder(doc, compId);
      const { accent, font } = look(doc);
      const u = Math.min(c.width, c.height), end = a.at + (a.duration ?? 1.6), area = safeArea(c.width, c.height);
      // big, on two lines at most; a little narrower than the area for its sway (a turn of 0.8°)
      const word = fit(doc, (a.text ?? t('templates.word')).toLocaleUpperCase(locale), { width: area.w * 0.96, lines: 2, max: Math.round(u * 0.13), min: Math.round(u * 0.05), weight: 900, font, tracking: -0.02 });
      const size = Math.round(word.size), below = (word.lines.length - 1) * size * 1.2;
      const want = a.place === 'top' ? c.height * 0.24 : a.place === 'bottom' ? c.height * 0.66 : c.height * 0.42;
      const y = Math.min(Math.max(want, area.y + size * 0.85), area.y + area.h - below - size * 0.25);
      add('keyword', {
        type: 'text', name: `${t('templates.keyword')} · ${a.text ?? ''}`, in: a.at, out: end,
        transform: {
          position: [Math.round(area.x + area.w / 2), Math.round(y)],
          scale: { $k: [{ t: a.at, v: [0.6, 0.6], ease: [0.34, 1.56, 0.64, 1] }, { t: a.at + 0.32, v: [1, 1] }] },
          opacity: fade(a.at, end),
          rotation: { $v: 0, $mod: [{ type: 'wiggle', freq: 0.8, amp: 0.8 }] },
        },
        props: { text: word.text, size, weight: 900, align: 'center', color: accent, tracking: -0.02, ...(font ? { font } : {}) },
        effects: [{ id: 'shadow', type: 'fx.shadow', props: { color: 'rgba(0,0,0,0.45)', blur: Math.round(u * 0.03), offset: [0, Math.round(u * 0.01)] } }],
      });
      return { label: t('templates.keywordText', { text: a.text ?? '' }), ops: done() };
    },
  },

  'lower-third': {
    title: 'Name and role lower third',
    description: 'bottom left, a name (text) and a role (subtitle) on a sliding band',
    ai: { when: 'the first time a person speaks on screen: their name and role', avoid: 'a lower third over captions at the bottom of the frame: move one of them' },
    build(doc, compId, a) {
      const { c, add, done } = adder(doc, compId);
      const { accent, font } = look(doc);
      const u = Math.min(c.width, c.height), end = a.at + (a.duration ?? 4), area = safeArea(c.width, c.height);
      // the name and the role measured, each on two lines at most within 70 % of the frame (and the safe area); the band follows them (plan C2)
      const room = Math.min(c.width * 0.7, area.w) - u * 0.05 * 1.6;
      const name = fit(doc, a.text ?? t('common.name'), { width: room, lines: 2, max: Math.round(u * 0.05), min: Math.round(u * 0.032), weight: 700, font });
      const size = Math.round(name.size);
      const role = a.subtitle ? fit(doc, a.subtitle, { width: room, lines: 2, max: Math.max(readableSize(c.width, c.height), Math.round(size * 0.62)), min: readableSize(c.width, c.height), weight: 500, font }) : null;
      const roleSize = role ? Math.round(role.size) : 0, lh = 1.2;
      const nameH = size * (1 + (name.lines.length - 1) * lh), roleH = role ? roleSize * (1 + (role.lines.length - 1) * lh) : 0;
      const pad = size * 0.4, bandH = Math.round(nameH + (role ? roleH + size * 0.2 : 0) + pad * 2);
      const w = Math.round(Math.max(name.width, role?.width ?? 0) + size * 1.6);
      // at the bottom left of the safe area; it slides in from half a size to the left, never past the area's edge
      const x = Math.round(area.x + size * 0.5), y = Math.round(Math.min(c.height * (c.height > c.width ? 0.78 : 0.8), area.y + area.h - bandH / 2));
      const top = y - bandH / 2 + pad;
      const slide = (dx: number, dy: number, t0: number) => ({ $k: [{ t: t0, v: [x - size * 0.5 + dx, y + dy], ease: OUT }, { t: t0 + 0.55, v: [x + dx, y + dy] }, { t: end - 0.35, v: [x + dx, y + dy], ease: IN }, { t: end, v: [x - size * 0.5 + dx, y + dy] }] });
      add('lower-third-band', { type: 'shape.rect', name: t('templates.lowerThird'), in: a.at, out: end, transform: { anchor: [-w / 2, 0], position: slide(0, 0, a.at), opacity: fade(a.at, end) }, props: { size: [w, bandH], radius: Math.round(size * 0.2), fill: 'rgba(11,15,18,0.78)' } });
      add('lower-third-bar', { type: 'shape.rect', name: t('templates.lowerThirdBar'), in: a.at, out: end, transform: { anchor: [-Math.round(size * 0.08), 0], position: slide(0, 0, a.at), opacity: fade(a.at, end) }, props: { size: [Math.round(size * 0.16), bandH], fill: accent } });
      add('lower-third-name', { type: 'text', name: t('templates.lowerThirdName'), in: a.at + 0.1, out: end, transform: { position: slide(size * 0.6, top - y, a.at + 0.1), opacity: fade(a.at + 0.1, end) }, props: { text: name.text, size, weight: 700, color: '#FFFFFF', baseline: 'top', ...(font ? { font } : {}) } });
      if (role) add('lower-third-role', { type: 'text', name: t('templates.lowerThirdRole'), in: a.at + 0.2, out: end, transform: { position: slide(size * 0.6, top + nameH + size * 0.2 - y, a.at + 0.2), opacity: fade(a.at + 0.2, end) }, props: { text: role.text, size: roleSize, weight: 500, color: 'rgba(255,255,255,0.78)', baseline: 'top', ...(font ? { font } : {}) } });
      return { label: t('templates.lowerThirdText', { text: a.text ?? '' }), ops: done() };
    },
  },

  progress: {
    title: 'Progress bar',
    description: 'a thin bar at the bottom that draws itself over the composition (default: its whole length)',
    ai: { when: 'a tutorial or a list of steps: how far the film has gone', avoid: 'a film under 20 s, or one that shows its progress another way' },
    build(doc, compId, a) {
      const { c, add, done } = adder(doc, compId);
      const { accent } = look(doc);
      const h = Math.max(4, Math.round(Math.min(c.width, c.height) * 0.006)), y = c.height - h;
      const end = a.at + (a.duration ?? c.duration - a.at);
      add('progress', {
        type: 'shape.rect', name: t('templates.progress'), in: a.at,
        transform: { position: [0, y], anchor: [0, h / 2], opacity: 0.92 },
        props: { size: { $k: [{ t: a.at, v: [0, h], ease: 'linear' }, { t: end, v: [c.width, h] }] }, fill: accent },
      });
      return { label: t('templates.progress'), ops: done() };
    },
  },

  'end-card': {
    title: 'End card',
    description: 'a plate in the brand\'s colours (the plate and ink tokens) with a line of text and the accent bar, for the end of a piece',
    ai: { when: 'the last seconds: one line, the call to action or the address', avoid: 'more than one line; an end card on a film that ends on an end screen already' },
    build(doc, compId, a) {
      const { c, add, done } = adder(doc, compId);
      const { accent, font } = look(doc);
      const token = (name: string, fallback: string) => (doc.tokens?.[name]?.type === 'color' ? `@${name}` : fallback);
      const plate = token('plate', '#0B0F12'), ink = token('ink', '#FFFFFF');
      const u = Math.min(c.width, c.height), end = a.at + (a.duration ?? 2.5), area = safeArea(c.width, c.height);
      const line = fit(doc, a.text ?? t('templates.title'), { width: area.w, lines: 3, max: Math.round(u * 0.075), min: Math.round(u * 0.04), weight: 800, font, tracking: -0.01 });
      const size = Math.round(line.size), below = (line.lines.length - 1) * size * 1.2;
      add('end-card-plate', { type: 'shape.rect', name: t('templates.endCard'), in: a.at, out: end, transform: { position: [c.width / 2, c.height / 2] }, props: { size: [c.width, c.height], fill: plate } });
      add('end-card-bar', {
        type: 'shape.rect', name: t('templates.bar'), in: a.at + 0.1, out: end,
        transform: { position: [Math.round(area.x + area.w / 2), Math.round(c.height / 2 - below / 2 - size * 0.9)], opacity: fade(a.at + 0.1, end) },
        props: { size: { $k: [{ t: a.at + 0.1, v: [0, Math.round(u * 0.008)], ease: OUT }, { t: a.at + 0.7, v: [Math.round(u * 0.14), Math.round(u * 0.008)] }] }, radius: Math.round(u * 0.004), fill: accent },
      });
      add('end-card-text', { type: 'text', name: `${t('templates.endCard')} · ${a.text ?? ''}`, in: a.at + 0.15, out: end, transform: { position: [Math.round(area.x + area.w / 2), Math.round(c.height / 2 - below / 2 + size * 0.1)], opacity: fade(a.at + 0.15, end) }, props: { text: line.text, size, weight: 800, align: 'center', color: ink, tracking: -0.01, ...(font ? { font } : {}) } });
      return { label: t('templates.endCardText', { text: a.text ?? '' }), ops: done() };
    },
  },
};

/** the dressings that become components: their look built once per format, each use an instance with its words */
const AS_COMPONENT = new Set(['title', 'keyword', 'lower-third', 'end-card']);

/** a short stable hash of a text (the component of a look) */
function shortHash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

/**
 * A dressing placed as an instance of a library component: the template built once from 0 in a
 * composition of the format (its look, its motion), saved as the component
 * `tpl-<template>-<hash>` with its words as parameters (text, subtitle), and
 * an instance at `at` with this use's words. Two keywords of the same look
 * share one component; the instance can be detached into its layers. The
 * captions and the progress bar, one layer each, stay layers.
 */
export function placeTemplate(doc: TrammeDoc, compId: string, name: string, a: TemplateArgs): { label: string; ops: Op[] } {
  const tpl = TEMPLATES[name];
  if (!tpl) throw new Error(`unknown template: ${name}`);
  if (!AS_COMPONENT.has(name)) return tpl.build(doc, compId, a);
  const c = doc.compositions[compId], scratch = '__template';
  const tmp: TrammeDoc = { ...doc, compositions: { ...doc.compositions, [scratch]: { name: tpl.title, width: c.width, height: c.height, fps: c.fps, duration: c.duration, layers: {}, order: [] } } };
  const built = tpl.build(tmp, scratch, { ...a, at: 0 });
  const layers: Record<string, Layer> = {};
  let order: string[] = [];
  const base = pointer('compositions', scratch, 'layers');
  for (const op of built.ops) {
    if (op.op === 'add' && op.path.startsWith(`${base}/`)) layers[op.path.slice(base.length + 1)] = op.value as Layer;
    if (op.op === 'replace' && op.path === pointer('compositions', scratch, 'order')) order = op.value as string[];
  }
  const texts = order.filter((id) => layers[id].type === 'text');
  const params: Record<string, ComponentParam> = {}, values: Record<string, unknown> = {};
  (['text', 'subtitle'] as const).forEach((p, i) => {
    const id = texts[i];
    if (!id) return;
    params[p] = { type: 'text', targets: [`${id}.text`] };
    // a template's words are plain: the styles of its runs stay in its look (plan I3)
    values[p] = plainText(layers[id].props?.text);
  });
  const duration = Math.max(0.1, ...order.map((id) => layers[id].out ?? 0));
  // the look without the words and the names: two uses that differ by their words share it
  const look = Object.fromEntries(order.map((id) => { const { name: _n, ...l } = layers[id]; return [id, texts.includes(id) ? { ...l, props: { ...l.props, text: '' } } : l]; }));
  const id = `tpl-${slug(name)}-${shortHash(JSON.stringify({ look, order, w: c.width, h: c.height, fps: c.fps, duration }))}`;
  const ops: Op[] = [];
  if (!doc.compositions[id]) {
    ops.push({ op: 'add', path: pointer('compositions', id), value: { name: `${tpl.title} (${c.width}×${c.height})`, width: c.width, height: c.height, fps: c.fps, duration, layers, order, params } });
  }
  const { add, done } = adder(doc, compId);
  add(slug(name) || 'dressing', {
    type: 'comp', name: built.label, in: a.at, out: +(a.at + duration).toFixed(4),
    transform: { position: [c.width / 2, c.height / 2] },
    props: { comp: id }, params: values,
  });
  return { label: built.label, ops: [...ops, ...done()] };
}
