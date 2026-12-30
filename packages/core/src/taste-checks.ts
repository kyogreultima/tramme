// The checks of the ten defects the bench's films came back with (plan R10, docs/ten-defects.md) that no check
// measured yet: a frame left empty, a flat plate, the same entrance on every layer, type that sprawls (families,
// sizes), a palette that sprawls (accents). Each is a rule a film can be measured by, with no model.

import { s2 } from './check-report.ts';
import type { CheckType, PlacedLayer, QualityIssue, Sample } from './checks.ts';
import type { TrammeDoc } from './types.ts';

const area = (p: PlacedLayer) => (p.box ? Math.max(0, p.box.w) * Math.max(0, p.box.h) : 0);
const seen = (p: PlacedLayer) => p.opacity > 0.05 && area(p) > 0;
const SILENT = new Set(['audio', 'group']);

/** the stretches of at least `least` s where `test` holds on every sample */
function stretches(samples: Sample[], duration: number, test: (s: Sample) => boolean, least: number): [number, number][] {
  const out: [number, number][] = [];
  let from: number | null = null;
  samples.forEach((s, i) => {
    const on = test(s);
    if (on && from === null) from = s.t;
    if ((!on || i === samples.length - 1) && from !== null) {
      const to = on ? duration : s.t;
      if (to - from >= least - 1e-6) out.push([from, to]);
      from = null;
    }
  });
  return out;
}

const emptyFrame: CheckType = {
  name: 'empty-frame', title: 'Empty frame', description: 'a second or more with nothing on screen but the background, before the film ends',
  texts: ['nothing on screen from {from} to {to} s'],
  run({ samples, comp }) {
    const shows = (s: Sample) => s.layers.some((p) => !SILENT.has(p.node.type) && seen(p));
    // a composition with nothing in it yet is not a film with a hole
    if (!samples.some(shows)) return [];
    // the black after the last element is an ending, not a hole
    return stretches(samples, comp.duration, (s) => !shows(s), 1).filter(([, to]) => to < comp.duration - 1e-6).map(([from, to]): QualityIssue => ({
      check: 'empty-frame', severity: 'warning', t: s2(from),
      message: `Nothing on screen from ${s2(from)} to ${s2(to)} s: hold the last element, bring the next one in sooner, or cut the time.`,
      say: { text: 'nothing on screen from {from} to {to} s', params: { from: s2(from), to: s2(to) } },
    }));
  },
};

/** a layer that brings material: a picture, a film, a drawn texture or light, a gradient, a 3D solid */
function material(p: PlacedLayer): boolean {
  const type = p.node.type;
  if (['image', 'video', 'sequence', 'shader', 'particles', 'solid.3d', 'model', 'lottie'].includes(type)) return true;
  // a nested composition: what it holds is judged when it is checked
  if (type === 'comp') return !p.plate;
  const fill = p.props.fill;
  return !!fill && typeof fill === 'object' && !Array.isArray(fill);
}
const flatPlate: CheckType = {
  name: 'flat-plate', title: 'Flat plate', description: 'three seconds and more of flat shapes and type on a flat background, with no picture, texture, light or gradient',
  texts: ['a flat plate from {from} to {to} s'],
  run({ samples, comp }) {
    const frame = comp.width * comp.height;
    // material counts when it covers a tenth of the frame: a small icon does not lift a plate
    return stretches(samples, comp.duration, (s) => s.layers.some((p) => seen(p) && !SILENT.has(p.node.type)) && !s.layers.some((p) => p.opacity > 0.05 && material(p) && (p.node.type === 'comp' || area(p) >= frame * 0.1)), 3).map(([from, to]): QualityIssue => ({
      check: 'flat-plate', severity: 'info', t: s2(from),
      message: `A flat plate from ${s2(from)} to ${s2(to)} s: only flat shapes and type on a flat background. A surface (paper, grain, a light), a gradient or a picture gives it material.`,
      say: { text: 'a flat plate from {from} to {to} s', params: { from: s2(from), to: s2(to) } },
    }));
  },
};

/** each layer's entrance, by its kind: a motion of its transform, or a motion effect */
export function entrances(doc: TrammeDoc, compId: string): Map<string, string[]> {
  const c = doc.compositions[compId], out = new Map<string, string[]>();
  if (!c) return out;
  for (const [id, l] of Object.entries(c.layers)) {
    let kind: string | undefined;
    for (const p of Object.values<unknown>((l.transform ?? {}) as Record<string, unknown>)) {
      for (const m of ((p as { $mod?: { type: string; role?: string; kind?: string }[] } | null)?.$mod ?? [])) if (m.type === 'motion' && m.role === 'in') kind ??= m.kind;
    }
    for (const e of (l.effects ?? []) as { id?: string; props?: { kind?: string } }[]) if (e.id === 'motion-in') kind ??= e.props?.kind;
    if (kind) out.set(kind, [...(out.get(kind) ?? []), id]);
  }
  return out;
}

/** the same entrance on most of the layers that have one: four of them or more, seven in ten or more */
export function repeatedEntrance(doc: TrammeDoc, compId: string): { kind: string; layers: string[]; of: number } | null {
  const all = entrances(doc, compId), of = [...all.values()].reduce((n, l) => n + l.length, 0);
  const [kind, layers] = [...all].sort((a, b) => b[1].length - a[1].length)[0] ?? [];
  return kind && layers.length >= 4 && layers.length / of >= 0.7 ? { kind, layers, of } : null;
}
const sameEntrance: CheckType = {
  name: 'same-entrance', title: 'Same entrance', description: 'one entrance on most layers, which reads as generic motion',
  texts: ['"{kind}" enters {n} of the {of} layers that have an entrance'],
  run({ doc, compId }) {
    const r = repeatedEntrance(doc, compId);
    return r ? [{
      check: 'same-entrance', severity: 'info', layers: r.layers,
      message: `The same entrance ("${r.kind}") on ${r.layers.length} of the ${r.of} layers that have one: give each role its own (the title, the lines, the details).`,
      say: { text: '"{kind}" enters {n} of the {of} layers that have an entrance', params: { kind: r.kind, n: r.layers.length, of: r.of } },
    }] : [];
  },
};

/** sizes of type that read as one: within 15 % of each other */
function scale(sizes: number[]): number[] {
  const out: number[] = [];
  for (const x of [...sizes].sort((a, b) => a - b)) if (!out.length || x > out.at(-1)! * 1.15) out.push(x);
  return out;
}
const typeSprawl: CheckType = {
  name: 'type-sprawl', title: 'Type sprawl', description: 'more than two typefaces in the film, or more than four sizes of type on screen at once',
  texts: ['{n} typefaces: {names}', '{n} sizes of type at once at {t} s: {sizes} px'],
  run({ samples, doc }) {
    const families = new Set<string>();
    let worst: { t: number; sizes: number[] } | null = null;
    for (const s of samples) {
      const sizes: number[] = [];
      for (const p of s.layers) {
        if (p.text === undefined || !seen(p)) continue;
        const font = p.props.font;
        if (typeof font === 'string' && font) families.add((doc.assets[font] as { family?: string } | undefined)?.family ?? font);
        if (typeof p.props.size === 'number') sizes.push(Math.round(p.props.size));
      }
      const steps = scale(sizes);
      if (steps.length > 4 && (!worst || steps.length > worst.sizes.length)) worst = { t: s.t, sizes: steps };
    }
    const out: QualityIssue[] = [];
    if (families.size > 2) out.push({ check: 'type-sprawl', severity: 'info', message: `${families.size} typefaces (${[...families].join(', ')}): one family, two at most, holds a film together.`, say: { text: '{n} typefaces: {names}', params: { n: families.size, names: [...families].join(', ') } } });
    if (worst) { const list = worst.sizes.join(', '); out.push({ check: 'type-sprawl', severity: 'info', t: s2(worst.t), message: `${worst.sizes.length} sizes of type at once at ${s2(worst.t)} s (${list} px): keep to a scale of three or four.`, say: { text: '{n} sizes of type at once at {t} s: {sizes} px', params: { n: worst.sizes.length, t: s2(worst.t), sizes: list } } }); }
    return out;
  },
};

/** the hue of a colour written #rgb or #rrggbb, in degrees, when it is saturated enough to read as an accent */
export function accentHue(colour: string): number | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})([0-9a-f]{2})?$/i.exec(colour.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  // a very dark or very pale colour reads as a neutral, however saturated (a navy, a cream)
  if (s < 0.35 || l < 0.2 || l > 0.85) return null;
  const hue = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (hue * 60 + 360) % 360;
}
const paletteSprawl: CheckType = {
  name: 'palette-sprawl', title: 'Palette sprawl', description: 'more than two accent colours (saturated hues 30° apart) in the type and the shapes, the plates under them aside',
  texts: ['{n} accent colours: {colours}'],
  run({ samples, comp }) {
    const hues = new Map<number, string>(), frame = comp.width * comp.height;
    for (const s of samples) for (const p of s.layers) {
      // a plate that covers a quarter of the frame is the ground the accents stand on, not an accent
      if (!seen(p) || (p.text === undefined && area(p) >= frame * 0.25)) continue;
      for (const k of ['color', 'fill', 'stroke']) {
        const v = p.props[k];
        const hue = typeof v === 'string' ? accentHue(v) : null;
        if (hue !== null) { const bucket = Math.round(hue / 30) % 12; if (!hues.has(bucket)) hues.set(bucket, String(v).toLowerCase()); }
      }
    }
    if (hues.size <= 2) return [];
    const colours = [...hues.values()].join(', ');
    return [{ check: 'palette-sprawl', severity: 'info', message: `${hues.size} accent colours (${colours}): neutrals and one accent, two at most, held for the whole film.`, say: { text: '{n} accent colours: {colours}', params: { n: hues.size, colours } } }];
  },
};

export const TASTE_CHECKS: CheckType[] = [emptyFrame, flatPlate, sameEntrance, typeSprawl, paletteSprawl];
