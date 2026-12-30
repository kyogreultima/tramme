// Recipes: tools that lay out a whole animated piece in one move (kinetic
// title, bar chart, rolling figure, transition) as ordinary layers and
// keyframes, editable afterwards. They read the style kit's tokens (plate,
// ink, accent, enter, exit, pace, stagger) so a film keeps one motion
// language; the kit tool applies a kit. All of it is a tool of the editor's
// vocabulary: the assistant runs it (use_tool), the user too (/ menu).

import type { EaseSpec, Fitted, KitType, Op, PathValue, ToolContext, ToolType, TrammeDoc, Vec2 } from '@tramme/core';
import { arcPoints, drawnPathOf, pointer, readableSize, readData, safeArea, splitItems, spokenTimes, ToolError } from '@tramme/core';
import { fit, measure } from './fit.ts';

export { fit, measure };
import { adder } from './templates.ts';
import { clip, isToolAsset, mediaAssetsOf } from './model.ts';
import { slugOf } from './typefaces/files.ts';
import { spokenOf } from './moments.ts';
import { SURFACES, surfaceLayer, type SurfaceKind } from './surfaces.ts';

// ── the look of the document ─────────────────────────────────
type Bezier = [number, number, number, number];
const ENTER: Bezier = [0.16, 1, 0.3, 1], EXIT: Bezier = [0.7, 0, 0.84, 0], POP: Bezier = [0.34, 1.56, 0.64, 1];
const STANDARD: Bezier = [0.4, 0, 0.2, 1], EMPHASIZED: Bezier = [0.2, 0, 0, 1];

/** a token when the document has one of that type, a fallback otherwise */
export function style(doc: TrammeDoc) {
  const has = (n: string, type: string) => doc.tokens?.[n]?.type === type;
  const num = (n: string, d: number) => (has(n, 'number') ? Number(doc.tokens[n].value) || d : d);
  const fonts = Object.entries(doc.assets).filter(([, a]) => a.type === 'font');
  /** the face of the text: the font asset named "(text)" when the film has one, else its first font */
  const named = (role: string) => fonts.find(([, a]) => (a.name ?? '').toLowerCase().endsWith(`(${role})`))?.[0];
  const font = named('text') ?? fonts[0]?.[0] ?? null;
  const firstColor = Object.entries(doc.tokens ?? {}).find(([n, t]) => t.type === 'color' && !/plate|bg|back|ink|night|paper/i.test(n))?.[0];
  return {
    accent: has('accent', 'color') ? '@accent' : firstColor ? `@${firstColor}` : '#2EC4B6',
    accent2: has('accent2', 'color') ? '@accent2' : has('accent', 'color') ? '@accent' : '#F4B860',
    ink: has('ink', 'color') ? '@ink' : '#FFFFFF',
    /** the kit's plate when the document has one; each recipe says what it falls back to */
    plate: has('plate', 'color') ? '@plate' : undefined,
    enter: (has('enter', 'ease') ? '@enter' : ENTER) as EaseSpec,
    exit: (has('exit', 'ease') ? '@exit' : EXIT) as EaseSpec,
    standard: (has('standard', 'ease') ? '@standard' : STANDARD) as EaseSpec,
    emphasized: (has('emphasized', 'ease') ? '@emphasized' : EMPHASIZED) as EaseSpec,
    pace: num('pace', 0.6),
    stagger: num('stagger', 0.06),
    font,
    /** the face of headlines: the font asset named "(display)" when the film has one, else the text face */
    display: named('display') ?? font,
  };
}

/** the width of a counter: digits in equal cells (the widest digit), other signs at their own width, as the node draws it */
export function counterWidth(doc: TrammeDoc, text: string, size: number, weight: number, font: string | null): number {
  const cell = Math.max(...'0123456789'.split('').map((d) => measure(doc, d, size, weight, font)));
  return [...text].reduce((w, ch) => w + (/\d/.test(ch) ? cell : measure(doc, ch, size, weight, font)), 0);
}

export const r = (x: number) => Math.round(x * 100) / 100;

/**
 * The opacity of an entrance from t0 to t1, held, then the shared fade out
 * (the 0.35 s before end). When time is short (a slow kit, a brief piece) the
 * entrance is squeezed before the fade: keys out of order are refused.
 */
export function enterThenOut(s: { enter: EaseSpec; exit: EaseSpec }, t0: number, t1: number, end: number) {
  const out = r(end - 0.35), b = Math.min(r(t1), out), a = Math.min(r(t0), b);
  return { $k: [{ t: a, v: 0, ease: s.enter }, { t: b, v: 1 }, { t: out, v: 1, ease: s.exit }, { t: end, v: 0 }] };
}
export const compOf = (ctx: ToolContext) => ctx.doc.compositions[ctx.compId];
const atOf = (ctx: ToolContext, at?: number) => r(at ?? ctx.time);

// ── kinetic title ────────────────────────────────────────────
interface TitleArgs { text: string; at?: number; duration?: number; style?: 'rise' | 'pop' | 'slide' | 'blur'; place?: 'top' | 'center' | 'bottom'; emphasis?: number; size?: number; spoken?: boolean }

const kineticTitle: ToolType<TitleArgs> = {
  name: 'kinetic-title', title: 'Kinetic title', description: 'a title whose words enter one after the other (rise, pop, slide or blur), one word in the accent colour',
  input: {
    type: 'object',
    properties: {
      text: { type: 'string', title: 'Text' },
      style: { enum: ['rise', 'pop', 'slide', 'blur'], title: 'Style' },
      emphasis: { type: 'integer', minimum: 1, title: 'Word in colour', description: 'its rank in the title (1: the first)' },
      at: { type: 'number', minimum: 0, title: 'Start (s)' },
      duration: { type: 'number', minimum: 0.5, title: 'Duration (s)' },
      place: { enum: ['top', 'center', 'bottom'], title: 'Place' },
      size: { type: 'number', minimum: 8, title: 'Size (px)' },
      spoken: { type: 'boolean', title: 'With the voice', description: 'each word enters as it is said (the transcript of the composition, near the start given); it stays 1.5 s after the last unless a duration is given' },
    },
    required: ['text'],
  },
  ai: { when: 'titles and key phrases that deserve energy: rise for a calm tone, pop for a punchy one, blur for a cinematic one; 2 to 7 words. Over someone speaking, a section title or a key phrase they say: spoken, so it is written with the voice', avoid: 'whole sentences of more than 10 words' },
  run(a, ctx) {
    if (!a.spoken) return kineticOf(a, ctx);
    return spokenOf(ctx).then((words) => {
      const found = spokenTimes(words, a.text, a.at ?? ctx.time, 15);
      if (!found) throw new ToolError('not-said', `kinetic-title: "${a.text}" is not said near ${r(a.at ?? ctx.time)} s: give the start where it is said, or leave spoken out`, { text: a.text });
      const times = found.times.map((x) => r(Math.max(0, x - 0.08))), at = times[0];
      return kineticOf({ ...a, at, duration: a.duration ?? Math.max(1, r(found.said.e + 1.5 - at)) }, ctx, times);
    });
  },
};

const kindOf = (a: TitleArgs) => a.style ?? 'rise';

/** the kinetic title's layers; `times`: when each word enters (with the voice), else one after the other from the start */
function kineticOf(a: TitleArgs, ctx: ToolContext, times?: number[]) {
  const doc = ctx.doc, c = compOf(ctx), s = style(doc), at = atOf(ctx, a.at), end = r(at + (a.duration ?? 3));
  const u = Math.min(c.width, c.height), weight = 800, area = safeArea(c.width, c.height);
  if (!a.text?.trim()) throw new ToolError('needs-text', 'kinetic-title: text is empty');
  // balanced lines in the safe area, smaller when the title is long (plan C1); a size asked for is where it starts
  const want = a.size ?? Math.round(u * (c.height > c.width ? 0.1 : 0.085));
  // a word is laid alone (its own layer): a little room for what a line measured whole and a row of words differ by
  const fitted = fit(doc, a.text, { width: area.w * 0.97, lines: 4, max: want, min: Math.min(want, Math.round(u * 0.045)), weight, font: s.display, tracking: -0.01 });
  const size = Math.round(fitted.size), space = measure(doc, ' ', size, weight, s.display);
  let rank = 0;
  const lines = fitted.lines.map((line) => line.split(' ').filter(Boolean).map((word) => ({ word, w: measure(doc, word, size, weight, s.display) - 0.01 * size * Math.max(0, [...word].length - 1), i: rank++ })));
  const words = lines.flat().map((x) => x.word);
  // the block, its entrance's rise below it included, kept in the safe area
  const lh = size * 1.12, half = ((lines.length - 1) * lh) / 2, rise = kindOf(a) === 'rise' ? size * 0.55 : 0;
  const placed = a.place === 'top' ? c.height * 0.22 : a.place === 'bottom' ? c.height * 0.74 : c.height * 0.48;
  const y = Math.min(Math.max(placed, area.y + half + size * 0.5), area.y + area.h - half - size * 0.5 - rise);
  const { add, done } = adder(doc, ctx.compId);
  const children: string[] = [];
  const kind = kindOf(a);
  lines.forEach((line, li) => {
    const total = line.reduce((t, x, k) => t + x.w + (k ? space : 0), 0);
    let x = -total / 2;
    for (const { word, w, i } of line) {
      const t0 = times ? Math.min(times[i] ?? at, r(end - 0.5)) : r(at + i * s.stagger), t1 = r(t0 + s.pace), cx = r(x + w / 2), cy = r(li * lh - ((lines.length - 1) * lh) / 2);
      const pos: Vec2 = [cx, cy];
      const transform: Record<string, unknown> = {
        anchor: [r(w / 2), 0],
        opacity: { $k: [{ t: t0, v: 0, ease: s.enter }, { t: r(t0 + s.pace * 0.6), v: 1 }] },
      };
      const effects: unknown[] = [];
      if (kind === 'rise') transform.position = { $k: [{ t: t0, v: [cx, r(cy + size * 0.55)], ease: s.enter }, { t: t1, v: pos }] };
      else if (kind === 'slide') transform.position = { $k: [{ t: t0, v: [r(cx - size * 0.6), cy], ease: s.enter }, { t: t1, v: pos }] };
      else transform.position = pos;
      if (kind === 'pop') transform.scale = { $k: [{ t: t0, v: [0.45, 0.45], ease: POP }, { t: t1, v: [1, 1] }] };
      if (kind === 'blur') effects.push({ id: 'blur', type: 'fx.blur', props: { radius: { $k: [{ t: t0, v: Math.round(size * 0.25), ease: s.enter }, { t: r(t1 + 0.1), v: 0 }] } } });
      children.push(add(`word-${i + 1}`, {
        type: 'text', name: word, transform, ...(effects.length ? { effects } : {}),
        props: { text: word, size, weight, align: 'left', baseline: 'middle', tracking: -0.01, color: a.emphasis === i + 1 ? s.accent : s.ink, ...(s.display ? { font: s.display } : {}) },
      }, false));
      x += w + space;
    }
  });
  // the whole title leaves together
  add('kinetic-title', {
    type: 'group', props: { isolate: true }, name: clip(a.text, 39), in: at, out: end,
    transform: { position: [r(area.x + area.w / 2), r(y)], opacity: { $k: [{ t: r(end - 0.35), v: 1, ease: s.exit }, { t: end, v: 0 }] } },
    children,
  });
  return { ops: done(), label: `Kinetic title "${a.text}"`, text: `Kinetic title (${kind}), ${words.length} word(s) on ${lines.length} line(s), from ${at} to ${end} s${times ? `, each word as it is said (${times.map((x) => `${x} s`).join(', ')})` : ''}.` };
}

// ── bar chart ────────────────────────────────────────────────
/** "Label: 12, Other: 30" or "12, 30, 45" */
/** « Label: value » items (core's readData, plan C9): the rows read, and what could not be */
export function parseData(data: string): { label: string; value: number }[] {
  return readData(data).rows.map(({ label, value }) => ({ label, value }));
}

interface ChartArgs { data: string; title?: string; unit?: string; at?: number; duration?: number }

const barChart: ToolType<ChartArgs> = {
  name: 'bar-chart', title: 'Bar chart', description: 'animated bars that grow one after the other, with their values rolling up and their labels',
  input: {
    type: 'object',
    properties: {
      data: { type: 'string', title: 'Data', description: '"Label: value" separated by commas, e.g. "2022: 12, 2023: 30, 2024: 45"' },
      title: { type: 'string', title: 'Title' },
      unit: { type: 'string', title: 'Unit', description: 'after each value, e.g. "%" or " k€"' },
      at: { type: 'number', minimum: 0, title: 'Start (s)' },
      duration: { type: 'number', minimum: 1, title: 'Duration (s)' },
    },
    required: ['data'],
  },
  ai: { when: 'comparing 2 to 8 values; the highest bar in the accent colour draws the eye', avoid: 'more than 8 bars, or values that need decimals to differ' },
  run(a, ctx) {
    const read = readData(a.data), rows = read.rows;
    if (rows.length < 1) throw new ToolError('needs-data', `bar-chart: no value in data (expected "Label: 12, Other: 30")${read.unread.length ? `; not understood: ${read.unread.map((x) => `"${x}"`).join(', ')}` : ''}`);
    if (rows.length > 12) throw new ToolError('too-many', 'bar-chart: 12 bars at most', { max: 12 });
    const doc = ctx.doc, c = compOf(ctx), s = style(doc), at = atOf(ctx, a.at), end = r(at + (a.duration ?? 5));
    // the plot from the lowest value to the highest, zero included: a negative bar hangs under the axis (plan C9)
    const u = Math.min(c.width, c.height), top = Math.max(...rows.map((x) => x.value), 0), low = Math.min(...rows.map((x) => x.value), 0), span = Math.max(top - low, 1e-9), area = safeArea(c.width, c.height);
    // everything inside the safe area (plan C1): the title on top, the labels under the axis, the bars and their values between
    const boxW = area.w, slot = boxW / rows.length, bw = r(slot * 0.62), cx = area.x + area.w / 2;
    const title = a.title ? fit(doc, a.title, { width: area.w, lines: 2, max: Math.round(u * 0.055), min: Math.round(u * 0.035), weight: 800, font: s.display }) : null;
    const titleSize = title ? Math.round(title.size) : 0, titleH = title ? titleSize * (1 + (title.lines.length - 1) * 1.2) : 0;
    // the labels at one size, each on two lines at most within its slot
    const rd = readableSize(c.width, c.height), labelFits = rows.map((row) => fit(doc, row.label, { width: slot * 0.92, lines: 2, max: Math.max(rd, Math.round(u * 0.034)), min: rd, weight: 500, font: s.font }));
    const labelSize = Math.round(Math.min(...labelFits.map((f) => f.size)));
    const labels = rows.map((row) => fit(doc, row.label, { width: slot * 0.92, lines: 2, max: labelSize, min: labelSize, weight: 500, font: s.font }));
    const labelLines = Math.max(...labels.map((f) => f.lines.length)), labelH = labelSize * (1 + (labelLines - 1) * 1.2);
    // the values as wide as their slot at most
    const shownOf = (v: number) => `${Number.isInteger(v) ? v : v.toFixed(1)}`;
    const widest = Math.max(...rows.map((row) => counterWidth(doc, shownOf(row.value), 100, 800, s.font) / 100 + (a.unit ? measure(doc, a.unit, 70, 600, s.font) / 100 + 0.08 : 0)));
    const valueSize = Math.max(8, Math.round(Math.min(u * 0.052, (slot * 0.94) / Math.max(widest, 1e-6))));
    // the labels under the lowest bar; the axis at zero, as high above them as the negative values reach
    const bottom = r(area.y + area.h - labelH - labelSize * 0.6) - (low < 0 ? valueSize * 1.3 : 0);
    const boxH = Math.max(u * 0.05, bottom - (area.y + (title ? titleH + u * 0.03 : 0) + (top > 0 ? valueSize * 1.3 : 0)));
    const base = r(bottom - boxH * (-low / span)), labelsAt = r(bottom + (low < 0 ? valueSize * 1.3 : 0));
    const { add, done } = adder(doc, ctx.compId);
    const fadeOut = { $k: [{ t: r(end - 0.35), v: 1, ease: s.exit }, { t: end, v: 0 }] };
    const titleY = r(area.y + titleSize * 0.56);
    if (title) add('chart-title', { type: 'text', name: a.title, in: at, out: end, transform: { position: { $k: [{ t: at, v: [r(cx), r(titleY + u * 0.03)], ease: s.enter }, { t: r(at + s.pace), v: [r(cx), titleY] }] }, opacity: { $k: [{ t: at, v: 0, ease: s.enter }, { t: r(at + s.pace), v: 1 }, { t: r(end - 0.35), v: 1, ease: s.exit }, { t: end, v: 0 }] } }, props: { text: title.text, size: titleSize, weight: 800, align: 'center', baseline: 'middle', color: s.ink, ...(s.display ? { font: s.display } : {}) } });
    add('chart-axis', { type: 'shape.rect', name: 'Axis', in: at, out: end, transform: { position: [r(cx), base], scale: { $k: [{ t: at, v: [0, 1], ease: s.enter }, { t: r(at + s.pace), v: [1, 1] }] }, opacity: fadeOut }, props: { size: [r(boxW), Math.max(2, Math.round(u * 0.004))], fill: s.ink } });
    const best = rows.reduce((b, x, i) => (x.value > rows[b].value ? i : b), 0);
    rows.forEach((row, i) => {
      const down = row.value < 0, x = r(area.x + slot * (i + 0.5)), h = r(Math.max(2, (Math.abs(row.value) / span) * boxH));
      const t0 = r(at + 0.2 + i * Math.max(s.stagger, 0.08)), t1 = r(t0 + s.pace * 1.6);
      add(`bar-${i + 1}`, { type: 'shape.rect', name: `${row.label} · bar`, in: at, out: end, transform: { anchor: [0, r(down ? -h / 2 : h / 2)], position: [x, base], scale: { $k: [{ t: t0, v: [1, 0], ease: s.enter }, { t: t1, v: [1, 1] }] }, opacity: fadeOut }, props: { size: [bw, h], radius: Math.round(bw * 0.08), fill: i === best ? s.accent : s.ink } });
      // the value above a bar, under a negative one
      const valueAt = down ? r(base + h + valueSize * 0.95) : r(base - h - u * 0.025);
      const shown = shownOf(row.value);
      add(`bar-value-${i + 1}`, { type: 'text.counter', name: `${row.label} · value`, in: t0, out: end, transform: { position: { $k: [{ t: t0, v: [x, r(down ? base + valueSize : base - u * 0.02)], ease: s.enter }, { t: t1, v: [x, valueAt] }] }, opacity: { $k: [{ t: t0, v: 0, ease: s.enter }, { t: r(t0 + 0.2), v: 1 }, { t: r(end - 0.35), v: 1, ease: s.exit }, { t: end, v: 0 }] } }, props: { from: shown.replace(/\d/g, '0'), to: shown, progress: { $k: [{ t: t0, v: 0, ease: s.enter }, { t: t1, v: 1 }] }, turns: 0, size: valueSize, weight: 800, align: 'center', color: s.ink, ...(s.font ? { font: s.font } : {}) } });
      if (a.unit) add(`bar-unit-${i + 1}`, { type: 'text', name: `${row.label} · unit`, in: t1, out: end, transform: { position: [r(x + counterWidth(doc, shown, valueSize, 800, s.font) / 2 + valueSize * 0.08), valueAt], opacity: { $k: [{ t: t1, v: 0, ease: s.enter }, { t: r(t1 + 0.25), v: 1 }, { t: r(end - 0.35), v: 1, ease: s.exit }, { t: end, v: 0 }] } }, props: { text: a.unit, size: Math.round(valueSize * 0.7), weight: 600, align: 'left', color: s.ink, ...(s.font ? { font: s.font } : {}) } });
      add(`bar-label-${i + 1}`, { type: 'text', name: `${row.label} · label`, in: at, out: end, transform: { position: [x, r(labelsAt + labelSize * 0.5)], opacity: { $k: [{ t: t0, v: 0, ease: s.enter }, { t: r(t0 + s.pace), v: 1 }, { t: r(end - 0.35), v: 1, ease: s.exit }, { t: end, v: 0 }] } }, props: { text: labels[i].text, size: labelSize, weight: 500, align: 'center', baseline: 'top', color: s.ink, ...(s.font ? { font: s.font } : {}) } });
    });
    return { ops: done(), label: `Bar chart${a.title ? ` "${a.title}"` : ''}`, text: `Bar chart of ${rows.length} value(s) (highest: ${rows[best].label}, in the accent colour), from ${at} to ${end} s.${read.unread.length ? ` Not understood, left out: ${read.unread.map((x) => `"${x}"`).join(', ')}.` : ''}` };
  },
};

// ── a figure that rolls up ───────────────────────────────────
interface StatArgs { value: string; label?: string; at?: number; duration?: number; place?: 'top' | 'center' | 'bottom' }

const stat: ToolType<StatArgs> = {
  name: 'stat', title: 'Key figure', description: 'a big number rolling up like a counter, with a line of text below it',
  input: {
    type: 'object',
    properties: {
      value: { type: 'string', title: 'Value', description: 'as shown, e.g. "1,250", "98%", "$3.2M"' },
      label: { type: 'string', title: 'Label' },
      at: { type: 'number', minimum: 0, title: 'Start (s)' },
      duration: { type: 'number', minimum: 1, title: 'Duration (s)' },
      place: { enum: ['top', 'center', 'bottom'], title: 'Place' },
    },
    required: ['value'],
  },
  ai: { when: 'one striking number said in the voice-over or the key result of a story', avoid: 'two figures on screen at once; a figure the voice does not say' },
  run(a, ctx) {
    if (!/\d/.test(a.value)) throw new ToolError('needs-digits', 'stat: the value needs digits');
    const doc = ctx.doc, c = compOf(ctx), s = style(doc), at = atOf(ctx, a.at), end = r(at + (a.duration ?? 3));
    const u = Math.min(c.width, c.height), area = safeArea(c.width, c.height), cx = r(area.x + area.w / 2);
    // the figure as wide as the safe area at most, its line under it on two lines at most (plan C1)
    const size = Math.round(Math.min(u * 0.22, area.w / Math.max(1e-6, counterWidth(doc, a.value, 100, 900, s.display) / 100)));
    const label = a.label ? fit(doc, a.label, { width: area.w, lines: 2, max: Math.round(u * 0.05), min: Math.round(u * 0.03), weight: 600, font: s.font }) : null;
    const labelH = label ? label.size * (1 + (label.lines.length - 1) * 1.2) + size * 0.42 : size * 0.2;
    const want = a.place === 'top' ? c.height * 0.3 : a.place === 'bottom' ? c.height * 0.66 : c.height * 0.46;
    const y = Math.min(Math.max(want, area.y + size * 0.8), area.y + area.h - labelH - size * 0.15);
    const roll = r(Math.max(0.9, s.pace * 2.2));
    const { add, done } = adder(doc, ctx.compId);
    const fade = (t0: number) => enterThenOut(s, t0, t0 + s.pace * 0.6, end);
    add('stat-value', { type: 'text.counter', name: a.value, in: at, out: end, transform: { position: { $k: [{ t: at, v: [cx, r(y + size * 0.15)], ease: s.enter }, { t: r(at + s.pace), v: [cx, r(y)] }] }, opacity: fade(at) }, props: { from: a.value.replace(/\d/g, '0'), to: a.value, progress: { $k: [{ t: at, v: 0, ease: s.enter }, { t: r(at + roll), v: 1 }] }, turns: 1, size, weight: 900, align: 'center', color: s.accent, ...(s.display ? { font: s.display } : {}) } });
    if (label) add('stat-label', { type: 'text', name: a.label, in: at, out: end, transform: { position: { $k: [{ t: r(at + roll * 0.6), v: [cx, r(y + size * 0.42)], ease: s.enter }, { t: r(at + roll * 0.6 + s.pace), v: [cx, r(y + size * 0.36)] }] }, opacity: fade(r(at + roll * 0.6)) }, props: { text: label.text, size: Math.round(label.size), weight: 600, align: 'center', baseline: 'top', color: s.ink, ...(s.font ? { font: s.font } : {}) } });
    return { ops: done(), label: `Key figure ${a.value}`, text: `Key figure ${a.value} rolling up from ${at} s for ${roll} s, on screen until ${end} s.` };
  },
};

// ── transition ───────────────────────────────────────────────
interface TransitionArgs { at?: number; style?: 'wipe' | 'circle' | 'bars' | 'flash'; duration?: number }

const transition: ToolType<TransitionArgs> = {
  name: 'transition', title: 'Transition', description: 'a shape that covers the frame at a cut and uncovers the next scene: wipe, circle, bars or flash',
  input: {
    type: 'object',
    properties: {
      at: { type: 'number', minimum: 0, title: 'Cut (s)', description: 'the moment the frame is fully covered' },
      style: { enum: ['wipe', 'circle', 'bars', 'flash'], title: 'Style' },
      duration: { type: 'number', minimum: 0.2, maximum: 3, title: 'Duration (s)' },
    },
  },
  ai: { when: 'between two scenes or sections; place the cut of the scenes exactly at `at`; one style per film', avoid: 'more than one transition every 4 s' },
  run(a, ctx) {
    const doc = ctx.doc, c = compOf(ctx), s = style(doc), cut = atOf(ctx, a.at), d = a.duration ?? 0.8;
    const t0 = r(Math.max(0, cut - d / 2)), t1 = r(Math.min(c.duration, cut + d / 2)), W = c.width, H = c.height;
    const { add, done } = adder(doc, ctx.compId);
    // the kit's transition when the film has one (plan F15.1)
    const kitStyle = stringToken(doc, KIT_WITH_TOKENS.transition) as typeof a.style;
    const kind = a.style ?? (kitStyle && ['wipe', 'circle', 'bars', 'flash'].includes(kitStyle) ? kitStyle : 'wipe');
    if (kind === 'wipe') {
      add('transition', { type: 'shape.rect', name: 'Transition · wipe', in: t0, out: t1, transform: { position: { $k: [{ t: t0, v: [r(-W * 0.6), r(H / 2)], ease: s.enter }, { t: cut, v: [r(W / 2), r(H / 2)], ease: s.exit }, { t: t1, v: [r(W * 1.6), r(H / 2)] }] }, rotation: 0 }, props: { size: [r(W * 1.2), r(H * 1.1)], fill: s.accent } });
    } else if (kind === 'circle') {
      const D = r(Math.hypot(W, H) * 1.05);
      add('transition', { type: 'shape.ellipse', name: 'Transition · circle', in: t0, out: t1, transform: { position: [r(W / 2), r(H / 2)], scale: { $k: [{ t: t0, v: [0, 0], ease: s.enter }, { t: cut, v: [1, 1], ease: s.exit }, { t: t1, v: [0, 0] }] } }, props: { size: [D, D], fill: s.accent } });
    } else if (kind === 'bars') {
      const n = 5, bh = r(H / n + 2);
      for (let i = 0; i < n; i++) {
        const k = r(i * Math.min(0.05, d / 12));
        add(`transition-bar-${i + 1}`, { type: 'shape.rect', name: `Transition · bar ${i + 1}`, in: t0, out: t1, transform: { position: { $k: [{ t: r(t0 + k), v: [r(-W * 0.55), r(bh * (i + 0.5))], ease: s.enter }, { t: r(cut - (n - 1) * Math.min(0.05, d / 12) + k), v: [r(W / 2), r(bh * (i + 0.5))], ease: s.exit }, { t: r(Math.min(t1, cut + k + d / 2 - (n - 1) * Math.min(0.05, d / 12))), v: [r(W * 1.55), r(bh * (i + 0.5))] }] } }, props: { size: [r(W * 1.1), bh], fill: i % 2 ? s.accent2 : s.accent } });
      }
    } else {
      add('transition', { type: 'shape.rect', name: 'Transition · flash', in: t0, out: t1, transform: { position: [r(W / 2), r(H / 2)], opacity: { $k: [{ t: t0, v: 0, ease: [0.5, 0, 1, 1] }, { t: cut, v: 1, ease: [0, 0, 0.3, 1] }, { t: t1, v: 0 }] } }, props: { size: [W, H], fill: '#FFFFFF' } });
    }
    return { ops: done(), label: `Transition (${kind}) at ${cut} s`, text: `Transition ${kind} from ${t0} to ${t1} s, the frame fully covered at ${cut} s: cut the scenes there.` };
  },
};

// ── a quote, word by word ────────────────────────────────────
const quote: ToolType<{ text: string; author?: string; at?: number; duration?: number; place?: 'top' | 'center' | 'bottom'; emphasis?: number }> = {
  name: 'quote', title: 'Word-by-word quote', description: 'a quotation that appears word by word, quietly, with its author line and one word in the accent colour',
  input: {
    type: 'object',
    properties: {
      text: { type: 'string', title: 'Quote' },
      author: { type: 'string', title: 'Author' },
      emphasis: { type: 'integer', minimum: 1, title: 'Word in colour', description: 'its rank in the quote (1: the first)' },
      at: { type: 'number', minimum: 0, title: 'Start (s)' },
      duration: { type: 'number', minimum: 1, title: 'Duration (s)' },
      place: { enum: ['top', 'center', 'bottom'], title: 'Place' },
    },
    required: ['text'],
  },
  ai: { when: 'a said or written sentence worth dwelling on: testimonial, epigraph, interview pull', avoid: 'more than 25 words, or quotes that need two voices' },
  run(a, ctx) {
    const doc = ctx.doc, c = compOf(ctx), s = style(doc), at = atOf(ctx, a.at), end = r(at + (a.duration ?? 5));
    const u = Math.min(c.width, c.height), weight = 500, area = safeArea(c.width, c.height);
    if (!a.text?.trim()) throw new ToolError('needs-text', 'quote: text is empty');
    // balanced lines in the safe area, smaller for a long quote (plan C1); each word its own layer, so a little room
    const fitted = fit(doc, a.text, { width: area.w * 0.97, lines: 6, max: a.text.length > 120 ? Math.round(u * 0.062) : Math.round(u * 0.075), min: Math.round(u * 0.035), weight, font: s.display });
    const size = Math.round(fitted.size), lines = fitted.lines.map((l) => l.split(' ').filter(Boolean)), words = lines.flat();
    const rd = readableSize(c.width, c.height), author = a.author ? fit(doc, `— ${a.author}`, { width: area.w, lines: 1, max: Math.max(rd, Math.round(size * 0.42)), min: rd, weight: 600, font: s.font, tracking: 0.04 }) : null;
    const lh = size * 1.34;
    // the block from the quote mark's top to the author line's foot, kept in the safe area
    const above = (lines.length * lh) / 2 + size * 0.28 + size * 2.4 * 0.8, below = author ? (lines.length * lh) / 2 + size * 0.6 + author.size : ((lines.length - 1) * lh) / 2 + size;
    const want = a.place === 'top' ? c.height * 0.26 : a.place === 'bottom' ? c.height * 0.62 : c.height * 0.42;
    const y = Math.min(Math.max(want, area.y + above), area.y + area.h - below);
    const { add, done } = adder(doc, ctx.compId);
    const children: string[] = [];
    children.push(add('quote-mark', { type: 'text', name: 'Quote mark', transform: { position: [0, r(-(lines.length * lh) / 2 - size * 0.28)], opacity: { $k: [{ t: at, v: 0, ease: s.enter }, { t: r(at + s.pace), v: 1 }] } }, props: { text: '“', size: Math.round(size * 2.4), weight: 900, align: 'left', baseline: 'alphabetic', color: s.accent, ...(s.display ? { font: s.display } : {}) } }, false));
    let rank = 0;
    const space = measure(doc, ' ', size, weight, s.display);
    lines.forEach((line, li) => {
      const total = line.reduce((t, wd) => t + measure(doc, wd, size, weight, s.display), 0) + space * (line.length - 1);
      let x = -total / 2;
      for (const word of line) {
        const w = measure(doc, word, size, weight, s.display), t0 = r(at + 0.25 + rank * s.stagger * 1.6), cy = r(li * lh - ((lines.length - 1) * lh) / 2);
        children.push(add(`quote-word-${rank + 1}`, { type: 'text', name: word, transform: { anchor: [0, 0], position: [r(x), cy], opacity: { $k: [{ t: t0, v: 0, ease: s.enter }, { t: r(t0 + s.pace * 0.9), v: 1 }] } }, props: { text: word, size, weight, align: 'left', baseline: 'top', color: a.emphasis === rank + 1 ? s.accent : s.ink, ...(s.display ? { font: s.display } : {}) } }, false));
        x += w + space;
        rank++;
      }
    });
    if (author) children.push(add('quote-author', { type: 'text', name: a.author, transform: { position: [0, r((lines.length * lh) / 2 + size * 0.6)], opacity: { $k: [{ t: r(at + 0.25 + rank * s.stagger * 1.6 + s.pace * 0.4), v: 0, ease: s.enter }, { t: r(at + 0.25 + rank * s.stagger * 1.6 + s.pace * 1.2), v: 1 }] } }, props: { text: author.text, size: Math.round(author.size), weight: 600, align: 'center', baseline: 'top', tracking: 0.04, color: s.ink, ...(s.font ? { font: s.font } : {}) } }, false));
    add('quote', { type: 'group', props: { isolate: true }, name: clip(a.text, 39), in: at, out: end, transform: { position: [r(area.x + area.w / 2), r(y)], opacity: { $k: [{ t: r(end - 0.35), v: 1, ease: s.exit }, { t: end, v: 0 }] } }, children });
    return { ops: done(), label: `Quote${a.author ? ` — ${a.author}` : ''}`, text: `Quote of ${words.length} word(s) on ${lines.length} line(s), one word every ${r(s.stagger * 1.6)} s from ${at} s, on screen until ${end} s.` };
  },
};

// ── a logo that reveals itself ───────────────────────────────
const logoReveal: ToolType<{ logo?: string; name?: string; style?: 'iris' | 'wipe' | 'rise'; at?: number; duration?: number }> = {
  name: 'logo-reveal', title: 'Logo reveal', description: 'a logo (an image asset) that appears with an iris, a wipe or a rise, and holds: the intro card of a film',
  input: {
    type: 'object',
    properties: {
      logo: { type: 'string', format: 'asset', assetType: 'image', title: 'Logo' },
      name: { type: 'string', title: 'Name', description: 'a line of text under the logo' },
      style: { enum: ['iris', 'wipe', 'rise'], title: 'Style' },
      at: { type: 'number', minimum: 0, title: 'Start (s)' },
      duration: { type: 'number', minimum: 1, title: 'Duration (s)' },
    },
  },
  ai: { when: 'opening or closing a film with a brand: iris for a modern tone, wipe for a bold one, rise for a calm one', avoid: 'more than one reveal in the same film' },
  run(a, ctx) {
    const doc = ctx.doc, c = compOf(ctx), s = style(doc), at = atOf(ctx, a.at), end = r(at + (a.duration ?? 3));
    const u = Math.min(c.width, c.height);
    const images = Object.entries(doc.assets).filter(([, x]) => x.type === 'image');
    const id = a.logo ?? mediaAssetsOf(doc, ctx.compId, ctx.selection, ['image'])[0] ?? images.filter(([aid, x]) => !isToolAsset(aid, x)).at(-1)?.[0];
    if (!id) throw new ToolError('needs-logo', 'logo-reveal: the project has no picture for the logo: join one to a message and run again');
    const { add, done } = adder(doc, ctx.compId);
    // the logo and its name on the safe area's middle, the name on two lines at most within it (plan C1)
    const area = safeArea(c.width, c.height), cxa = area.x + area.w / 2;
    const nameFit = a.name ? fit(doc, a.name, { width: area.w, lines: 2, max: Math.max(readableSize(c.width, c.height), Math.round(u * 0.035)), min: readableSize(c.width, c.height), weight: 600, font: s.font, tracking: 0.18 }) : null;
    const box = u * 0.34, kind = a.style ?? 'iris';
    const y = nameFit ? Math.min(c.height * 0.44, area.y + area.h - box * 0.72 - nameFit.size * (1 + (nameFit.lines.length - 1) * 1.2)) : c.height * 0.48;
    const hold = { $k: [{ t: r(end - 0.35), v: 1, ease: s.exit }, { t: end, v: 0 }] };
    const transform: Record<string, unknown> = { position: [r(cxa), r(y)], opacity: hold };
    const effects: unknown[] = [];
    if (kind === 'iris') {
      const mask = add('logo-mask', { type: 'shape.ellipse', name: 'Logo · iris', visible: false, in: at, out: end, transform: { position: [r(cxa), r(y)], scale: { $k: [{ t: at, v: [0, 0], ease: s.emphasized }, { t: r(at + s.pace * 1.6), v: [1, 1] }] } }, props: { size: [r(box * 1.6), r(box * 1.6)], fill: '#FFFFFF' } });
      effects.push({ id: 'reveal', type: 'fx.matte', props: { source: mask, mode: 'alpha' } });
    } else if (kind === 'wipe') {
      // the rect is drawn centred on its origin: the anchor sits on its left edge, so the wipe grows from there
      const mask = add('logo-mask', { type: 'shape.rect', name: 'Logo · wipe', visible: false, in: at, out: end, transform: { anchor: [-r(box / 2), 0], position: [r(cxa - box / 2), r(y)], scale: { $k: [{ t: at, v: [0, 1], ease: s.emphasized }, { t: r(at + s.pace * 1.6), v: [1, 1] }] } }, props: { size: [r(box), r(box)], fill: '#FFFFFF' } });
      effects.push({ id: 'reveal', type: 'fx.matte', props: { source: mask, mode: 'alpha' } });
    } else {
      transform.position = { $k: [{ t: at, v: [r(cxa), r(y + u * 0.05)], ease: s.enter }, { t: r(at + s.pace * 1.4), v: [r(cxa), r(y)] }] };
      transform.opacity = enterThenOut(s, at, at + s.pace, end);
    }
    add('logo', { type: 'image', name: doc.assets[id]?.name ?? id, in: at, out: end, ...(effects.length ? { effects } : {}), transform, props: { image: id, size: [r(box), r(box)], fit: 'contain' } });
    if (a.name) add('logo-name', { type: 'text', name: a.name, in: at, out: end, transform: { position: [r(cxa), r(y + box * 0.72)], opacity: enterThenOut(s, at + s.pace * 0.8, at + s.pace * 1.5, end) }, props: { text: nameFit!.text, size: Math.round(nameFit!.size), weight: 600, align: 'center', baseline: 'top', tracking: 0.18, color: s.ink, ...(s.font ? { font: s.font } : {}) } });
    return { ops: done(), label: `Logo reveal (${kind})`, text: `Logo "${id}" revealed with an ${kind === 'iris' ? 'iris' : kind} from ${at} s, holding until ${end} s${a.name ? `, with the name under it` : ''}.` };
  },
};

// ── a list that ticks in ─────────────────────────────────────
const listRecipe: ToolType<{ items: string; title?: string; marker?: 'check' | 'number' | 'dash'; at?: number; duration?: number }> = {
  name: 'list', title: 'List', description: 'lines that enter one after the other, each with a marker (a tick, a number or a dash): steps, arguments, ingredients',
  input: {
    type: 'object',
    properties: {
      items: { type: 'string', title: 'Items', description: 'separated by commas or line breaks' },
      title: { type: 'string', title: 'Title' },
      marker: { enum: ['check', 'number', 'dash'], title: 'Marker' },
      at: { type: 'number', minimum: 0, title: 'Start (s)' },
      duration: { type: 'number', minimum: 1, title: 'Duration (s)' },
    },
    required: ['items'],
  },
  ai: { when: '3 to 5 points said one by one in the voice-over; the marker ties them together', avoid: 'more than 6 items, or items longer than about 8 words' },
  run(a, ctx) {
    const items = splitItems(a.items);
    if (!items.length) throw new ToolError('needs-items', 'list: no item in items', { min: 1 });
    if (items.length > 8) throw new ToolError('too-many', 'list: 8 items at most', { max: 8 });
    const doc = ctx.doc, c = compOf(ctx), s = style(doc), at = atOf(ctx, a.at), end = r(at + (a.duration ?? 5));
    const u = Math.min(c.width, c.height), marker = a.marker ?? 'check', area = safeArea(c.width, c.height), step = Math.max(s.stagger * 2, 0.14);
    // the numbers sit on dots of the accent: the plate's colour reads there, the ink (often the accent's neighbour in light) does not
    const onAccent = s.plate ?? '#0B0F12';
    // the title on two lines at most; the items at one size, each on two lines at most, the whole block in the safe area (plan C1)
    const title = a.title ? fit(doc, a.title, { width: area.w, lines: 2, max: Math.round(u * 0.06), min: Math.round(u * 0.035), weight: 800, font: s.display }) : null;
    const titleH = title ? title.size * (1 + (title.lines.length - 1) * 1.2) + title.size * 0.9 : 0;
    const layout = (size: number) => {
      const mw = size * 1.05, room = area.w - mw * 1.9;
      const rows = items.map((item) => fit(doc, item, { width: room, lines: 2, max: size, min: size, weight: 600, font: s.font }));
      const heights = rows.map((f) => size * (1 + (f.lines.length - 1) * 1.2) + size * 1.2);
      return { size, mw, rows, heights, total: heights.reduce((x, h) => x + h, 0), cut: rows.some((f) => f.cut) };
    };
    let L = layout(Math.round(u * 0.05));
    for (let k = Math.round(u * 0.05); k >= readableSize(c.width, c.height) && (L.cut || L.total + titleH > area.h); k = Math.floor(k * 0.94)) L = layout(k);
    const { size, mw, rows, heights } = L;
    const blockW = mw * 1.9 + Math.max(...rows.map((f) => f.width)), want = c.height * (a.title ? 0.4 : 0.44) - L.total / 2;
    const top = Math.min(Math.max(want, area.y + titleH), area.y + area.h - L.total), cx = area.x + area.w / 2;
    const { add, done } = adder(doc, ctx.compId);
    const fadeOut = { $k: [{ t: r(end - 0.35), v: 1, ease: s.exit }, { t: end, v: 0 }] };
    if (title) add('list-title', { type: 'text', name: a.title, in: at, out: end, transform: { position: [r(cx), r(top - titleH + title.size * 0.5)], opacity: enterThenOut(s, at, at + s.pace, end) }, props: { text: title.text, size: Math.round(title.size), weight: 800, align: 'center', baseline: 'middle', color: s.ink, ...(s.display ? { font: s.display } : {}) } });
    const children: string[] = [];
    let rowTop = 0;
    items.forEach((item, i) => {
      // the marker on the item's first line
      const t0 = r(at + 0.2 + i * step), y = r(rowTop + size * 1.1), x0 = -blockW / 2, textTop = r(rowTop + size * 0.6);
      rowTop += heights[i];
      if (marker === 'number') {
        children.push(add(`list-dot-${i + 1}`, { type: 'shape.ellipse', name: `Dot ${i + 1}`, transform: { position: [r(x0 + mw / 2), y], scale: { $k: [{ t: t0, v: [0, 0], ease: POP }, { t: r(t0 + s.pace * 0.6), v: [1, 1] }] } }, props: { size: [r(mw), r(mw)], fill: s.accent } }, false));
        children.push(add(`list-num-${i + 1}`, { type: 'text', name: String(i + 1), transform: { position: [r(x0 + mw / 2), y], opacity: { $k: [{ t: r(t0 + s.pace * 0.3), v: 0, ease: s.enter }, { t: r(t0 + s.pace * 0.7), v: 1 }] } }, props: { text: String(i + 1), size: Math.round(mw * 0.62), weight: 800, align: 'center', baseline: 'middle', color: onAccent, ...(s.font ? { font: s.font } : {}) } }, false));
      } else if (marker === 'dash') {
        children.push(add(`list-dash-${i + 1}`, { type: 'shape.rect', name: `Dash ${i + 1}`, transform: { position: [r(x0 + mw / 2), y], scale: { $k: [{ t: t0, v: [0, 1], ease: s.enter }, { t: r(t0 + s.pace * 0.5), v: [1, 1] }] } }, props: { size: [r(mw), r(Math.max(2, size * 0.08))], fill: s.accent } }, false));
      } else {
        children.push(add(`list-tick-${i + 1}`, { type: 'shape.path', name: `Tick ${i + 1}`, transform: { position: [r(x0 + mw / 2), y], scale: { $k: [{ t: t0, v: [0, 0], ease: POP }, { t: r(t0 + s.pace * 0.6), v: [1, 1] }] } }, props: { path: { v: [[-mw * 0.32, 0], [-mw * 0.08, mw * 0.26], [mw * 0.34, -mw * 0.24]], closed: false }, fill: null, stroke: s.accent, strokeWidth: r(Math.max(2.5, size * 0.11)), lineCap: 'round', lineJoin: 'round' } }, false));
      }
      children.push(add(`list-text-${i + 1}`, { type: 'text', name: item, transform: { anchor: [0, 0], position: [r(x0 + mw * 1.9), textTop], opacity: { $k: [{ t: r(t0 + s.pace * 0.25), v: 0, ease: s.enter }, { t: r(t0 + s.pace * 0.9), v: 1 }] } }, props: { text: rows[i].text, size, weight: 600, align: 'left', baseline: 'top', color: s.ink, ...(s.font ? { font: s.font } : {}) } }, false));
    });
    add('list', { type: 'group', props: { isolate: true }, name: clip(a.title ?? 'List', 39), in: at, out: end, transform: { position: [r(cx), r(top)], opacity: fadeOut }, children });
    return { ops: done(), label: `List of ${items.length} item(s)`, text: `List of ${items.length} item(s) (${marker} markers), one every ${r(step)} s from ${at} s, on screen until ${end} s.` };
  },
};

// ── a timeline that draws itself ─────────────────────────────
/** "2020: Launch, 2022: Series B" (or line breaks): the label before the colon, the fact after */
export function parseEvents(data: string): { label: string; text: string }[] {
  // separated as every data text is (plan C9), then by commas within a line: a part with no colon is the rest of its fact
  const fact = (p: string, parts: string[]) => !/[:：]/.test(p) && parts.some((x) => /[:：]/.test(x));
  return splitItems(data).flatMap((line) => splitItems(line, fact)).map((part) => {
    const m = /^\s*([^:：]+)[:：]?\s*(.*)$/.exec(part);
    return m ? { label: m[1].trim(), text: m[2].trim() } : null;
  }).filter((x): x is { label: string; text: string } => !!x && !!x.label);
}

const timeline: ToolType<{ data: string; title?: string; at?: number; duration?: number }> = {
  name: 'timeline', title: 'Timeline', description: 'a line that draws itself across the frame, with a dot for each event: its label by the dot and the fact under it',
  input: {
    type: 'object',
    properties: {
      data: { type: 'string', title: 'Events', description: '"Label: fact" separated by commas, in order, e.g. "2020: Launch, 2022: Series B"' },
      title: { type: 'string', title: 'Title' },
      at: { type: 'number', minimum: 0, title: 'Start (s)' },
      duration: { type: 'number', minimum: 1, title: 'Duration (s)' },
    },
    required: ['data'],
  },
  ai: { when: 'a history, a roadmap or the steps of a process, in order; 3 to 5 events stay readable', avoid: 'more than 6 events, or facts longer than about 6 words' },
  run(a, ctx) {
    const events = parseEvents(a.data);
    if (events.length < 2) throw new ToolError('needs-items', 'timeline: two events at least (expected "2020: Launch, 2022: Series B")', { min: 2 });
    if (events.length > 8) throw new ToolError('too-many', 'timeline: 8 events at most', { max: 8 });
    const doc = ctx.doc, c = compOf(ctx), s = style(doc), at = atOf(ctx, a.at), end = r(at + (a.duration ?? 5));
    const u = Math.min(c.width, c.height), area = safeArea(c.width, c.height), span = area.w, n = events.length, slot = span / n;
    // each event's words within its reach (two slots, as its neighbours sit on the other side, and never past the safe area), at one size for all (plan C1)
    const xs = events.map((_, i) => area.x + slot * (i + 0.5));
    const reach = xs.map((x) => Math.min(2 * slot, 2 * (x - area.x), 2 * (area.x + area.w - x)) * 0.94);
    const sized = (k: number) => {
      const rd = readableSize(c.width, c.height), labelSize = Math.max(rd, Math.round(u * 0.036 * k)), textSize = Math.max(rd, Math.round(u * 0.03 * k));
      const labels = events.map((ev, i) => fit(doc, ev.label, { width: reach[i], lines: 2, max: labelSize, min: labelSize, weight: 800, font: s.font }));
      const texts = events.map((ev, i) => (ev.text ? fit(doc, ev.text, { width: reach[i], lines: 3, max: textSize, min: textSize, weight: 500, font: s.font }) : null));
      const hOf = (f: Fitted | null, sz: number) => (f ? sz * (1 + (f.lines.length - 1) * 1.2) : 0);
      const stack = events.map((_, i) => u * 0.05 + hOf(labels[i], labelSize) + (texts[i] ? labelSize * 0.35 + hOf(texts[i], textSize) : 0));
      return { labelSize, textSize, labels, texts, hOf, stack, cut: [...labels, ...texts].some((f) => f?.cut) };
    };
    let L = sized(1);
    const title = a.title ? fit(doc, a.title, { width: area.w, lines: 2, max: Math.round(u * 0.06), min: Math.round(u * 0.035), weight: 800, font: s.display }) : null;
    const titleH = title ? title.size * (1 + (title.lines.length - 1) * 1.2) + u * 0.04 : 0;
    const heightOf = (x: typeof L) => titleH + Math.max(0, ...x.stack.filter((_, i) => i % 2 === 0)) + Math.max(0, ...x.stack.filter((_, i) => i % 2 === 1));
    for (let k = 0.94; k > 0.5 && (L.cut || heightOf(L) > area.h); k *= 0.94) L = sized(k);
    const { labelSize, textSize, labels, texts, hOf, stack } = L;
    const up = Math.max(0, ...stack.filter((_, i) => i % 2 === 0)), down = Math.max(0, ...stack.filter((_, i) => i % 2 === 1));
    // the line where it was, moved so the title, the events above it and those below stay in the safe area
    const lineY = Math.min(Math.max(c.height * (a.title ? 0.5 : 0.48), area.y + titleH + up), area.y + area.h - down);
    const { add, done } = adder(doc, ctx.compId);
    const fadeOut = { $k: [{ t: r(end - 0.35), v: 1, ease: s.exit }, { t: end, v: 0 }] };
    if (title) add('timeline-title', { type: 'text', name: a.title, in: at, out: end, transform: { position: [r(area.x + area.w / 2), r(lineY - up - titleH + title.size * 0.8)], opacity: enterThenOut(s, at, at + s.pace, end) }, props: { text: title.text, size: Math.round(title.size), weight: 800, align: 'center', color: s.ink, ...(s.display ? { font: s.display } : {}) } });
    // the rect is drawn centred on its origin: the anchor sits on the middle of its left edge, so the line grows from the safe area's left toward its right, centred on the dots
    add('timeline-line', { type: 'shape.rect', name: 'Line', in: at, out: end, transform: { anchor: [-r(span / 2), 0], position: [r(area.x), r(lineY)], scale: { $k: [{ t: at, v: [0, 1], ease: s.enter }, { t: r(at + s.pace * 2), v: [1, 1] }] }, opacity: fadeOut }, props: { size: [r(span), r(Math.max(2, u * 0.004))], fill: s.ink } });
    events.forEach((ev, i) => {
      const t0 = r(at + 0.25 + (i * s.pace * 1.6)), x = r(xs[i]), above = i % 2 === 0;
      const labelH = hOf(labels[i], labelSize), textH = hOf(texts[i], textSize);
      // tops of the label and the fact: above the line the fact over the label, below it under the label
      const labelTop = above ? lineY - u * 0.05 - labelH : lineY + u * 0.05;
      const textTop = above ? labelTop - labelSize * 0.35 - textH : labelTop + labelH + labelSize * 0.35;
      add(`timeline-dot-${i + 1}`, { type: 'shape.ellipse', name: ev.label, in: at, out: end, transform: { position: [x, r(lineY)], scale: { $k: [{ t: t0, v: [0, 0], ease: POP }, { t: r(t0 + s.pace * 0.6), v: [1, 1] }] }, opacity: fadeOut }, props: { size: [r(u * 0.03), r(u * 0.03)], fill: i === events.length - 1 ? s.accent : s.ink } });
      add(`timeline-label-${i + 1}`, { type: 'text', name: `${ev.label} · label`, in: at, out: end, transform: { position: [x, r(labelTop)], opacity: enterThenOut(s, t0, t0 + s.pace * 0.7, end) }, props: { text: labels[i].text, size: labelSize, weight: 800, align: 'center', baseline: 'top', color: s.ink, ...(s.font ? { font: s.font } : {}) } });
      if (texts[i]) add(`timeline-text-${i + 1}`, { type: 'text', name: ev.text, in: at, out: end, transform: { position: [x, r(textTop)], opacity: enterThenOut(s, t0 + s.pace * 0.3, t0 + s.pace * 0.9, end) }, props: { text: texts[i]!.text, size: textSize, weight: 500, align: 'center', baseline: 'top', color: s.ink, ...(s.font ? { font: s.font } : {}) } });
    });
    return { ops: done(), label: `Timeline of ${events.length} event(s)`, text: `Timeline of ${events.length} event(s), the line drawn from ${at} to ${r(at + s.pace * 2)} s, one dot every ${r(s.pace * 1.6)} s, on screen until ${end} s.` };
  },
};

// ── a split screen ───────────────────────────────────────────
/** the eight layouts of a split screen (plan F14.4), beside auto, the picture in the picture, and the former half and thirds (columns) */
export const SPLIT_LAYOUTS = ['columns', 'rows', 'grid', 'mainLeft', 'mainRight', 'mainTop', 'mainBottom', 'triptych', 'reaction'] as const;
type SplitLayout = 'auto' | (typeof SPLIT_LAYOUTS)[number] | 'pip' | 'half' | 'thirds';
/** where a picture in the picture sits, inside the safe area (plan F14.4) */
export const PIP_PLACES = ['bottomRight', 'bottomLeft', 'topRight', 'topLeft', 'middleRight', 'middleLeft'] as const;
export type PipPlace = (typeof PIP_PLACES)[number];
interface Cell { x: number; y: number; w: number; h: number }

/** the most panels a split screen holds */
const SPLIT_MAX = 6;

/**
 * The panels of a split screen for n media (plan C21, F14.4): side by side, in bands, in a grid (rows of the same
 * height, the last one centred when shorter), one large panel with the others stacked beside it, under it or above
 * it, a triptych (the middle one wider), or one picture over another (in one of six places inside the safe area).
 * 'auto' picks by the count and the shape: two or three side by side in a landscape film, in bands in a portrait one,
 * a grid from four. A reaction (plan N15): the first, a face watching, in a band on top (two fifths of the frame), the
 * second, what it watches (a game, a video), under it, any others beside it. Centres and sizes, in pixels.
 */
export function splitCells(n: number, layout: SplitLayout, W: number, H: number, gap: number, place: PipPlace = 'bottomRight'): { layout: Exclude<SplitLayout, 'auto' | 'half' | 'thirds'>; cells: Cell[] } {
  const kind = layout === 'half' || layout === 'thirds' ? 'columns' : layout !== 'auto' ? layout : n >= 4 ? 'grid' : W >= H ? 'columns' : 'rows';
  if (kind === 'pip') {
    const w = r(W * 0.32), h = r(H * 0.32), A = safeArea(W, H);
    const x = place.endsWith('Left') ? r(A.x + w / 2) : r(A.x + A.w - w / 2);
    const y = place.startsWith('top') ? r(A.y + h / 2) : place.startsWith('middle') ? r(A.y + A.h / 2) : r(A.y + A.h - h / 2);
    return { layout: kind, cells: [{ x: r(W / 2), y: r(H / 2), w: W, h: H }, { x, y, w, h }].slice(0, n) };
  }
  if (kind === 'reaction') {
    const top = r((H - gap) * 0.4), rest = H - gap - top, below = Math.max(1, n - 1), each = (W - gap * (below - 1)) / below;
    // more than two: the others side by side under the face
    return { layout: kind, cells: [{ x: r(W / 2), y: r(top / 2), w: W, h: top }, ...Array.from({ length: n - 1 }, (_, i) => ({ x: r(i * (each + gap) + each / 2), y: r(top + gap + rest / 2), w: r(each), h: r(rest) }))] };
  }
  // one large panel (two thirds of the frame) and the others stacked in the rest
  if (kind === 'mainLeft' || kind === 'mainRight' || kind === 'mainTop' || kind === 'mainBottom') {
    const across = kind === 'mainLeft' || kind === 'mainRight', first = kind === 'mainLeft' || kind === 'mainTop';
    const L = across ? W : H, big = n > 1 ? (L - gap) * (2 / 3) : L, small = L - gap - big, rest = Math.max(1, n - 1);
    const other = across ? H : W, each = (other - gap * (rest - 1)) / rest;
    const at = (main: number, size: number, o: number, os: number): Cell => (across ? { x: r(main + size / 2), y: r(o + os / 2), w: r(size), h: r(os) } : { x: r(o + os / 2), y: r(main + size / 2), w: r(os), h: r(size) });
    const bigAt = first ? 0 : small + gap, smallAt = first ? big + gap : 0;
    const cells = [at(bigAt, n > 1 ? big : L, 0, other), ...Array.from({ length: n - 1 }, (_, i) => at(smallAt, small, i * (each + gap), each))];
    return { layout: kind, cells };
  }
  // a triptych: three side by side, the middle one as wide as the two others (any other count: side by side)
  if (kind === 'triptych' && n === 3) {
    const side = (W - 2 * gap) / 4, mid = side * 2;
    return { layout: kind, cells: [{ x: r(side / 2), y: r(H / 2), w: r(side), h: H }, { x: r(side + gap + mid / 2), y: r(H / 2), w: r(mid), h: H }, { x: r(W - side / 2), y: r(H / 2), w: r(side), h: H }] };
  }
  // rows of columns: one row (columns), one column (rows), or a grid as square as the film allows
  const grid = kind === 'triptych' ? 'columns' : kind;
  const cols = grid === 'columns' ? n : grid === 'rows' ? 1 : gridColumns(n, W, H);
  const rows = Math.ceil(n / cols);
  const cw = (W - gap * (cols - 1)) / cols, ch = (H - gap * (rows - 1)) / rows;
  const cells: Cell[] = [];
  for (let k = 0; k < n; k++) {
    const row = Math.floor(k / cols), inRow = row === rows - 1 ? n - row * cols : cols, col = k - row * cols;
    // a last row with fewer panels: centred
    const x0 = (W - (inRow * cw + gap * (inRow - 1))) / 2;
    cells.push({ x: r(x0 + col * (cw + gap) + cw / 2), y: r(row * (ch + gap) + ch / 2), w: r(cw), h: r(ch) });
  }
  return { layout: kind === 'triptych' ? 'columns' : kind, cells };
}

/** a grid's columns: the panels as close to the film's own shape as the count allows (a tie: wider in a landscape film) */
function gridColumns(n: number, W: number, H: number): number {
  let best = 1, score = Infinity;
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols), off = Math.abs(Math.log((W / cols) / (H / rows) / (W / H)));
    if (off < score - 1e-9 || (Math.abs(off - score) < 1e-9 && W >= H)) { best = cols; score = off; }
  }
  return best;
}

/** a panel's outline as a mask, in its own frame (centred): its corners rounded by `radius`, or a circle as wide as its height */
export function panelMask(w: number, h: number, shape: 'rect' | 'circle', radius: number): { id: string; props: { path: PathValue } } | null {
  if (shape === 'circle') {
    const a = arcPoints(w / 2, h / 2, 0, 360);
    return { id: 'panel-shape', props: { path: { v: a.v.slice(0, -1), i: [a.i[a.i.length - 1], ...a.i.slice(1, -1)], o: a.o.slice(0, -1), closed: true } } };
  }
  if (!(radius > 0)) return null;
  const rect: PathValue = { v: [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], closed: true };
  return { id: 'panel-shape', props: { path: drawnPathOf({ path: rect, corner: Math.min(radius, w / 2, h / 2) }) } };
}

const splitScreen: ToolType<{ assets?: string[]; layout?: SplitLayout; place?: PipPlace; border?: number; shadow?: boolean; gap?: number; radius?: number; shape?: 'rect' | 'circle'; sound?: number; at?: number; duration?: number }> = {
  name: 'split-screen', title: 'Split screen', description: 'two to six pictures or videos at once: side by side, in bands, in a grid, or one in a corner of another; their panels sliding in one after the other with a gap between them',
  input: {
    type: 'object',
    properties: {
      assets: { type: 'array', items: { type: 'string', format: 'asset', assetType: ['image', 'video'] }, title: 'Media', description: 'two to six assets, all used; picked from the selection or the project otherwise' },
      layout: { enum: ['auto', ...SPLIT_LAYOUTS, 'pip'], title: 'Layout', description: 'auto: by how many there are and the shape of the film; mainLeft, mainRight, mainTop, mainBottom: the first large, the others stacked beside it; triptych: three, the middle one wider; reaction: the first (a face) in a band on top, the second (a game) under it; pip: the second over the first' },
      shape: { enum: ['rect', 'circle'], title: 'Shape', description: 'the picture in the picture as a rectangle or a circle (a rectangle by default)' },
      radius: { type: 'number', minimum: 0, maximum: 200, title: 'Corner radius (px)', description: 'every panel\'s corners rounded (square by default)' },
      sound: { type: 'integer', minimum: 1, maximum: 6, title: 'Sound from panel', description: 'the panel whose sound is heard, counted from 1 (the first by default); the others are muted' },
      place: { enum: [...PIP_PLACES], title: 'Place', description: 'where the picture in the picture sits, inside the safe area (bottomRight by default)' },
      border: { type: 'number', minimum: 0, maximum: 40, title: 'Border (px)', description: 'a frame around the picture in the picture, in the ink colour (none by default)' },
      shadow: { type: 'boolean', title: 'Shadow', description: 'a shadow under the picture in the picture (yes by default); turned on, under every panel of the other layouts too' },
      gap: { type: 'number', title: 'Gap (px)' },
      at: { type: 'number', minimum: 0, title: 'Start (s)' },
      duration: { type: 'number', minimum: 1, title: 'Duration (s)' },
    },
  },
  ai: { when: 'comparing two takes, a before and an after, faces of the same story, a wall of reactions; keep the panels the same length', avoid: 'more than three side by side in a portrait film (use rows or a grid), a picture in the picture over a busy corner' },
  run(a, ctx) {
    const doc = ctx.doc, c = compOf(ctx), s = style(doc), at = atOf(ctx, a.at), end = r(Math.min(at + (a.duration ?? c.duration - at), c.duration));
    const media = Object.entries(doc.assets).filter(([, x]) => x.type === 'image' || x.type === 'video');
    // the selection holds layer ids: their own media come first, and the tools' own files (depth maps, cut-outs) are never picked
    const usable = media.filter(([mid, x]) => !isToolAsset(mid, x));
    const selected = mediaAssetsOf(doc, ctx.compId, ctx.selection, ['image', 'video']);
    // the media given are used as given (the same one twice is a choice); those picked here, once each
    const all = a.assets?.length ? a.assets : (selected.length >= 2 ? selected : [...selected, ...usable.map(([mid]) => mid)]).filter((id, i, list) => list.indexOf(id) === i);
    // how many: every medium given or selected (up to six); the layout's own count otherwise (two by default)
    const want = a.assets?.length || selected.length >= 2 ? all.length : a.layout === 'thirds' || a.layout === 'triptych' || a.layout?.startsWith('main') ? 3 : a.layout === 'grid' ? 4 : 2;
    const room = a.layout === 'pip' ? 2 : a.layout === 'half' ? 2 : a.layout === 'thirds' || a.layout === 'triptych' ? 3 : SPLIT_MAX;
    const ids = all.slice(0, Math.min(want, room));
    const left = a.assets?.length || selected.length >= 2 ? all.slice(ids.length) : [];
    if (ids.length < 2) throw new ToolError('needs-media', `split-screen: two media at least are needed (${ids.length} found)`, { min: 2 });
    const n = ids.length, u = Math.min(c.width, c.height), gap = r(a.gap ?? Math.max(3, u * 0.008));
    const { layout, cells: laid } = splitCells(n, a.layout ?? 'auto', c.width, c.height, gap, a.place ?? 'bottomRight');
    const round = layout === 'pip' && a.shape === 'circle';
    // a circle in the picture: as wide as it is high
    const cells = laid.map((cell, i) => (round && i === 1 ? { ...cell, w: Math.min(cell.w, cell.h), h: Math.min(cell.w, cell.h) } : cell));
    const border = r(a.border ?? 0), shadowed = a.shadow !== false, everyShadow = a.shadow === true && layout !== 'pip', radius = r(a.radius ?? 0);
    const heard = Math.min(Math.max(1, Math.round(a.sound ?? 1)), n) - 1;
    const { add, done } = adder(doc, ctx.compId);
    add('split-bg', { type: 'shape.rect', name: 'Split · background', in: at, out: end, transform: { position: [r(c.width / 2), r(c.height / 2)] }, props: { size: [c.width, c.height], fill: s.plate ?? '#000000' } });
    // three panels or more come in 0.3 s apart at least: the eye follows each (plan S1.2)
    const every = r(Math.max(s.stagger * 2, ids.length > 2 ? 0.3 : 0.12));
    ids.forEach((id, i) => {
      const kind = (doc.assets[id]?.type ?? 'image') as 'image' | 'video', cell = cells[i], t0 = r(at + i * every);
      // each panel comes in from the nearest edge: the sides for columns and grids, the top or the bottom for bands
      const from: Vec2 = layout === 'rows' || layout === 'mainTop' || layout === 'mainBottom'
        ? [cell.x, cell.y < c.height / 2 ? r(cell.y - c.height) : r(cell.y + c.height)]
        : [cell.x < c.width / 2 ? r(cell.x - c.width) : r(cell.x + c.width), cell.y];
      const size: Vec2 = [cell.w, cell.h];
      const props: Record<string, unknown> = kind === 'image' ? { image: id, size, fit: 'cover' } : { video: id, size, fit: 'cover', muted: i !== heard };
      const inset = layout === 'pip' && i === 1;
      const transform = inset
        ? { position: [cell.x, cell.y] as Vec2, scale: { $k: [{ t: t0, v: [0.6, 0.6], ease: s.emphasized }, { t: r(t0 + s.pace * 1.8), v: [1, 1] }] }, opacity: { $k: [{ t: t0, v: 0 }, { t: r(t0 + s.pace), v: 1 }] } }
        : layout === 'pip' ? { position: [cell.x, cell.y] as Vec2 }
          : { position: { $k: [{ t: t0, v: from, ease: s.emphasized }, { t: r(t0 + s.pace * 1.8), v: [cell.x, cell.y] }] } };
      const shadow = { id: 'shadow', type: 'fx.shadow', props: { color: 'rgba(0,0,0,0.45)', blur: r(u * 0.03), offset: [0, r(u * 0.01)] } };
      // a frame around the picture in the picture: a plate of the ink behind it, moving with it, the shadow under the frame
      const shaped = inset ? panelMask(cell.w, cell.h, round ? 'circle' : 'rect', radius) : panelMask(cell.w, cell.h, 'rect', radius);
      if (inset && border > 0) add('split-border', { type: 'shape.rect', name: 'Split · border', in: at, out: end, transform: structuredClone(transform), props: { size: [cell.w + 2 * border, cell.h + 2 * border], fill: s.ink, ...(round ? { radius: r(cell.w / 2 + border) } : radius > 0 ? { radius: radius + border } : {}) }, ...(shadowed ? { effects: [shadow] } : {}) });
      const shadowHere = (inset && shadowed && !(border > 0)) || everyShadow;
      // each panel there from its own entrance (the picture in the picture's main panel from the start)
      add(`split-panel-${i + 1}`, { type: kind, name: doc.assets[id]?.name ?? id, in: layout === 'pip' ? at : t0, out: end, transform, props, ...(shadowHere ? { effects: [shadow] } : {}), ...(shaped ? { masks: [shaped] } : {}) });
    });
    const words = { reaction: 'as a reaction, the first in a band on top and the second under it', columns: 'side by side', rows: 'in bands', grid: 'in a grid', mainLeft: 'the first large on the left, the others stacked on the right', mainRight: 'the first large on the right, the others stacked on the left', mainTop: 'the first large on top, the others in a row under it', mainBottom: 'the first large at the bottom, the others in a row above it', triptych: 'as a triptych, the middle one wider', pip: `the second over the first (${a.place ?? 'bottomRight'})` }[layout];
    const out = left.length ? ` Left out (a split screen holds ${room === SPLIT_MAX ? 'six' : room} at most${layout === 'pip' ? ' with a picture in the picture' : ''}): ${left.join(', ')}.` : '';
    return { ops: done(), label: `Split screen (${n} panels)`, text: `Split screen of ${n} panel(s) ${words} (${ids.join(', ')}), sliding in from ${at} s every ${every} s, until ${end} s. Panel ${heard + 1} keeps its sound, the others are muted.${out}` };
  },
};

// ── a journey on a map ───────────────────────────────────────
/** "0.2,0.3 0.5,0.6 0.8,0.4": the stops as fractions of the frame, in order (written with or without spaces after the commas) */
export function parseStops(stops: string): Vec2[] {
  return [...(stops ?? '').matchAll(/([0-9.]+)\s*[,;]\s*([0-9.]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as Vec2).filter((v) => v.every((x) => Number.isFinite(x)));
}

const mapJourney: ToolType<{ stops: string; names?: string; map?: string; at?: number; duration?: number }> = {
  name: 'map-journey', title: 'Map journey', description: 'a line that travels from stop to stop on a map (or a picture), a dot marking each stop: the route of a trip, a delivery, a story',
  input: {
    type: 'object',
    properties: {
      stops: { type: 'string', title: 'Stops', description: '"x,y" pairs as fractions of the frame, in order, e.g. "0.18,0.32 0.5,0.62 0.82,0.38"' },
      names: { type: 'string', title: 'Names', description: 'one name per stop, separated by commas, or by semicolons when a name holds a comma' },
      map: { type: 'string', format: 'asset', assetType: 'image', title: 'Map' },
      at: { type: 'number', minimum: 0, title: 'Start (s)' },
      duration: { type: 'number', minimum: 1, title: 'Duration (s)' },
    },
    required: ['stops'],
  },
  ai: { when: 'telling a route: a trip, a tour, a delivery; two to five stops stay readable', avoid: 'more than six stops, or stops outside the frame' },
  run(a, ctx) {
    const stops = parseStops(a.stops);
    if (stops.length < 2) throw new ToolError('needs-items', 'map-journey: two stops at least (expected "0.18,0.32 0.5,0.62")', { min: 2 });
    if (stops.length > 6) throw new ToolError('too-many', 'map-journey: six stops at most', { max: 6 });
    const doc = ctx.doc, c = compOf(ctx), s = style(doc), at = atOf(ctx, a.at);
    const u = Math.min(c.width, c.height), pts = stops.map(([fx, fy]) => [r(fx * c.width), r(fy * c.height)] as Vec2);
    // the names separated as the stops are: by semicolons or lines when there are any (« Paris; Rome; Le Caire »), else by commas
    const names = splitItems(a.names ?? '');
    const plate = s.plate ?? '#FFFFFF';
    // the dot's ride: the whole trip lasts pace×1.8 s a leg, shared between the legs by their length
    const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
    const start = r(at + 0.3), totalLen = Math.max(lens.reduce((t, l) => t + l, 0), 1e-9), travel = Math.max(1.2, s.pace * 1.8 * (pts.length - 1));
    const arriveAt = [start];
    let t = start;
    // a key's ease shapes the leg that leaves it: every leg eased, the first one too
    const dotKeys: Record<string, unknown>[] = [{ t: start, v: pts[0], ease: s.enter }];
    pts.slice(1).forEach((p, i) => {
      t = r(t + travel * (lens[i] / totalLen));
      arriveAt.push(t);
      dotKeys.push({ t, v: p, ease: s.enter });
    });
    // the last name needs a breath before the whole thing fades
    const end = r(Math.max(at + (a.duration ?? 5), t + 0.8));
    const { add, done } = adder(doc, ctx.compId);
    const fadeOut = { $k: [{ t: r(end - 0.35), v: 1, ease: s.exit }, { t: end, v: 0 }] };
    if (a.map) add('journey-map', { type: 'image', name: doc.assets[a.map]?.name ?? a.map, in: at, out: end, transform: { position: [r(c.width / 2), r(c.height / 2)], scale: { $k: [{ t: at, v: [1, 1], ease: s.standard }, { t: end, v: [1.05, 1.05] }] }, opacity: fadeOut }, props: { image: a.map, size: [c.width, c.height], fit: 'cover' } });
    // the line draws itself with the path's trim, in step with the dot: the fraction of the route's length at each stop,
    // keyed at the same moments with the same eases (the dot rides the legs linearly, the trim follows their lengths)
    let walked = 0;
    const fracs = pts.map((p, i) => (i === 0 ? 0 : (walked += lens[i - 1]) / totalLen));
    const trimKeys: Record<string, unknown>[] = [{ t: start, v: 0, ease: s.enter }];
    pts.slice(1).forEach((_, i) => { trimKeys.push({ t: arriveAt[i + 1], v: fracs[i + 1], ease: s.enter }); });
    add('journey-path', { type: 'shape.path', name: 'Journey · route', in: at, out: end, transform: { position: [0, 0], opacity: fadeOut }, props: { path: { v: pts, closed: false }, fill: null, stroke: s.accent, strokeWidth: r(Math.max(3, u * 0.012)), lineCap: 'round', lineJoin: 'round', trimStart: 0, trimEnd: { $k: trimKeys } } });
    add('journey-dot', { type: 'shape.ellipse', name: 'Journey · dot', in: at, out: end, transform: { position: { $k: dotKeys }, opacity: fadeOut }, props: { size: [r(u * 0.03), r(u * 0.03)], fill: s.accent2 } });
    pts.forEach(([x, y], i) => {
      add(`journey-stop-${i + 1}`, { type: 'shape.ellipse', name: `Stop ${i + 1}`, in: at, out: end, transform: { position: [x, y], scale: { $k: [{ t: r(arriveAt[i] - 0.15), v: [0, 0], ease: POP }, { t: r(arriveAt[i] + s.pace * 0.5), v: [1, 1] }] }, opacity: fadeOut }, props: { size: [r(u * 0.022), r(u * 0.022)], fill: plate } });
      if (names[i]) add(`journey-name-${i + 1}`, { type: 'text', name: names[i], in: at, out: end, transform: { position: [x, r(y + u * 0.035)], opacity: enterThenOut(s, arriveAt[i], arriveAt[i] + s.pace * 0.6, end) }, props: { text: names[i], size: Math.round(u * 0.032), weight: 700, align: 'center', baseline: 'top', color: s.ink, ...(s.font ? { font: s.font } : {}) } });
    });
    return { ops: done(), label: `Map journey (${stops.length} stops)`, text: `Map journey of ${stops.length} stop(s)${names.length ? ` (${names.join(', ')})` : ''}, the line drawn from ${start} s, on screen until ${end} s${a.map ? `, over "${a.map}"` : ''}.` };
  },
};


// ── style kits ───────────────────────────────────────────────
const tok = (type: 'color' | 'ease' | 'number', value: unknown, description?: string) => ({ type, value, ...(description ? { description } : {}) });

// the kits' fonts: Fontsource files at a pinned version (the same file for every film), the variable ones under "<id>:vf"
export const BUILTIN_KITS: KitType[] = [
  { name: 'editorial', title: 'Editorial', description: 'paper and ink, a burnt orange accent, unhurried curves', font: { family: 'Newsreader', url: 'https://cdn.jsdelivr.net/fontsource/fonts/newsreader:vf@5.3.0/latin-wght-normal.woff2', weight: '200 800' }, tokens: { plate: tok('color', '#F4EFE6'), ink: tok('color', '#1B1A17'), accent: tok('color', '#C2410C'), accent2: tok('color', '#1E3A8A'), enter: tok('ease', [0.22, 1, 0.36, 1]), exit: tok('ease', [0.64, 0, 0.78, 0]), standard: tok('ease', [0.42, 0, 0.24, 1]), emphasized: tok('ease', [0.2, 0.8, 0.16, 1]), pace: tok('number', 0.7, 'seconds of an entrance'), stagger: tok('number', 0.07, 'seconds between siblings') }, scheme: 'light', other: { plate: tok('color', '#1B1A17'), ink: tok('color', '#F4EFE6'), accent: tok('color', '#F97316'), accent2: tok('color', '#93C5FD') }, with: { transition: 'wipe', background: 'paper', cut: 'synth-swoosh', bed: 'synth-bed-acoustic' } },
  { name: 'hairline', title: 'Hairline', description: 'technical line drawings on paper: thin strokes, one accent, figures that answer the pointer', font: { family: 'IBM Plex Mono', url: 'https://cdn.jsdelivr.net/fontsource/fonts/ibm-plex-mono@5.3.0/latin-400-normal.woff2' }, tokens: { plate: tok('color', '#F7F5F0'), ink: tok('color', '#24241F'), accent: tok('color', '#0F62FE'), accent2: tok('color', '#9A968C'), enter: tok('ease', [0.16, 1, 0.3, 1]), exit: tok('ease', [0.7, 0, 0.84, 0]), standard: tok('ease', [0.4, 0, 0.2, 1]), emphasized: tok('ease', [0.2, 0, 0, 1]), pace: tok('number', 0.5, 'seconds of an entrance'), stagger: tok('number', 0.05, 'seconds between siblings') }, scheme: 'light', other: { plate: tok('color', '#16181D'), ink: tok('color', '#E8E6E0'), accent: tok('color', '#78A9FF'), accent2: tok('color', '#6F6B63') }, with: { transition: 'wipe', background: 'grid', cut: 'interface-click-001', bed: 'synth-bed-minimal' } },
  { name: 'punchy', title: 'Punchy', description: 'black and white with a yellow accent, fast entrances that overshoot', font: { family: 'Archivo Black', url: 'https://cdn.jsdelivr.net/fontsource/fonts/archivo-black@5.3.0/latin-400-normal.woff2' }, tokens: { plate: tok('color', '#0E0E10'), ink: tok('color', '#FFFFFF'), accent: tok('color', '#FFD400'), accent2: tok('color', '#FF4D6D'), enter: tok('ease', [0.34, 1.56, 0.64, 1]), exit: tok('ease', [0.7, 0, 0.84, 0]), standard: tok('ease', [0.3, 0, 0.15, 1]), emphasized: tok('ease', [0.34, 1.3, 0.5, 1]), pace: tok('number', 0.4, 'seconds of an entrance'), stagger: tok('number', 0.04, 'seconds between siblings') }, scheme: 'dark', other: { plate: tok('color', '#FFFFFF'), ink: tok('color', '#0E0E10'), accent: tok('color', '#E6B800'), accent2: tok('color', '#E0294F') }, with: { transition: 'bars', background: 'stripes', cut: 'synth-whoosh', bed: 'synth-bed-sport' } },
  { name: 'calm', title: 'Calm', description: 'soft blue-grey, slow and smooth movements', font: { family: 'Karla', url: 'https://cdn.jsdelivr.net/fontsource/fonts/karla:vf@5.3.0/latin-wght-normal.woff2', weight: '200 800' }, tokens: { plate: tok('color', '#E8EEF2'), ink: tok('color', '#23313B'), accent: tok('color', '#5B8DB8'), accent2: tok('color', '#8FB89A'), enter: tok('ease', [0.45, 0, 0.2, 1]), exit: tok('ease', [0.55, 0, 0.55, 1]), standard: tok('ease', [0.45, 0, 0.25, 1]), emphasized: tok('ease', [0.25, 0.3, 0.2, 1]), pace: tok('number', 1, 'seconds of an entrance'), stagger: tok('number', 0.1, 'seconds between siblings') }, scheme: 'light', other: { plate: tok('color', '#1D2A33'), ink: tok('color', '#E8EEF2'), accent: tok('color', '#8DB8DE'), accent2: tok('color', '#A6CFAF') }, with: { transition: 'circle', background: 'aurora', cut: 'synth-swell', bed: 'synth-bed-ambient' } },
  { name: 'neon', title: 'Neon', description: 'a night plate, cyan and pink accents, sharp curves', font: { family: 'Space Grotesk', url: 'https://cdn.jsdelivr.net/fontsource/fonts/space-grotesk:vf@5.3.0/latin-wght-normal.woff2', weight: '300 700' }, tokens: { plate: tok('color', '#07060F'), ink: tok('color', '#F2F0FF'), accent: tok('color', '#22D3EE'), accent2: tok('color', '#F0ABFC'), enter: tok('ease', [0.16, 1, 0.3, 1]), exit: tok('ease', [0.7, 0, 0.84, 0]), standard: tok('ease', [0.3, 0, 0.1, 1]), emphasized: tok('ease', [0.18, 0.9, 0.2, 1]), pace: tok('number', 0.5, 'seconds of an entrance'), stagger: tok('number', 0.05, 'seconds between siblings') }, scheme: 'dark', other: { plate: tok('color', '#F4F2FF'), ink: tok('color', '#120F24'), accent: tok('color', '#0891B2'), accent2: tok('color', '#C026D3') }, with: { transition: 'flash', background: 'retro', cut: 'synth-glitch', bed: 'synth-bed-synthwave' } },
  // plan F15.2: fifteen kits more, one per kind of film
  { name: 'tech', title: 'Tech', description: 'deep navy with electric blue, crisp and quick', font: { family: 'Inter', url: 'https://cdn.jsdelivr.net/fontsource/fonts/inter:vf@5.3.0/latin-wght-normal.woff2', weight: '100 900' }, tokens: { plate: tok('color', '#0B1020'), ink: tok('color', '#E6EDF7'), accent: tok('color', '#3B82F6'), accent2: tok('color', '#22D3EE'), enter: tok('ease', [0.16, 1, 0.3, 1]), exit: tok('ease', [0.7, 0, 0.84, 0]), standard: tok('ease', [0.3, 0, 0.1, 1]), emphasized: tok('ease', [0.2, 0.9, 0.1, 1]), pace: tok('number', 0.45, 'seconds of an entrance'), stagger: tok('number', 0.04, 'seconds between siblings') }, scheme: 'dark', other: { plate: tok('color', '#F5F7FB'), ink: tok('color', '#0B1020'), accent: tok('color', '#2563EB'), accent2: tok('color', '#0891B2') }, with: { transition: 'wipe', background: 'mesh', cut: 'synth-swoosh', bed: 'synth-bed-tech' } },
  { name: 'wellness', title: 'Wellness', description: 'warm sand and sage, slow breathing movements', font: { family: 'Nunito', url: 'https://cdn.jsdelivr.net/fontsource/fonts/nunito:vf@5.3.0/latin-wght-normal.woff2', weight: '200 1000' }, tokens: { plate: tok('color', '#F3EFE7'), ink: tok('color', '#2F3A33'), accent: tok('color', '#7FA88B'), accent2: tok('color', '#D9A38C'), enter: tok('ease', [0.25, 0.8, 0.25, 1]), exit: tok('ease', [0.5, 0, 0.75, 0]), standard: tok('ease', [0.45, 0, 0.35, 1]), emphasized: tok('ease', [0.3, 0.7, 0.2, 1]), pace: tok('number', 0.9, 'seconds of an entrance'), stagger: tok('number', 0.1, 'seconds between siblings') }, scheme: 'light', other: { plate: tok('color', '#1E2420'), ink: tok('color', '#EDE8DE'), accent: tok('color', '#9CC3A6'), accent2: tok('color', '#E2B4A1') }, with: { transition: 'circle', background: 'aurora', cut: 'synth-swell', bed: 'synth-bed-ambient' } },
  { name: 'sport', title: 'Sport', description: 'black, red and yellow, fast entrances that hit hard', font: { family: 'Oswald', url: 'https://cdn.jsdelivr.net/fontsource/fonts/oswald:vf@5.3.0/latin-wght-normal.woff2', weight: '200 700' }, tokens: { plate: tok('color', '#0A0A0A'), ink: tok('color', '#FFFFFF'), accent: tok('color', '#FF3B30'), accent2: tok('color', '#FFD60A'), enter: tok('ease', [0.34, 1.56, 0.64, 1]), exit: tok('ease', [0.7, 0, 0.84, 0]), standard: tok('ease', [0.3, 0, 0.15, 1]), emphasized: tok('ease', [0.34, 1.3, 0.5, 1]), pace: tok('number', 0.35, 'seconds of an entrance'), stagger: tok('number', 0.03, 'seconds between siblings') }, scheme: 'dark', other: { plate: tok('color', '#F7F7F7'), ink: tok('color', '#0A0A0A'), accent: tok('color', '#D70015'), accent2: tok('color', '#B38F00') }, with: { transition: 'bars', background: 'stripes', cut: 'synth-whoosh', bed: 'synth-bed-sport' } },
  { name: 'luxury', title: 'Luxury', description: 'black and champagne gold, unhurried and precise', font: { family: 'Playfair Display', url: 'https://cdn.jsdelivr.net/fontsource/fonts/playfair-display:vf@5.3.0/latin-wght-normal.woff2', weight: '400 900' }, tokens: { plate: tok('color', '#0D0C0A'), ink: tok('color', '#F2EBDD'), accent: tok('color', '#C9A961'), accent2: tok('color', '#8C7A5B'), enter: tok('ease', [0.22, 1, 0.36, 1]), exit: tok('ease', [0.64, 0, 0.78, 0]), standard: tok('ease', [0.45, 0, 0.2, 1]), emphasized: tok('ease', [0.3, 0.9, 0.2, 1]), pace: tok('number', 0.85, 'seconds of an entrance'), stagger: tok('number', 0.09, 'seconds between siblings') }, scheme: 'dark', other: { plate: tok('color', '#F6F1E7'), ink: tok('color', '#1A1712'), accent: tok('color', '#9C7C38'), accent2: tok('color', '#6E5F45') }, with: { transition: 'circle', background: 'softNoise', cut: 'synth-swell', bed: 'synth-bed-jazzy' } },
  { name: 'kids', title: 'Kids', description: 'cream, coral and turquoise, round and bouncy', font: { family: 'Fredoka', url: 'https://cdn.jsdelivr.net/fontsource/fonts/fredoka:vf@5.3.0/latin-wght-normal.woff2', weight: '300 700' }, tokens: { plate: tok('color', '#FFF8E7'), ink: tok('color', '#2B2D42'), accent: tok('color', '#FF6B6B'), accent2: tok('color', '#4ECDC4'), enter: tok('ease', [0.34, 1.8, 0.64, 1]), exit: tok('ease', [0.6, -0.28, 0.74, 0.05]), standard: tok('ease', [0.3, 0, 0.2, 1]), emphasized: tok('ease', [0.4, 1.6, 0.6, 1]), pace: tok('number', 0.5, 'seconds of an entrance'), stagger: tok('number', 0.07, 'seconds between siblings') }, scheme: 'light', other: { plate: tok('color', '#1F2140'), ink: tok('color', '#FFF8E7'), accent: tok('color', '#FF8E8E'), accent2: tok('color', '#6FE3DA') }, with: { transition: 'circle', background: 'shapes', cut: 'synth-pop', bed: 'synth-bed-happy' } },
  { name: 'food', title: 'Food', description: 'cream paper, tomato and basil, warm and generous', font: { family: 'Lora', url: 'https://cdn.jsdelivr.net/fontsource/fonts/lora:vf@5.3.0/latin-wght-normal.woff2', weight: '400 700' }, tokens: { plate: tok('color', '#FBF5EC'), ink: tok('color', '#2A1E17'), accent: tok('color', '#C8553D'), accent2: tok('color', '#588157'), enter: tok('ease', [0.2, 0.9, 0.3, 1]), exit: tok('ease', [0.6, 0, 0.8, 0]), standard: tok('ease', [0.42, 0, 0.3, 1]), emphasized: tok('ease', [0.25, 0.9, 0.25, 1]), pace: tok('number', 0.7, 'seconds of an entrance'), stagger: tok('number', 0.07, 'seconds between siblings') }, scheme: 'light', other: { plate: tok('color', '#1E1612'), ink: tok('color', '#F7EDE1'), accent: tok('color', '#E07A5F'), accent2: tok('color', '#8DB596') }, with: { transition: 'wipe', background: 'paper', cut: 'recorded-whoosh-air-swoosh', bed: 'synth-bed-acoustic' } },
  { name: 'finance', title: 'Finance', description: 'clean white, teal and blue, exact movements', font: { family: 'Source Sans 3', url: 'https://cdn.jsdelivr.net/fontsource/fonts/source-sans-3:vf@5.3.0/latin-wght-normal.woff2', weight: '200 900' }, tokens: { plate: tok('color', '#F7F9FC'), ink: tok('color', '#0F1B2D'), accent: tok('color', '#0F766E'), accent2: tok('color', '#1D4ED8'), enter: tok('ease', [0.2, 0, 0, 1]), exit: tok('ease', [0.4, 0, 1, 1]), standard: tok('ease', [0.4, 0, 0.2, 1]), emphasized: tok('ease', [0.2, 0.8, 0.2, 1]), pace: tok('number', 0.55, 'seconds of an entrance'), stagger: tok('number', 0.05, 'seconds between siblings') }, scheme: 'light', other: { plate: tok('color', '#0B1422'), ink: tok('color', '#E8EEF6'), accent: tok('color', '#2DD4BF'), accent2: tok('color', '#60A5FA') }, with: { transition: 'wipe', background: 'grid', cut: 'interface-click-001', bed: 'synth-bed-corporate' } },
  { name: 'education', title: 'Education', description: 'bright paper, amber and indigo, clear and friendly', font: { family: 'Lexend', url: 'https://cdn.jsdelivr.net/fontsource/fonts/lexend:vf@5.3.0/latin-wght-normal.woff2', weight: '100 900' }, tokens: { plate: tok('color', '#FFFDF7'), ink: tok('color', '#1E293B'), accent: tok('color', '#F59E0B'), accent2: tok('color', '#6366F1'), enter: tok('ease', [0.2, 0.8, 0.2, 1]), exit: tok('ease', [0.6, 0, 0.8, 0]), standard: tok('ease', [0.4, 0, 0.2, 1]), emphasized: tok('ease', [0.3, 1.2, 0.4, 1]), pace: tok('number', 0.6, 'seconds of an entrance'), stagger: tok('number', 0.06, 'seconds between siblings') }, scheme: 'light', other: { plate: tok('color', '#172033'), ink: tok('color', '#F8FAFC'), accent: tok('color', '#FBBF24'), accent2: tok('color', '#A5B4FC') }, with: { transition: 'circle', background: 'dots', cut: 'synth-pop', bed: 'synth-bed-minimal' } },
  { name: 'fashion', title: 'Fashion', description: 'ivory and black, a dusty rose, sharp editorial cuts', font: { family: 'Bodoni Moda', url: 'https://cdn.jsdelivr.net/fontsource/fonts/bodoni-moda:vf@5.3.0/latin-wght-normal.woff2', weight: '400 900' }, tokens: { plate: tok('color', '#F4F1EE'), ink: tok('color', '#111111'), accent: tok('color', '#B5838D'), accent2: tok('color', '#6D6875'), enter: tok('ease', [0.7, 0, 0.2, 1]), exit: tok('ease', [0.8, 0, 0.2, 1]), standard: tok('ease', [0.6, 0, 0.2, 1]), emphasized: tok('ease', [0.85, 0, 0.15, 1]), pace: tok('number', 0.5, 'seconds of an entrance'), stagger: tok('number', 0.08, 'seconds between siblings') }, scheme: 'light', other: { plate: tok('color', '#111111'), ink: tok('color', '#F4F1EE'), accent: tok('color', '#E5989B'), accent2: tok('color', '#B5A8B9') }, with: { transition: 'wipe', background: 'halftone', cut: 'synth-swoosh', bed: 'synth-bed-house' } },
  { name: 'gaming', title: 'Gaming', description: 'a night screen, acid green and violet, snappy', font: { family: 'Chakra Petch', url: 'https://cdn.jsdelivr.net/fontsource/fonts/chakra-petch@5.3.0/latin-700-normal.woff2' }, tokens: { plate: tok('color', '#0A0F1C'), ink: tok('color', '#E9F1FF'), accent: tok('color', '#7CFF4F'), accent2: tok('color', '#B44CFF'), enter: tok('ease', [0.1, 1.2, 0.3, 1]), exit: tok('ease', [0.8, 0, 0.9, 0.2]), standard: tok('ease', [0.2, 0, 0, 1]), emphasized: tok('ease', [0.1, 1.4, 0.3, 1]), pace: tok('number', 0.35, 'seconds of an entrance'), stagger: tok('number', 0.03, 'seconds between siblings') }, scheme: 'dark', other: { plate: tok('color', '#EEF3FF'), ink: tok('color', '#0A0F1C'), accent: tok('color', '#2F9E16'), accent2: tok('color', '#7A1FC2') }, with: { transition: 'flash', background: 'tunnel', cut: 'synth-glitch', bed: 'synth-bed-dark-tech' } },
  { name: 'nonprofit', title: 'Nonprofit', description: 'soft white, teal and a warm orange, kind and steady', font: { family: 'Work Sans', url: 'https://cdn.jsdelivr.net/fontsource/fonts/work-sans:vf@5.3.0/latin-wght-normal.woff2', weight: '100 900' }, tokens: { plate: tok('color', '#F6F8F4'), ink: tok('color', '#1C2B22'), accent: tok('color', '#2A9D8F'), accent2: tok('color', '#E76F51'), enter: tok('ease', [0.25, 0.9, 0.3, 1]), exit: tok('ease', [0.55, 0, 0.75, 0]), standard: tok('ease', [0.42, 0, 0.3, 1]), emphasized: tok('ease', [0.3, 1, 0.35, 1]), pace: tok('number', 0.7, 'seconds of an entrance'), stagger: tok('number', 0.08, 'seconds between siblings') }, scheme: 'light', other: { plate: tok('color', '#16211B'), ink: tok('color', '#EEF3EC'), accent: tok('color', '#52C1B3'), accent2: tok('color', '#F0937A') }, with: { transition: 'circle', background: 'waves', cut: 'synth-swell', bed: 'synth-bed-inspiring' } },
  { name: 'real-estate', title: 'Real estate', description: 'stone and slate blue, a brass accent, calm and assured', font: { family: 'Manrope', url: 'https://cdn.jsdelivr.net/fontsource/fonts/manrope:vf@5.3.0/latin-wght-normal.woff2', weight: '200 800' }, tokens: { plate: tok('color', '#F5F3EF'), ink: tok('color', '#1F2421'), accent: tok('color', '#3D5A80'), accent2: tok('color', '#C2A878'), enter: tok('ease', [0.25, 0.85, 0.3, 1]), exit: tok('ease', [0.6, 0, 0.75, 0]), standard: tok('ease', [0.45, 0, 0.25, 1]), emphasized: tok('ease', [0.3, 0.9, 0.25, 1]), pace: tok('number', 0.75, 'seconds of an entrance'), stagger: tok('number', 0.07, 'seconds between siblings') }, scheme: 'light', other: { plate: tok('color', '#1A1D1F'), ink: tok('color', '#F1EEE8'), accent: tok('color', '#98C1D9'), accent2: tok('color', '#D9C29B') }, with: { transition: 'wipe', background: 'gradient', cut: 'synth-swoosh', bed: 'synth-bed-dreamy' } },
  { name: 'travel', title: 'Travel', description: 'sunny cream, navy, red and sea green, lively', font: { family: 'Outfit', url: 'https://cdn.jsdelivr.net/fontsource/fonts/outfit:vf@5.3.0/latin-wght-normal.woff2', weight: '100 900' }, tokens: { plate: tok('color', '#FDF6EC'), ink: tok('color', '#1D3557'), accent: tok('color', '#E63946'), accent2: tok('color', '#2A9D8F'), enter: tok('ease', [0.2, 1.1, 0.3, 1]), exit: tok('ease', [0.6, 0, 0.8, 0]), standard: tok('ease', [0.35, 0, 0.2, 1]), emphasized: tok('ease', [0.25, 1.3, 0.4, 1]), pace: tok('number', 0.55, 'seconds of an entrance'), stagger: tok('number', 0.06, 'seconds between siblings') }, scheme: 'light', other: { plate: tok('color', '#10223A'), ink: tok('color', '#FDF6EC'), accent: tok('color', '#F26D78'), accent2: tok('color', '#57C4B5') }, with: { transition: 'circle', background: 'contours', cut: 'recorded-whoosh-air-swoosh', bed: 'synth-bed-world' } },
  { name: 'music', title: 'Music', description: 'a stage at night, pink and violet, on the beat', font: { family: 'Syne', url: 'https://cdn.jsdelivr.net/fontsource/fonts/syne:vf@5.3.0/latin-wght-normal.woff2', weight: '400 800' }, tokens: { plate: tok('color', '#0E0B16'), ink: tok('color', '#F5F0FF'), accent: tok('color', '#FF4D8D'), accent2: tok('color', '#7B61FF'), enter: tok('ease', [0.2, 1.3, 0.3, 1]), exit: tok('ease', [0.7, 0, 0.84, 0]), standard: tok('ease', [0.3, 0, 0.15, 1]), emphasized: tok('ease', [0.3, 1.5, 0.5, 1]), pace: tok('number', 0.4, 'seconds of an entrance'), stagger: tok('number', 0.04, 'seconds between siblings') }, scheme: 'dark', other: { plate: tok('color', '#F7F3FF'), ink: tok('color', '#0E0B16'), accent: tok('color', '#D6246A'), accent2: tok('color', '#5A3FE0') }, with: { transition: 'bars', background: 'bokehNight', cut: 'synth-whoosh', bed: 'synth-bed-funk' } },
  { name: 'news', title: 'News', description: 'white, red and blue, brisk and serious', font: { family: 'Roboto Condensed', url: 'https://cdn.jsdelivr.net/fontsource/fonts/roboto-condensed:vf@5.3.0/latin-wght-normal.woff2', weight: '100 900' }, tokens: { plate: tok('color', '#FFFFFF'), ink: tok('color', '#111827'), accent: tok('color', '#DC2626'), accent2: tok('color', '#1D4ED8'), enter: tok('ease', [0.2, 0.9, 0.1, 1]), exit: tok('ease', [0.7, 0, 0.9, 0.1]), standard: tok('ease', [0.3, 0, 0.1, 1]), emphasized: tok('ease', [0.25, 1, 0.3, 1]), pace: tok('number', 0.45, 'seconds of an entrance'), stagger: tok('number', 0.04, 'seconds between siblings') }, scheme: 'light', other: { plate: tok('color', '#0F1115'), ink: tok('color', '#F3F4F6'), accent: tok('color', '#EF4444'), accent2: tok('color', '#60A5FA') }, with: { transition: 'wipe', background: 'gradient', cut: 'synth-swoosh', bed: 'synth-bed-news' } },
];

/** the string tokens a kit's companions are kept as (plan F15.1), read by the tools as their defaults */
export const KIT_WITH_TOKENS = { transition: 'kitTransition', background: 'kitBackground', cut: 'kitCut', bed: 'kitBed' } as const;

/** a string token of the document, if it holds one */
export const stringToken = (doc: TrammeDoc, name: string): string | undefined => (doc.tokens?.[name]?.type === 'string' && typeof doc.tokens[name].value === 'string' ? (doc.tokens[name].value as string) : undefined);

/** a kit's tokens for the version asked: its own, with its other version's on top when that one is asked for */
export function kitTokens(k: KitType, scheme?: 'light' | 'dark'): Record<string, { type: string; value: unknown; description?: string }> {
  const own = k.scheme ?? 'light';
  return { ...k.tokens, ...(scheme && scheme !== own ? k.other ?? {} : {}) };
}

const kit: ToolType<{ kit: string; scheme?: 'light' | 'dark'; background?: boolean; backdrop?: boolean; font?: boolean }> = {
  name: 'kit', title: 'Style kit', description: 'applies a motion language (colours, curves, pace, font) as the design tokens that recipes and dressings follow',
  input: {
    type: 'object',
    properties: {
      kit: { type: 'string', format: 'kit', title: 'Kit' },
      scheme: { enum: ['light', 'dark'], title: 'Version', description: 'the kit\'s light or dark version (its own by default)' },
      background: { type: 'boolean', title: 'Background', description: 'the composition takes the kit\'s plate' },
      backdrop: { type: 'boolean', title: 'Backdrop', description: 'lay the kit\'s background surface under the film, in its colours (no by default)' },
      font: { type: 'boolean', title: 'Font', description: 'bring the kit\'s font file into the project (yes by default)' },
    },
    required: ['kit'],
  },
  ai: { when: 'at the start of a project or when the user asks for a style; apply it before recipes so they pick it up', avoid: 'a second kit over the first without the user asking; a kit applied after the recipes, which keep their old colours' },
  run(a, ctx) {
    const found = ctx.registry.listKits().find((k) => k.kit.name === a.kit);
    if (!found) throw new ToolError('needs-choice', `unknown kit: ${a.kit} (${ctx.registry.listKits().map((k) => k.kit.name).join(', ')})`);
    return kitApply(found.kit, ctx, a);
  },
};

export interface KitApplyOptions { scheme?: 'light' | 'dark'; background?: boolean; backdrop?: boolean; font?: boolean }

/** a kit put on a project (the kit tool, a kit made from a picture or a page): its tokens, its companions, its backdrop and its font file */
export function kitApply(k: KitType, ctx: ToolContext, a: KitApplyOptions): { ops: Op[]; label: string; text: string } | Promise<{ ops: Op[]; label: string; text: string }> {
  const found = { kit: k };
  const tokens = kitTokens(found.kit, a.scheme);
  const ops: Op[] = Object.entries(tokens).map(([n, value]) => ({ op: 'add', path: pointer('tokens', n), value }));
  // what goes with the kit, kept as string tokens the tools read; a kit without one takes the earlier kit's away
  for (const [k, n] of Object.entries(KIT_WITH_TOKENS)) {
    const v = found.kit.with?.[k as keyof typeof KIT_WITH_TOKENS];
    if (v) ops.push({ op: 'add', path: pointer('tokens', n), value: { type: 'string', value: v } });
    else if (ctx.doc.tokens?.[n]) ops.push({ op: 'remove', path: pointer('tokens', n) });
  }
  if (a.background !== false && tokens.plate) ops.push({ op: 'add', path: pointer('compositions', ctx.compId, 'background'), value: '@plate' });
  const backdropKind = found.kit.with?.background, c = ctx.doc.compositions[ctx.compId];
  // an earlier kit's backdrop takes the new kit's surface, where it stands (plan F15.4); a new one when asked
  const backdrops = Object.keys(c.layers).filter((id) => /^kit-backdrop(-\d+)?$/.test(id));
  if (backdropKind && backdropKind in SURFACES && backdrops.length) {
    for (const id of backdrops) { const old = c.layers[id]; ops.push({ op: 'replace', path: pointer('compositions', ctx.compId, 'layers', id), value: { ...surfaceLayer(backdropKind as SurfaceKind, c, ['@plate', '@accent'], { name: `Backdrop · ${found.kit.title ?? found.kit.name}`, ...(old.in !== undefined || old.out !== undefined ? { span: { in: old.in ?? 0, out: old.out ?? c.duration } } : {}) }) } }); }
  } else if (a.backdrop && backdropKind && backdropKind in SURFACES) {
    const id = (() => { let k = 'kit-backdrop', n = 2; while (c.layers[k]) k = `kit-backdrop-${n++}`; return k; })();
    ops.push({ op: 'add', path: pointer('compositions', ctx.compId, 'layers', id), value: surfaceLayer(backdropKind as SurfaceKind, c, ['@plate', '@accent'], { name: `Backdrop · ${found.kit.title ?? found.kit.name}` }) }, { op: 'replace', path: pointer('compositions', ctx.compId, 'order'), value: [id, ...c.order] });
  }
  const done = (fontNote: string) => ({ ops, label: `Style kit ${found.kit.title ?? found.kit.name}`, text: `Kit ${found.kit.name}: tokens ${Object.keys(found.kit.tokens).join(', ')} set${a.background !== false && found.kit.tokens.plate ? ', background @plate' : ''}${fontNote}. Existing layers keep their colours unless they use these tokens.` });
  // the kit's font: fetched once, kept as a project file, so the film holds its voice offline too
  const f = found.kit.font;
  if (!f || a.font === false) return done('');
  // the font the texts are written in: the kit's takes its place (plan F15.4), every layer that named it following
  const was = style(ctx.doc).font, slug = slugOf(f.family), id = `font-${slug}`;
  if (was && (was === id || (ctx.doc.assets[was] as { family?: string } | undefined)?.family === f.family)) return done(`, its font ${f.family} already the project's`);
  return (async () => {
    try {
      const r = await fetch(f.url);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const src = await ctx.writeFile(`assets/fonts/${slug}.woff2`, await r.blob());
      ops.push({ op: ctx.doc.assets[id] ? 'replace' : 'add', path: pointer('assets', id), value: { type: 'font', src, family: f.family, name: f.family, ...(f.weight ? { weight: f.weight } : {}) } });
      if (was) {
        for (const [cid, comp] of Object.entries(ctx.doc.compositions)) for (const [lid, l] of Object.entries(comp.layers)) for (const [k, v] of Object.entries(l.props ?? {})) {
          if (v === was) ops.push({ op: 'replace', path: pointer('compositions', cid, 'layers', lid, 'props', k), value: id });
        }
        // the former font goes, unless something still names it outside the layers' props (a token, a preset)
        if (!JSON.stringify({ ...ctx.doc, compositions: {} , assets: {} }).includes(`"${was}"`)) ops.push({ op: 'remove', path: pointer('assets', was) });
        return done(`, its font ${f.family} in place of ${(ctx.doc.assets[was] as { family?: string }).family ?? was}: every text written in it now is in ${f.family}`);
      }
      return done(`, its font ${f.family} brought in as a font asset (recipes and dressings now write in it)`);
    } catch (e) {
      // a font the network refuses must not lose the kit: its tokens are applied all the same
      return done(`, but its font ${f.family} could not be brought in (${(e as Error).message}): the tokens are set, the texts keep the project's font`);
    }
  })();
}

export const RECIPE_TOOLS: ToolType[] = [kineticTitle, barChart, stat, transition, quote, logoReveal, listRecipe, timeline, splitScreen, mapJourney, kit];
