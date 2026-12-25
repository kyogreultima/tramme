// Ready-made layers of the add menu: a node with props, effects and motion
// already tuned. Effect stacks, below, apply several effects at once to the
// selected layers. Plugins add theirs (`presets` export) the same way.

import { applyOps, motionInfo, pointer, presetTreeOf, type MotionKind, type MotionSettings, type Op, type PresetType, type Registry, type TrammeDoc } from '@tramme/core';
import { freshId, insertOps } from './model.ts';
import { animateOps } from './motion-tool.ts';
import { m } from './i18n/index.ts';
import { LOOK_PRESETS } from './colour-looks.ts';

// The layers are relative (plan C19): positions in fractions of the width and the height, lengths in
// fractions of the shorter side (1080 px of a 1080 × 1920 or a 1920 × 1080 composition is 1).
export const EDITOR_PRESETS: PresetType[] = [
  {
    name: 'neon-title', title: 'Neon title', description: 'bright type with a cyan glow that flickers a little', relative: true,
    layer: {
      type: 'text', transform: { opacity: { $v: 1, $mod: [{ type: 'wiggle', freq: 6, amp: 0.06, seed: 3 }] } },
      props: { text: 'NEON', size: 0.1389, weight: 800, align: 'center', baseline: 'middle', color: '#F2FBFF', tracking: 0.04 },
      effects: [{ id: 'glow', type: 'fx.glow', props: { color: '#22D3EE', radius: 0.0204, strength: 2 } }],
    },
  },
  {
    name: 'frosted-card', title: 'Frosted card', description: 'a translucent rounded card with a soft shadow, to set text on', relative: true,
    layer: {
      type: 'shape.rect',
      props: { size: [0.6667, 0.3889], radius: 0.0333, fill: 'rgba(255,255,255,0.08)', stroke: 'rgba(255,255,255,0.22)', strokeWidth: 0.00185 },
      effects: [{ id: 'shadow', type: 'fx.shadow', props: { color: 'rgba(0,0,0,0.4)', blur: 0.037, offset: [0, 0.0167] } }],
    },
  },
  {
    name: 'light-leak', title: 'Light leak', description: 'a warm glow that drifts slowly over the picture (add blending)', relative: true,
    layer: {
      type: 'shape.ellipse', blend: 'add',
      transform: { opacity: 0.55, position: { $v: [0.5, 0.35], $mod: [{ type: 'wiggle', freq: 0.25, amp: 0.1111, seed: 7 }] } },
      props: { size: [1.6, 1.3], fill: { type: 'radial', center: [0, 0], radius: 0.65, stops: [[0, 'rgba(255,170,90,0.9)'], [0.5, 'rgba(255,90,60,0.35)'], [1, 'rgba(255,60,60,0)']] } },
    },
  },
  {
    name: 'spotlight', title: 'Spotlight', description: 'a soft circle of light that draws the eye (overlay blending)', relative: true,
    layer: {
      type: 'shape.ellipse', blend: 'overlay',
      props: { size: [0.8333, 0.8333], fill: { type: 'radial', center: [0, 0], radius: 0.4167, stops: [[0, 'rgba(255,255,255,0.75)'], [1, 'rgba(255,255,255,0)']] } },
    },
  },
  // effect stacks: pushed onto the selected layers at once
  {
    name: 'cinematic-tone', title: 'Cinematic tone', description: 'a filmic grade: a touch more contrast, colours held back, teal in the shadows', category: m('panel.effectStacks'),
    effects: [
      { type: 'fx.color', props: { contrast: 1.1, saturation: 0.92 } },
      { type: 'fx.tint', props: { color: '#0E3A4A', amount: 0.16 } },
    ],
  },
  {
    name: 'dreamy-glow', title: 'Dreamy glow', description: 'a soft white bloom that lifts the picture, a little brighter', category: m('panel.effectStacks'),
    effects: [
      { type: 'fx.glow', props: { color: '#FFFFFF', radius: 34, strength: 0.5 } },
      { type: 'fx.color', props: { brightness: 1.06 } },
    ],
  },
  {
    name: 'vhs', title: 'VHS', description: 'a worn tape: colours smeared to the right, wobbling lines, a noisy band at the bottom, scanlines', category: m('panel.effectStacks'),
    effects: [
      { type: 'fx.vhs', props: {} },
      { type: 'fx.scanlines', props: { spacing: 3, strength: 0.18 } },
      { type: 'fx.color', props: { saturation: 1.12, contrast: 0.94 } },
    ],
  },
  {
    name: 'readable-title', title: 'Readable over anything', description: 'a soft dark shadow and a dark halo, so type holds over busy footage', category: m('panel.effectStacks'),
    effects: [
      { type: 'fx.shadow', props: { color: 'rgba(0,0,0,0.55)', blur: 18, offset: [0, 4] } },
      { type: 'fx.glow', props: { color: '#000000', radius: 12, strength: 0.35 } },
    ],
  },
  // colour looks: a grade (fx.grade) and its companions, every value still the effect's own to change
  ...([
    ['look-natural', 'Natural pop', 'more life without looking graded: the highlights held, the shadows opened, a little clarity and vibrance',
      [{ type: 'fx.grade', props: { contrast: 0.1, highlights: -0.25, shadows: 0.2, clarity: 0.15, vibrance: 0.3 } }]],
    ['look-teal-orange', 'Teal and orange', 'the blockbuster look: teal shadows, warm highlights and skin, more contrast',
      [{ type: 'fx.grade', props: { contrast: 0.15, shadowsColor: [-0.345, -0.061], highlightsColor: [0.217, 0.125], vibrance: 0.15, saturation: -0.05 } }]],
    ['look-warm-film', 'Warm film', 'a warm film print: faded blacks, a soft halation around the lights, fine grain',
      [{ type: 'fx.grade', props: { temperature: 0.25, contrast: 0.1, saturation: -0.1, fade: 0.25, highlightsColor: [0.123, 0.086] } }, { type: 'fx.film', props: { halation: 0.4, bloom: 0.1, grain: 0.3 } }]],
    ['look-golden-hour', 'Golden hour', 'the light of the end of the day: warm, soft highlights, the edges a little darker',
      [{ type: 'fx.grade', props: { temperature: 0.4, tint: 0.08, highlights: -0.15, shadows: 0.1, vibrance: 0.2 } }, { type: 'fx.vignette', props: { amount: 0.25 } }]],
    ['look-cool-night', 'Cool night', 'night: darker, cooler, blue in the shadows, colours held back',
      [{ type: 'fx.grade', props: { temperature: -0.35, exposure: -0.4, contrast: 0.15, saturation: -0.2, shadowsColor: [-0.212, -0.212] } }]],
    ['look-bleach-bypass', 'Bleach bypass', 'hard and silvery: strong contrast, colours drained, detail pushed',
      [{ type: 'fx.grade', props: { contrast: 0.45, saturation: -0.55, clarity: 0.2, highlights: -0.15 } }]],
    ['look-faded', 'Faded matte', 'soft and matte: lifted blacks, low contrast, a warm touch in the highlights',
      [{ type: 'fx.grade', props: { fade: 0.5, contrast: -0.15, saturation: -0.15, highlightsColor: [0.1, 0.06] } }]],
    ['look-black-white', 'Black and white', 'black and white with contrast and texture',
      [{ type: 'fx.grade', props: { saturation: -1, contrast: 0.25, clarity: 0.15 } }]],
  ] as [string, string, string, { type: string; props: Record<string, unknown> }[]][]).map(([name, title, description, effects]): PresetType => ({ name, title, description, category: m('panel.colourLooks'), folder: m('looks.essentials'), effects })),
  // forty more, by family (plan F9)
  ...LOOK_PRESETS,
  // the selected layers moved by the music (plan H14): the composition's first sound, once it has its analysis
  { name: 'music-kick-pulse', title: 'Pulse on the kick', category: m('panel.music'), description: 'the layer swells a little on each kick drum, read in the lowest frequencies of the sound', music: [{ prop: 'scale', react: { signal: 'band', low: 40, high: 120, amount: 0.08, threshold: 0.45, release: 0.15 } }] },
  { name: 'music-highs-glow', title: 'Glow on the highs', category: m('panel.music'), description: 'a glow that lights up with the cymbals and the bright sounds', music: [{ prop: 'strength', effect: { type: 'fx.glow', props: { radius: 24, strength: 0 } }, react: { signal: 'band', low: 4000, high: 16000, amount: 3, threshold: 0.3, attack: 0.02, release: 0.2 } }] },
  { name: 'music-impact-shake', title: 'Shake on impact', category: m('panel.music'), description: 'a jolt on each hit of the sound: the layer kicks and tilts, then settles', music: [{ prop: 'rotation', react: { signal: 'hit', amount: 3, decay: 0.12 } }, { prop: 'position', react: { signal: 'hit', amount: 10, decay: 0.1 } }] },
];

/** the transform's values at rest, where a layer has none of its own */
const AT_REST: Record<string, unknown> = { scale: [1, 1], rotation: 0, opacity: 1, position: [0, 0] };

/** a value with one more modifier: a plain value becomes { $v, $mod }, an animated one keeps its keys */
function withModifier(v: unknown, mod: Record<string, unknown>): unknown {
  if (v && typeof v === 'object' && !Array.isArray(v) && ('$v' in v || '$k' in v)) { const o = v as { $mod?: unknown[] }; return { ...o, $mod: [...(o.$mod ?? []), mod] }; }
  return { $v: structuredClone(v), $mod: [mod] };
}

/** the music presets' operations on one layer: each property moved by the composition's first sound (plan H14) */
function musicOps(doc: TrammeDoc, compId: string, id: string, reg: Registry, list: NonNullable<PresetType['music']>): Op[] {
  const c = doc.compositions[compId], l = c.layers[id], lp = pointer('compositions', compId, 'layers', id);
  const sound = c.order.find((k) => c.layers[k]?.type === 'audio' || c.layers[k]?.type === 'video') ?? '';
  const ops: Op[] = [];
  let effects = [...(l.effects ?? [])];
  const transform: Record<string, unknown> = { ...(l.transform ?? {}) };
  for (const item of list) {
    const mod = { type: 'react', source: sound, ...item.react };
    if (item.effect) {
      if (!reg.hasEffect(item.effect.type)) continue;
      const def = reg.effect(item.effect.type).props[item.prop];
      if (!def) continue;
      const taken = Object.fromEntries(effects.map((e) => [e.id, 1]));
      const props: Record<string, unknown> = structuredClone(item.effect.props ?? {});
      props[item.prop] = withModifier(props[item.prop] ?? def.default, mod);
      effects = [...effects, { id: freshId(taken, `${item.effect.type.split('.').pop()}-music`), type: item.effect.type, props }];
    } else if (item.prop in AT_REST) transform[item.prop] = withModifier(transform[item.prop] ?? (item.prop === 'position' ? [c.width / 2, c.height / 2] : AT_REST[item.prop]), mod);
  }
  if (effects.length !== (l.effects ?? []).length) ops.push({ op: 'add', path: `${lp}/effects`, value: effects });
  if (Object.keys(transform).some((k) => transform[k] !== l.transform?.[k as keyof typeof l.transform])) ops.push({ op: 'add', path: `${lp}/transform`, value: transform });
  return ops;
}

/**
 * An effect-stack preset as operations: its layer effects pushed onto each selected layer, one
 * operation per effect after those it already has; its finishing effects (grain, vignette, the
 * print looks) onto the composition, since they treat the whole frame, whatever is selected.
 * 'needs-selection' when it has layer effects and nothing is selected.
 */
export function stackOps(doc: TrammeDoc, compId: string, selection: readonly string[], reg: Registry, p: PresetType): { ops: Op[]; onLayers: number; onFrame: number } | 'needs-selection' {
  const c = doc.compositions[compId];
  const finishing = (type: string) => reg.hasEffect(type) && reg.effect(type).stage === 'finish';
  const onLayer = (p.effects ?? []).filter((e) => !finishing(e.type)), onFrame = (p.effects ?? []).filter((e) => finishing(e.type));
  const sel = selection.filter((id) => c.layers[id]);
  if (onLayer.length && !sel.length) return 'needs-selection';
  const push = (at: string, had: readonly { id: string }[], list: NonNullable<PresetType['effects']>): Op[] => {
    const taken: Record<string, 1> = Object.fromEntries(had.map((x) => [x.id, 1 as const]));
    const stack = list.map((e, i) => {
      const id = freshId(taken, `${e.type.split('.').pop()}-${i + 1}`);
      taken[id] = 1;
      return { id, type: e.type, ...(e.props ? { props: structuredClone(e.props) } : {}) };
    });
    if (!stack.length) return [];
    return had.length ? stack.map((value) => ({ op: 'add' as const, path: `${at}/effects/-`, value })) : [{ op: 'add' as const, path: `${at}/effects`, value: stack }];
  };
  const ops = [...sel.flatMap((id) => push(pointer('compositions', compId, 'layers', id), c.layers[id].effects ?? [], onLayer)), ...push(pointer('compositions', compId), c.effects ?? [], onFrame)];
  return { ops, onLayers: onLayer.length ? sel.length : 0, onFrame: onFrame.length };
}

// ── the person's presets applied (plan F3) ───────────────────
/** a group preset added: its layers under fresh ids, the group placed above the selection (as one layer is) */
export function treeOps(doc: TrammeDoc, compId: string, selection: readonly string[], reg: Registry, p: PresetType): { id: string; ops: Op[] } {
  const c = doc.compositions[compId];
  const taken: Record<string, unknown> = { ...c.layers };
  const tree = presetTreeOf(p, c, reg, (wanted) => { const id = freshId(taken, wanted); taken[id] = 1; return id; });
  const ops: Op[] = Object.entries(tree.layers).filter(([id]) => id !== tree.root).map(([id, value]) => ({ op: 'add' as const, path: pointer('compositions', compId, 'layers', id), value }));
  const placed = insertOps(doc, compId, selection, reg, tree.layers[tree.root], tree.root);
  return { id: placed.id, ops: [...ops, ...placed.ops] };
}

/** a style preset (animations, a text style, a colour) set on the selected layers: each takes what its node has */
export function styleOps(doc: TrammeDoc, compId: string, selection: readonly string[], reg: Registry, p: PresetType): Op[] | 'needs-selection' {
  const c = doc.compositions[compId];
  const sel = selection.filter((id) => c.layers[id]);
  if (!sel.length) return 'needs-selection';
  let now = doc;
  const ops: Op[] = [];
  const add = (more: Op[]) => { ops.push(...more); now = applyOps(now, more).doc; };
  for (const m of p.motion ?? []) if (motionInfo(m.kind)) add(animateOps(now, compId, sel, { role: m.role, kind: m.kind as MotionKind, settings: m.settings as Partial<MotionSettings> }, reg));
  if (p.music?.length) for (const id of sel) add(musicOps(now, compId, id, reg, p.music));
  for (const id of sel) {
    const l = now.compositions[compId].layers[id], schema = reg.hasNode(l.type) ? reg.node(l.type).props : {};
    const lp = pointer('compositions', compId, 'layers', id);
    const set: Record<string, unknown> = {};
    // a type setting goes where it means the same thing (a text's size is not a rectangle's)
    const typeDefs = reg.hasNode('text') ? reg.node('text').props : {};
    for (const [k, v] of Object.entries(p.text ?? {})) if (k in schema && (!typeDefs[k] || typeDefs[k].type === schema[k].type)) set[k] = structuredClone(v);
    if (p.color) { if ('fill' in schema) set.fill = p.color; else if ('color' in schema) set.color = p.color; }
    if (!Object.keys(set).length) continue;
    add(l.props ? Object.entries(set).map(([k, value]) => ({ op: 'add' as const, path: `${lp}/props/${k}`, value })) : [{ op: 'add', path: `${lp}/props`, value: set }]);
  }
  return ops;
}
