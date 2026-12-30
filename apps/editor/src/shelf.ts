// The shelf: the library's catalogue (plan F1.1), everything that can be added or applied, in one list. Layers,
// ready-made layers, titles and dressings, effects and their stacks, colour looks, backgrounds,
// transitions, sounds, models (recipes and kits), and the user's own presets once they exist (F3).
// Each entry has its names in both languages and its words for search, says what it does (a layer
// added, effects pushed onto the selection, a tool of the vocabulary run, a transition laid on a cut)
// and gives the operations it makes: the click, the thumbnail (F1.2) and the try on hover (F1.4) all
// use them. Search reads both languages and a few synonyms ("rebond" finds "bounce"); favourites and
// recent uses are kept on this device; the format filter keeps what suits the composition's shape.

import { TEXT_STYLES } from './text-styles.ts';
import { TEXT_STYLE_NAMES } from './text-style-names.ts';
import { CAPTION_STYLES } from './caption-styles.ts';
import { CAPTION_STYLE_NAMES } from './caption-style-names.ts';
import { signal } from '@preact/signals';
import { isLoop, isTransitionType, MOTIONS, presetLayerOf, propPath, staticValue, TEXT_ANIMATIONS, withTextAnimation, type TextAnimator, type Composition, type MotionKind, type MotionRole, type Layer, type NodeType, type Op, type PresetType, type Registry, type ToolContext, type TrammeDoc, type Vec2 } from '@tramme/core';
import { inEveryLanguage, m, t, tr } from './i18n/index.ts';
import { fitOnAdd, insertOps, newLayer } from './model.ts';
import { stackOps, styleOps, treeOps } from './presets.ts';
import { SURFACES, type SurfaceKind } from './surfaces.ts';
import { animateOps, MOTION_NAMES, ROLE_NAMES } from './motion-tool.ts';
import { TEXT_ANIMATION_NAMES } from './text-animation-names.ts';
import { putLookOps } from './look-stack.ts';
import { CARD_FIELDS, CARD_NAMES, CARD_SAMPLES, CARDS } from './title-cards.ts';
import { INTRO_NAMES, INTROS } from './intros.ts';
import { END_SCREEN_NAMES, END_SCREENS } from './end-screens.ts';
import { MARK_FAMILY_NAMES, MARK_NAMES, MARKS } from './marks.ts';
import { toolErrorText } from './tool-errors.ts';
import { SHOW_NAMES, SHOW_PACKAGES } from './show-packages.ts';
import { CAMERA_MOVE_NAMES, CAMERA_MOVES } from './camera-moves.ts';
import { choiceFits, lonePlan, sfxTime, TRANSITION_KINDS, TRANSITION_NAMES, transitionChoices, transitionPlan, type TransitionChoice } from './transitions.ts';
import { motionSoundTimes, TRANSITION_SOUNDS } from './sound-pairs.ts';
import { KIT_WITH_TOKENS, stringToken } from './recipes.ts';
import type { SoundEntry } from '@tramme/core';

export type ShelfCategory = 'layers' | 'titles' | 'animations' | 'transitions' | 'effects' | 'colours' | 'backgrounds' | 'sounds' | 'media' | 'models' | 'mine';
/** the order the tabs come in, with their names */
export const SHELF_CATEGORIES: [ShelfCategory, string][] = [
  ['layers', m('shelf.layers')], ['titles', m('shelf.titles')], ['animations', m('shelf.animations')], ['transitions', m('shelf.transitions')],
  ['effects', m('shelf.effects')], ['colours', m('shelf.colours')], ['backgrounds', m('shelf.backgrounds')], ['sounds', m('shelf.sounds')],
  ['media', m('shelf.media')], ['models', m('shelf.models')], ['mine', m('shelf.mine')],
];

export type Shape = 'wide' | 'tall' | 'square';
export const shapeOf = (c: Pick<Composition, 'width' | 'height'>): Shape => (c.width > c.height * 1.1 ? 'wide' : c.height > c.width * 1.1 ? 'tall' : 'square');

/** what an entry does */
export type ShelfAction =
  /** a layer added (above the selection, or where it is dropped); node: the type, when the layer is a node's own example */
  | { kind: 'layer'; make: (doc: TrammeDoc, compId: string, reg: Registry) => Layer; base?: string; node?: NodeType; preset?: PresetType }
  /** effects pushed onto every selected layer, the finishing ones onto the composition */
  | { kind: 'stack'; preset: PresetType }
  /** a tool of the vocabulary run with this input; required: what the person must still give (a title's words) */
  | { kind: 'tool'; tool: string; input: Record<string, unknown>; required: string[]; sample?: Record<string, unknown> }
  /** a transition laid on the cut before the selected clip */
  | { kind: 'transition'; transition: TransitionChoice }
  /** an entrance, an exit or a loop on the selected layers (motion-tool.ts) */
  | { kind: 'motion'; role: MotionRole; motion: MotionKind }
  /** a group preset: its layers added together */
  | { kind: 'tree'; preset: PresetType }
  /** a style preset (animations, a text style, a colour) set on the selected layers */
  | { kind: 'style'; preset: PresetType }
  /** a text animation (plan I5.3) laid on the selected text layers, in place of theirs of the same role */
  | { kind: 'textAnimation'; id: string };

export interface ShelfEntry {
  id: string;
  category: ShelfCategory;
  /** the key or English text of its name, shown translated (tr) */
  title: string;
  /** a second word after the name, shown translated (an animation's role: entrance, exit, loop) */
  suffix?: string;
  /** who brought it: 'tramme' or a plugin's id (a preset's files come from its plugin) */
  from?: string;
  detail?: string;
  /** the folder it is shown in when the tab is not searched: a preset's own folder, a look's family (shown translated) */
  group?: string;
  /** its names and words, in both languages, for search */
  words: string[];
  action: ShelfAction;
  /** the shapes it is made for; none: all */
  shapes?: Shape[];
  /** a sound's length, shown on its tile */
  seconds?: number;
  /** a sound's own words (its tags), in the tile's tooltip */
  tags?: string[];
  /** a picture of it already made (a photo's, an icon's, an emoji's: plan F17), shown instead of a thumbnail drawn by the engine */
  thumb?: string;
  /** a clip's file, played on its tile while the pointer rests on it */
  preview?: string;
  /** a photo, clip, icon or emoji of the Media tab */
  media?: import('./media-shelf.ts').MediaItem;
}

export interface ShelfContext { doc: TrammeDoc; compId: string; selection: readonly string[]; time: number; reg: Registry; at?: Vec2 }

/** what an entry does on this document: its operations and what to select after, or what it still needs */
export type ShelfResult = { label: string; ops: Op[]; select?: string[] } | { needs: 'selection' | 'cut' | 'input' | 'nothing' | 'handles'; tool?: string; said?: string; missing?: number };

/** an entry's words in every language of the interface: what a search in either language finds */
export const words = (...texts: (string | undefined)[]) => [...new Set(texts.filter((x): x is string => !!x).flatMap((x) => inEveryLanguage(x)))];

/** the names of the backgrounds and the transitions (keys written whole, so the catalogs' check finds them) */
const SURFACE_NAMES: Record<SurfaceKind, string> = {
  grain: m('shelf.surface.grain'), paper: m('shelf.surface.paper'), halftone: m('shelf.surface.halftone'), gradient: m('shelf.surface.gradient'), glow: m('shelf.surface.glow'),
  ribbons: m('shelf.surface.ribbons'), grid: m('shelf.surface.grid'), bokeh: m('shelf.surface.bokeh'), caustics: m('shelf.surface.caustics'),
  mesh: m('shelf.surface.mesh'),
  aurora: m('shelf.surface.aurora'),
  waves: m('shelf.surface.waves'),
  dots: m('shelf.surface.dots'),
  contours: m('shelf.surface.contours'),
  softNoise: m('shelf.surface.softNoise'),
  shapes: m('shelf.surface.shapes'),
  cutout: m('shelf.surface.cutout'),
  confetti: m('shelf.surface.confetti'),
  rain: m('shelf.surface.rain'),
  snow: m('shelf.surface.snow'),
  bokehNight: m('shelf.surface.bokehNight'),
  stars: m('shelf.surface.stars'),
  tunnel: m('shelf.surface.tunnel'),
  retro: m('shelf.surface.retro'),
  fluid: m('shelf.surface.fluid'),
  stripes: m('shelf.surface.stripes'),
  smoke: m('shelf.surface.smoke'),
  window: m('shelf.surface.window'),
  dust: m('shelf.surface.dust'),
  scratches: m('shelf.surface.scratches'),
  filmGrain: m('shelf.surface.filmGrain'),
  flicker: m('shelf.surface.flicker'),
  glints: m('shelf.surface.glints'),
  leaks: m('shelf.surface.leaks'),
  paperOver: m('shelf.surface.paperOver'),
  haze: m('shelf.surface.haze'),
  sparks: m('shelf.surface.sparks'),
};

/** every entry of the catalogue for this registry (the editor's and the project's plugins'); sounds come apart (soundEntries) */
export function shelfEntries(reg: Registry): ShelfEntry[] {
  const out: ShelfEntry[] = [];
  const tools = new Map(reg.listTools().map(({ tool }) => [tool.name, tool]));
  for (const n of reg.listNodes()) {
    if ((n as { hidden?: boolean }).hidden) continue;
    out.push({ id: `node:${n.type}`, category: 'layers', title: n.title, detail: n.category, words: words(n.title, n.category, n.type, n.description), action: { kind: 'layer', node: n, make: (doc, compId) => newLayer(doc, compId, n) } });
  }
  for (const { preset, from } of reg.listPresets()) {
    const e = presetEntry(reg, preset, from);
    if (e) out.push(e);
  }
  // effects one by one: a stack of one
  for (const fx of reg.listEffects()) {
    // a transition goes on a cut, a reveal comes with an animation: each through its own entries
    if (isTransitionType(fx.type) || fx.type === 'fx.reveal') continue;
    out.push({ id: `effect:${fx.type}`, category: 'effects', title: fx.title, detail: fx.category, words: words(fx.title, fx.category, fx.type, fx.description), action: { kind: 'stack', preset: { name: fx.type, title: fx.title, effects: [{ type: fx.type, props: structuredClone(fx.added ?? {}) }] } } });
  }
  // the dressings and recipes the / menu offers, by kind
  const TITLES = new Set(['title', 'keyword', 'lower-third', 'end-card', 'kinetic-title', 'quote', 'logo-reveal', 'progress', 'captions']);
  const MODELS = new Set(['bar-chart', 'stat', 'list', 'timeline', 'split-screen', 'map-journey']);
  // the transition recipe (a shape that covers the frame at a cut) sits with the transitions
  const CUTS = new Set(['transition']);
  for (const [name, tool] of tools) {
    if (!TITLES.has(name) && !MODELS.has(name) && !CUTS.has(name)) continue;
    const required = ((tool.input as { required?: string[] } | undefined)?.required ?? []).filter((k) => k !== 'at');
    out.push({ id: `tool:${name}`, category: TITLES.has(name) ? 'titles' : CUTS.has(name) ? 'transitions' : 'models', title: tool.title ?? name, detail: tool.description, words: words(tool.title ?? name, tool.description, name), action: { kind: 'tool', tool: name, input: {}, required } });
  }
  // backgrounds: the surfaces, through their tool
  if (tools.has('surface')) for (const kind of Object.keys(SURFACES) as SurfaceKind[]) {
    out.push({ id: `surface:${kind}`, category: 'backgrounds', group: SURFACES[kind].under ? m('shelf.groupBackgrounds') : m('shelf.groupOverlays'), title: SURFACE_NAMES[kind], words: words(SURFACE_NAMES[kind], kind, SURFACES[kind].line), action: { kind: 'tool', tool: 'surface', input: { kind }, required: [] } });
  }
  // the style kits, through the kit tool
  if (tools.has('kit')) for (const { kit } of reg.listKits()) out.push({ id: `kit:${kit.name}`, category: 'models', title: kit.title ?? kit.name, detail: kit.description, words: words(kit.title ?? kit.name, kit.description, kit.name, m('shelf.kit')), action: { kind: 'tool', tool: 'kit', input: { kit: kit.name }, required: [] } });
  // by family (plan G3): the engine's own first, then each plugin's by its category
  for (const kind of TRANSITION_KINDS) out.push({ id: `transition:${kind}`, category: 'transitions', group: m('shelf.groupEssentialTransitions'), title: TRANSITION_NAMES[kind], words: words(TRANSITION_NAMES[kind], kind), action: { kind: 'transition', transition: kind } });
  // the transitions plugins bring (plan G1), beside the built-in ones
  for (const c of transitionChoices(reg)) {
    if (typeof c === 'string' || !reg.hasEffect(c.effect)) continue;
    const fx = reg.effect(c.effect);
    out.push({ id: `transition:${c.effect}`, category: 'transitions', group: fx.category, title: fx.title, detail: fx.description, words: words(fx.title, fx.category, fx.type, fx.description, 'transition'), action: { kind: 'transition', transition: c } });
  }
  // the title cards (plan F5): each asks its words, its thumbnail shows its sample
  // text styles (plan F4): laid on the chosen texts
  if (tools.has('text-style')) for (const s of TEXT_STYLES) out.push({ id: `text-style:${s.id}`, category: 'titles', group: m('shelf.groupTextStyles'), title: TEXT_STYLE_NAMES[s.id]?.title ?? s.title, detail: TEXT_STYLE_NAMES[s.id]?.detail ?? s.description, words: words(TEXT_STYLE_NAMES[s.id]?.title, TEXT_STYLE_NAMES[s.id]?.detail, s.title, s.id, s.font, 'style', 'text', 'texte'), action: { kind: 'tool', tool: 'text-style', input: { style: s.id }, required: [] } });
  // caption styles (plan F8): on the chosen captions layers, else on every captions layer of the film
  if (tools.has('caption-style')) for (const s of CAPTION_STYLES) out.push({ id: `caption-style:${s.id}`, category: 'titles', group: m('shelf.groupCaptionStyles'), title: CAPTION_STYLE_NAMES[s.id]?.title ?? s.title, detail: CAPTION_STYLE_NAMES[s.id]?.detail ?? s.description, words: words(CAPTION_STYLE_NAMES[s.id]?.title, CAPTION_STYLE_NAMES[s.id]?.detail, s.title, s.id, s.font, 'captions', 'subtitles', 'sous-titres'), action: { kind: 'tool', tool: 'caption-style', input: { style: s.id }, required: [] } });
  if (tools.has('title-card')) for (const card of CARDS) out.push({ id: `card:${card.id}`, category: 'titles', group: m('shelf.groupCards'), title: CARD_NAMES[card.id], detail: card.kind, words: words(CARD_NAMES[card.id], card.kind, card.id, card.title), action: { kind: 'tool', tool: 'title-card', input: { card: card.id }, required: CARD_FIELDS[card.kind], sample: CARD_SAMPLES[card.kind] } });
  // the introductions (plan F12.1): each asks its title, its thumbnail shows a sample
  if (tools.has('intro')) for (const x of INTROS) out.push({ id: `intro:${x.id}`, category: 'titles', group: m('shelf.groupIntros'), title: INTRO_NAMES[x.id], detail: `${x.duration} s`, words: words(INTRO_NAMES[x.id], x.id, 'intro', 'introduction', 'opening'), action: { kind: 'tool', tool: 'intro', input: { intro: x.id }, required: ['text'], sample: { text: 'Tramme', subtitle: 'A film in three parts', kicker: 'Episode one' } } });
  // the end screens (plan F12.2)
  if (tools.has('end-screen')) for (const x of END_SCREENS) out.push({ id: `end:${x.id}`, category: 'titles', group: m('shelf.groupEnds'), title: END_SCREEN_NAMES[x.id], words: words(END_SCREEN_NAMES[x.id], x.id, 'end screen', 'outro', 'subscribe'), action: { kind: 'tool', tool: 'end-screen', input: { screen: x.id, at: 0, duration: 5 }, required: [], sample: { subtitle: '@tramme', items: 'tramme.app\n@tramme\nnewsletter' } } });
  // animated marks (plan F7): in the Layers tab, a folder by family
  if (tools.has('mark')) for (const x of MARKS) out.push({ id: `mark:${x.id}`, category: 'layers', group: MARK_FAMILY_NAMES[x.family], title: MARK_NAMES[x.id], words: words(MARK_NAMES[x.id], MARK_FAMILY_NAMES[x.family], x.id, 'mark', 'repère', 'arrow', 'flèche'), action: { kind: 'tool', tool: 'mark', input: { mark: x.id }, required: [] } });
  // the show packages (plan F12.3)
  if (tools.has('show-package')) for (const x of SHOW_PACKAGES) out.push({ id: `show:${x.id}`, category: 'titles', group: m('shelf.groupShows'), title: SHOW_NAMES[x.id], words: words(SHOW_NAMES[x.id], x.id, 'show package', 'series', 'branding'), action: { kind: 'tool', tool: 'show-package', input: { show: x.id }, required: ['title'], sample: { title: 'Tramme', subtitle: 'Episode 1', name: 'Alex Morgan', role: 'Host', handle: '@tramme' } } });
  // the animations: each entrance, each as an exit, each loop
  if (tools.has('animate')) for (const roleOf of ['in', 'out', 'loop'] as const) for (const mo of MOTIONS) {
    if ((roleOf === 'loop') !== isLoop(mo.kind)) continue;
    out.push({ id: `motion:${roleOf}:${mo.kind}`, category: 'animations', group: MOTION_GROUPS[roleOf], title: MOTION_NAMES[mo.kind], suffix: ROLE_NAMES[roleOf], detail: mo.description, words: words(MOTION_NAMES[mo.kind], ROLE_NAMES[roleOf], mo.kind, mo.title, mo.description), action: { kind: 'motion', role: roleOf, motion: mo.kind } });
  }
  // the text animations (plan I5.3): letters, words or lines moving in turn, on text layers
  for (const x of TEXT_ANIMATIONS) { const n = TEXT_ANIMATION_NAMES[x.id] ?? { title: x.title, detail: x.description }; out.push({ id: `text-animation:${x.id}`, category: 'animations', group: TEXT_GROUPS[x.role], title: n.title, suffix: ROLE_NAMES[x.role], detail: n.detail, words: words(n.title, n.detail, ROLE_NAMES[x.role], x.id, x.title, 'text', 'letters', 'texte', 'lettres'), action: { kind: 'textAnimation', id: x.id } }); }
  // the camera moves on a shot (plan F14.1)
  if (tools.has('camera-move')) for (const mv of CAMERA_MOVES) out.push({ id: `camera:${mv}`, category: 'animations', group: m('shelf.groupCamera'), title: CAMERA_MOVE_NAMES[mv], words: words(CAMERA_MOVE_NAMES[mv], mv, 'camera', 'shot', 'zoom', 'pan'), action: { kind: 'tool', tool: 'camera-move', input: { move: mv }, required: [] } });
  return withCategory(out);
}

/** a sound's kind, shown on its tile (a kind not listed shows as it is) */
export const SOUND_KINDS: Record<string, string> = {
  impact: m('soundKinds.impact'),
  sting: m('soundKinds.sting'),
  click: m('soundKinds.click'),
  ui: m('soundKinds.ui'),
  zap: m('soundKinds.zap'),
  riser: m('soundKinds.riser'),
  chime: m('soundKinds.chime'),
  glitch: m('soundKinds.glitch'),
  foley: m('soundKinds.foley'),
  alert: m('soundKinds.alert'),
  pop: m('soundKinds.pop'),
  boom: m('soundKinds.boom'),
  fall: m('soundKinds.fall'),
  mechanical: m('soundKinds.mechanical'),
  energy: m('soundKinds.energy'),
  whoosh: m('soundKinds.whoosh'),
  ambience: m('soundKinds.ambience'),
  music: m('soundKinds.music'),
  voice: m('soundKinds.voice'),
};

/** the folders of the Animations tab: entrances, exits, loops (then the camera moves) */
const MOTION_GROUPS = { in: m('shelf.groupEntrances'), out: m('shelf.groupExits'), loop: m('shelf.groupLoops') };
/** the text animations' folders, after the others */
const TEXT_GROUPS = { in: m('shelf.groupTextIn'), out: m('shelf.groupTextOut'), loop: m('shelf.groupTextLoops') };

/** a text animation laid on the selected text layers (their type size sets its distances); none selected: nothing */
export function textAnimationOps(doc: TrammeDoc, compId: string, selection: readonly string[], id: string): Op[] {
  const c = doc.compositions[compId];
  return selection.filter((x) => c?.layers[x]?.type === 'text').map((x) => {
    const props = (c.layers[x].props ?? {}) as { animators?: TextAnimator[]; size?: unknown };
    const size = Number(staticValue(props.size)) || 72;
    const path = propPath(compId, x, 'animators');
    return { op: props.animators === undefined ? 'add' : 'replace', path, value: withTextAnimation(props.animators, id, size) } as Op;
  });
}

/** the sounds of the library (recorded, written as code, the user's), placed by the sfx tool */
export function soundEntries(sounds: SoundEntry[]): ShelfEntry[] {
  return withCategory(sounds.map((s) => ({ id: `sound:${s.id}`, category: 'sounds', title: s.title, detail: SOUND_KINDS[s.kind] ?? s.kind, words: words(s.title, s.kind, SOUND_KINDS[s.kind] ?? '', ...s.tags), seconds: s.duration, tags: s.tags, group: SOUND_KINDS[s.kind] ?? s.kind, action: { kind: 'tool', tool: 'sfx', input: { sound: s.id }, required: [] } })));
}

/** each entry found by its tab's name too ("fond", "sons") */
const withCategory = (list: ShelfEntry[]) => list.map((e) => ({ ...e, words: [...new Set([...e.words, ...inEveryLanguage(SHELF_CATEGORIES.find(([c]) => c === e.category)![1])])] }));

/** a ready-made layer at this composition's size and in its colours (plan C7, C19) */
export function presetLayerFor(doc: TrammeDoc, compId: string, reg: Registry, p: PresetType): Layer {
  const c = doc.compositions[compId];
  const layer = { ...presetLayerOf(p, c, reg), name: tr(p.title ?? p.name) } as Layer;
  if (reg.hasNode(layer.type)) { const node = reg.node(layer.type); layer.props = fitOnAdd(doc, compId, p.relative ? { ...node, sized: undefined } : node, { ...(layer.props ?? {}) }); }
  return layer;
}

/** what a recipe reads, written as its form asks (the examples its own descriptions give): a thumbnail's content */
const SAMPLES: Record<string, Record<string, unknown>> = {
  'bar-chart': { data: 'Lun: 12, Mar: 30, Mer: 22, Jeu: 38' },
  stat: { value: '42 %', label: 'Tramme' },
  timeline: { data: '2020: Tramme, 2022: Studio, 2024: Atelier' },
  'map-journey': { stops: '0.18,0.32 0.5,0.62 0.8,0.4' },
  list: { items: 'Tramme, Studio, Atelier', title: 'Tramme' },
};

/** an example input for what a tool needs (a thumbnail's title says "Tramme") */
export function sampleInput(e: ShelfEntry, sample = 'Tramme'): Record<string, unknown> {
  if (e.action.kind !== 'tool') return {};
  return { ...Object.fromEntries(e.action.required.map((k) => [k, sample])), ...SAMPLES[e.action.tool], ...e.action.sample, ...e.action.input };
}

/** what an entry does on this document, with this input for a tool (the person's words, or a sample) */
export async function shelfOps(e: ShelfEntry, ctx: ShelfContext, input: Record<string, unknown> = {}): Promise<ShelfResult> {
  const { doc, compId, selection, reg } = ctx;
  const a = e.action;
  if (a.kind === 'layer') {
    let layer = a.make(doc, compId, reg);
    if (ctx.at && layer.transform) layer = { ...layer, transform: { ...layer.transform, position: ctx.at } };
    const { id, ops } = insertOps(doc, compId, selection, reg, layer, a.base);
    return { label: tr(e.title), ops, select: [id] };
  }
  // a colour look: put on the chosen layers in full, named after itself so its amount can be changed (plan F9.3)
  if (a.kind === 'stack' && isColourLook(reg, a.preset)) {
    const ids = selection.filter((id) => doc.compositions[compId]?.layers[id]);
    return ids.length ? { label: tr(e.title), ops: putLookOps(doc, compId, ids, a.preset, 1, reg) } : { needs: 'selection' };
  }
  if (a.kind === 'stack') {
    const out = stackOps(doc, compId, selection, reg, a.preset);
    return out === 'needs-selection' ? { needs: 'selection' } : { label: tr(e.title), ops: out.ops };
  }
  if (a.kind === 'tree') {
    const { id, ops } = treeOps(doc, compId, selection, reg, a.preset);
    return { label: tr(e.title), ops, select: [id] };
  }
  if (a.kind === 'style') {
    const ops = styleOps(doc, compId, selection, reg, a.preset);
    return ops === 'needs-selection' ? { needs: 'selection' } : ops.length ? { label: tr(e.title), ops } : { needs: 'nothing' };
  }
  if (a.kind === 'textAnimation') {
    if (!selection.length) return { needs: 'selection' };
    const ops = textAnimationOps(doc, compId, selection, a.id);
    return ops.length ? { label: tr(e.title), ops } : { needs: 'nothing', said: t('shelf.needsText') };
  }
  if (a.kind === 'motion') {
    if (!selection.length) return { needs: 'selection' };
    return { label: tr(e.title), ops: animateOps(doc, compId, selection, { role: a.role, kind: a.motion }, reg) };
  }
  if (a.kind === 'transition') {
    const id = selection[0];
    if (!id) return { needs: 'selection' };
    // the morph, only between two scenes (plan G9)
    if (!choiceFits(doc, compId, id, a.transition)) return { needs: 'nothing', said: t('shelf.morphNeedsScenes') };
    const plan = transitionPlan(doc, compId, id, a.transition, 0.5, undefined, reg);
    // the files short of frames for it: what to do is asked (plan G5.3); a layer with no shot before it comes in by it alone (plan G6)
    if ('error' in plan && plan.error === 'no-cut') { const ops = lonePlan(doc, compId, id, a.transition, 'in', 0.5, reg); return ops.length ? { label: tr(e.title), ops } : { needs: 'cut' }; }
    return 'error' in plan ? { needs: 'handles', missing: plan.missing } : { label: tr(e.title), ops: plan.ops };
  }
  const full = { ...a.input, ...input };
  if (a.required.some((k) => full[k] === undefined || full[k] === '')) return { needs: 'input', tool: a.tool };
  if (!reg.hasTool(a.tool)) return { needs: 'nothing' };
  let r: unknown;
  // a recipe that needs what the project lacks (a picture for a logo, two media for a split screen) says so in its words
  try { r = await reg.tool(a.tool).tool.run(full, { doc, compId, time: ctx.time, selection: [...selection], registry: reg } as unknown as ToolContext); }
  catch (err) { return { needs: 'nothing', said: toolErrorText(err) ?? (err as Error).message }; }
  const ops = r && typeof r === 'object' && 'ops' in r ? ((r as { ops?: Op[] }).ops ?? []) : [];
  // nothing done: what the tool said about why (no captions in the film, no text chosen)
  const said = r && typeof r === 'object' && typeof (r as { text?: unknown }).text === 'string' ? (r as { text: string }).text : undefined;
  return ops.length ? { label: tr(e.title), ops } : { needs: 'nothing', ...(said ? { said } : {}) };
}

/** the sound that goes with an animation or a transition taken on this document, and the moments it lands on (plan F13.2); null for any other entry */
export function pairedSound(e: ShelfEntry, ctx: Pick<ShelfContext, 'doc' | 'compId' | 'selection'>): { sound: string; times: number[] } | null {
  const a = e.action;
  if (a.kind === 'motion') return ctx.selection.length ? motionSoundTimes(ctx.doc, ctx.compId, ctx.selection, a.role, a.motion) : null;
  // the cut is where the chosen clip starts: the transition is centred on it
  // a kit's own cut sound, when the film has one (plan F15.1)
  // at the transition's fullest: its cut, the middle of an entrance (plan G7)
  if (a.kind === 'transition') { const at = sfxTime(ctx.doc, ctx.compId, ctx.selection[0]); return at !== null ? { sound: stringToken(ctx.doc, KIT_WITH_TOKENS.cut) ?? TRANSITION_SOUNDS[typeof a.transition === 'string' ? a.transition : 'crossfade'], times: [at] } : null; }
  return null;
}

/** a colour look whose effects all act on a layer (not on the whole frame): one the person can dose */
const isColourLook = (reg: Registry, p: PresetType) => p.category === 'panel.colourLooks' && !!p.effects?.length && p.effects.every((x) => reg.hasEffect(x.type) && reg.effect(x.type).stage !== 'finish');

/** a preset's entry: its category (the person's own under My presets), its name, what it does; null when this vocabulary cannot show it */
export function presetEntry(reg: Registry, preset: PresetType, from?: string): ShelfEntry | null {
  const style = !!(preset.motion?.length || preset.music?.length || preset.text || preset.color);
  if (preset.layer ? !reg.hasNode(preset.layer.type) : !preset.effects?.length && !preset.tree && !style) return null;
  const colour = preset.category === 'panel.colourLooks';
  // the person's own presets sit together under My presets, each with its folder as its detail
  const category: ShelfCategory = preset.kept ? 'mine' : preset.layer ? (preset.layer.type.startsWith('text') ? 'titles' : 'layers') : colour || preset.color ? 'colours' : preset.motion?.length || preset.music?.length ? 'animations' : preset.text ? 'titles' : preset.tree ? 'layers' : 'effects';
  return {
    id: `preset:${preset.name}`, category, from, title: preset.title ?? preset.name, detail: preset.kept ? preset.folder ?? preset.description : preset.description, group: preset.folder, words: words(preset.title ?? preset.name, preset.description, preset.category, preset.name, preset.folder),
    action: preset.layer
      ? { kind: 'layer', base: preset.name, preset, make: (doc, compId, r) => presetLayerFor(doc, compId, r, preset) }
      : preset.tree ? { kind: 'tree', preset } : style ? { kind: 'style', preset } : { kind: 'stack', preset },
  };
}

// ── search ───────────────────────────────────────────────────
/** words that mean the same thing across the two languages and a few habits: a query word finds the others */
export const SYNONYMS: string[][] = [
  ['bounce', 'rebond', 'rebondir'], ['elastic', 'élastique', 'spring', 'ressort'], ['fade', 'fondu', 'dissolve'],
  ['slide', 'glisse', 'glissé', 'push', 'pousse'], ['zoom', 'scale', 'échelle', 'agrandir'], ['spin', 'rotation', 'tourne', 'rotate'],
  ['blur', 'flou'], ['glow', 'lueur', 'halo', 'néon', 'neon', 'bloom'], ['shadow', 'ombre'], ['outline', 'contour', 'stroke'],
  ['title', 'titre', 'heading', 'intertitre'], ['text', 'texte', 'words', 'mots', 'type', 'typo'], ['lower third', 'bandeau', 'name', 'nom', 'tiers inférieur'],
  ['background', 'fond', 'arrière-plan', 'backdrop', 'surface'], ['colour', 'color', 'couleur', 'teinte', 'grade', 'étalonnage', 'look', 'rendu'],
  ['grain', 'film', 'pellicule', 'noise', 'bruit'], ['vintage', 'rétro', 'retro', 'vhs', 'old', 'ancien'],
  ['particles', 'particules', 'sparks', 'étincelles', 'confetti', 'confettis'], ['shape', 'forme', 'rectangle', 'cercle', 'circle', 'ellipse'],
  ['polygon', 'polygone', 'hexagon', 'hexagone', 'triangle', 'octagon', 'octogone'], ['star', 'étoile', 'sparkle', 'étincelle'], ['arrow', 'flèche', 'pointer', 'pointeur'],
  ['line', 'ligne', 'trait', 'rule', 'filet'], ['ring', 'anneau', 'donut', 'beignet', 'gauge', 'jauge'], ['pie', 'camembert', 'part', 'slice'],
  ['bubble', 'bulle', 'speech', 'dialogue', 'phylactère'], ['heart', 'cœur', 'coeur', 'love', 'amour', 'like'], ['drop', 'goutte', 'water', 'eau', 'larme'], ['cross', 'croix', 'plus'],
  ['check', 'coche', 'tick', 'valider', 'done'], ['bracket', 'crochet', 'accolade', 'parenthèse'], ['wave', 'vague', 'onde', 'squiggle', 'zigzag'], ['spiral', 'spirale', 'tourbillon'],
  ['gear', 'engrenage', 'roue dentée', 'cog', 'settings', 'réglages'], ['blob', 'tache', 'organique', 'organic'],
  ['counter', 'compteur', 'countdown', 'compte à rebours', 'number', 'nombre', 'chiffre'], ['chart', 'graphique', 'diagramme', 'graph', 'bar', 'barres'],
  ['map', 'carte', 'route', 'trajet'], ['sound', 'son', 'audio', 'sfx', 'bruitage', 'effet sonore'], ['whoosh', 'swoosh', 'souffle'], ['hit', 'impact', 'choc', 'coup'],
  ['transition', 'enchaînement', 'cut', 'coupe', 'raccord'], ['quote', 'citation'], ['list', 'liste', 'bullets', 'puces'], ['logo', 'marque', 'brand'],
  ['end', 'fin', 'outro', 'generique', 'générique'], ['split', 'écran partagé', 'divisé'], ['kit', 'style', 'charte', 'thème', 'theme'],
  ['light', 'lumière', 'lights', 'flare', 'reflet'], ['paper', 'papier'], ['gradient', 'dégradé'], ['glitch', 'bug', 'parasite'], ['3d', 'relief', 'volume'],
];
export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const GROUPS = SYNONYMS.map((g) => g.map(fold));

/** the words a query word stands for: itself, and the synonyms of a group one of whose words starts with it */
function meanings(word: string): string[] {
  const w = fold(word);
  const out = new Set([w]);
  for (const g of GROUPS) if (g.some((x) => x.startsWith(w) || (w.length > 3 && w.startsWith(x)))) for (const x of g) out.add(x);
  return [...out];
}

/** words a search passes over in either language */
const SMALL = new Set(['a', 'au', 'aux', 'de', 'des', 'du', 'la', 'le', 'les', 'un', 'une', 'et', 'en', 'the', 'of', 'an', 'and', 'to', 'with', 'avec']);
/** a query cut into words, a synonym of several words kept whole ("compte a rebours") */
function queryWords(query: string): string[] {
  let q = ` ${fold(query).replace(/\s+/g, ' ').trim()} `;
  const phrases: string[] = [];
  for (const g of GROUPS) for (const x of g) if (x.includes(' ') && q.includes(` ${x} `)) { phrases.push(x); q = q.replace(` ${x} `, ' '); }
  // a word with a hyphen or an apostrophe (« hand-drawn », « l'image ») is searched as its parts, as the names are cut
  return [...phrases, ...q.split(/[^a-z0-9]+/).filter((w) => w && !SMALL.has(w))];
}

/** the entries a query finds, best first: every word of it (or a synonym) begins a word of the entry's names, words or details */
export function searchShelf<E extends Pick<ShelfEntry, 'words' | 'title' | 'detail'>>(entries: E[], query: string): E[] {
  const q = queryWords(query);
  if (!q.length) return entries;
  const scored: [E, number][] = [];
  for (const e of entries) {
    const hay = fold([...e.words, tr(e.title), e.detail ? tr(e.detail) : ''].join(' '));
    const title = fold([tr(e.title), ...inEveryLanguage(e.title)].join(' '));
    const tokens = hay.split(/[^a-z0-9]+/).filter(Boolean);
    let score = 0, all = true;
    for (const word of q) {
      const ms = meanings(word);
      const hit = (s: string) => ms.some((x) => s.split(/[^a-z0-9]+/).some((t) => t.startsWith(x)) || (x.includes(' ') && s.includes(x)));
      // the word itself as a word of the name first, then the name starting with it or a synonym, then the rest
      if (title.split(/[^a-z0-9]+/).includes(word)) score += 5; else if (hit(title)) score += 3; else if (tokens.length && hit(hay)) score += 1; else { all = false; break; }
    }
    if (all) scored.push([e, score]);
  }
  return scored.sort((a, b) => b[1] - a[1]).map(([e]) => e);
}

/** the entries for a tab, the composition's shape kept when asked */
export function shelfShown(entries: ShelfEntry[], opts: { category?: ShelfCategory | 'favourites' | 'recent'; query?: string; shape?: Shape; marks?: ShelfMarks }): ShelfEntry[] {
  const marks = opts.marks ?? shelfMarks.peek();
  let list = entries;
  if (opts.shape) list = list.filter((e) => !e.shapes || e.shapes.includes(opts.shape!));
  if (opts.query?.trim()) return searchShelf(list, opts.query);
  if (opts.category === 'favourites') return marks.favourites.flatMap((id) => list.filter((e) => e.id === id));
  if (opts.category === 'recent') return marks.recent.flatMap((id) => list.filter((e) => e.id === id));
  return opts.category ? list.filter((e) => e.category === opts.category) : list;
}

// ── favourites and recent uses, on this device ───────────────
export interface ShelfMarks { favourites: string[]; recent: string[] }
const KEY = 'tramme.shelf';
const RECENT = 12;
const read = (): ShelfMarks => {
  try { const v = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}'); return { favourites: Array.isArray(v.favourites) ? v.favourites.filter((x: unknown) => typeof x === 'string') : [], recent: Array.isArray(v.recent) ? v.recent.filter((x: unknown) => typeof x === 'string') : [] }; } catch { return { favourites: [], recent: [] }; }
};
export const shelfMarks = signal<ShelfMarks>(read());
const keep = (v: ShelfMarks) => { shelfMarks.value = v; try { globalThis.localStorage?.setItem(KEY, JSON.stringify(v)); } catch { /* private mode: kept for the page */ } };

export function toggleFavourite(id: string) {
  const v = shelfMarks.peek();
  keep({ ...v, favourites: v.favourites.includes(id) ? v.favourites.filter((x) => x !== id) : [id, ...v.favourites] });
}
export function markUsed(id: string) {
  const v = shelfMarks.peek();
  keep({ ...v, recent: [id, ...v.recent.filter((x) => x !== id)].slice(0, RECENT) });
}
