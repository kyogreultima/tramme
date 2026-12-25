// What makes a preset fit to be delivered (plan F16): checked when Tramme is built (every preset of the editor
// and of the packs, by test) and before a plugin goes to the marketplace. A preset is refused when it names a
// type the engine does not know, a setting its type does not have or a value out of its bounds, when it does
// nothing on the sample film its thumbnail is drawn from, when an effect sits where it does not belong (a
// finishing pass, which runs on the whole frame, laid on a layer: plan A14), when a file it uses is not
// carried with its licence, or, where its texts are asked for in both languages, when one has no French.

import { MOTIONS, validate, type Layer, type PresetType, type PropSchema, type Registry, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { presetEntry } from './shelf.ts';
import { declarationsModule } from './plugins/sandbox-draw.ts';
import type { PluginDecl } from './plugins/protocol.ts';
import { thumbFilm } from './shelf-thumbs.ts';

export interface PresetCheckOptions {
  /** the French of a text; when given, a preset's title, description and folder must each have one */
  french?: (text: string) => string | undefined;
}

export interface PresetProblem { preset: string; problem: string }

/** the tokens every new project has: a preset may name them (the sample film carries none) */
const PROJECT_TOKENS = new Set(Object.keys(newProject({ name: 'p', width: 1920, height: 1080, fps: 30, duration: 5 }).doc.tokens));
const MOTION_KINDS = new Set<string>(MOTIONS.map((x) => x.kind));
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** the plain values a setting takes: its value, or each of its keyframes' */
function values(v: unknown): unknown[] {
  if (isObj(v) && Array.isArray(v.$k)) return (v.$k as { v: unknown }[]).map((k) => k?.v);
  if (isObj(v) && '$v' in v) return [v.$v];
  return [v];
}

/** the numbers of a value a bound applies to: a number, or each number of a pair */
const numbers = (v: unknown): number[] => (typeof v === 'number' ? [v] : Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : []);

/** settings a type does not have, and numbers out of its bounds */
function settingProblems(props: Record<string, unknown> | undefined, schema: PropSchema, where: string, bounds: boolean): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(props ?? {})) {
    const def = schema[k];
    if (!def) { out.push(`${where}: unknown setting "${k}"`); continue; }
    if (!bounds || def.type !== 'number' && def.type !== 'vec2') continue;
    for (const n of values(v).flatMap(numbers)) {
      if (def.min !== undefined && n < def.min) out.push(`${where}: ${k} = ${n} is below its least value ${def.min}`);
      if (def.max !== undefined && n > def.max) out.push(`${where}: ${k} = ${n} is above its greatest value ${def.max}`);
    }
  }
  return out;
}

/** a layer of the preset: its type, its settings, its effects (each known, each a layer's), the files it names */
function layerProblems(l: Layer | Omit<Layer, 'children'>, reg: Registry, where: string, files: Set<string>, bounds: boolean): string[] {
  const out: string[] = [];
  if (!reg.hasNode(l.type)) return [`${where}: unknown type "${l.type}"`];
  const schema = reg.node(l.type).props;
  out.push(...settingProblems(l.props as Record<string, unknown>, schema, `${where} (${l.type})`, bounds));
  for (const [k, def] of Object.entries(schema)) {
    if (def.type !== 'asset' && def.type !== 'assets') continue;
    for (const id of values((l.props as Record<string, unknown> | undefined)?.[k]).flatMap((v) => (Array.isArray(v) ? v : [v]))) {
      if (typeof id === 'string' && !files.has(id)) out.push(`${where}: ${k} uses the file "${id}", which the preset does not carry`);
    }
  }
  for (const fx of l.effects ?? []) {
    if (!reg.hasEffect(fx.type)) { out.push(`${where}: unknown effect "${fx.type}"`); continue; }
    const e = reg.effect(fx.type);
    if (e.stage === 'finish') out.push(`${where}: ${fx.type} runs on the whole frame, it does not go on a layer`);
    out.push(...settingProblems(fx.props as Record<string, unknown>, e.props, `${where}, ${fx.type}`, bounds));
  }
  return out;
}

/** what keeps one preset from being delivered (none: it may be) */
export async function presetProblems(p: PresetType, reg: Registry, opts: PresetCheckOptions = {}): Promise<string[]> {
  const out: string[] = [];
  const files = new Set(Object.keys(p.files ?? {}));
  // a relative preset's lengths are shares of the composition: their bounds are checked once in pixels, on the film
  const bounds = !p.relative;
  if (p.layer) out.push(...layerProblems(p.layer, reg, 'layer', files, bounds));
  if (p.tree) {
    if (!p.tree.layers[p.tree.root]) out.push(`tree: its root "${p.tree.root}" is not among its layers`);
    for (const [id, l] of Object.entries(p.tree.layers)) out.push(...layerProblems(l, reg, `layer ${id}`, files, bounds));
  }
  for (const fx of p.effects ?? []) {
    if (!reg.hasEffect(fx.type)) { out.push(`unknown effect "${fx.type}"`); continue; }
    out.push(...settingProblems(fx.props, reg.effect(fx.type).props, fx.type, true));
  }
  for (const mo of p.motion ?? []) if (!MOTION_KINDS.has(mo.kind)) out.push(`unknown animation "${mo.kind}"`);
  for (const mu of p.music ?? []) {
    if (mu.effect) { if (!reg.hasEffect(mu.effect.type)) out.push(`music: unknown effect "${mu.effect.type}"`); else if (!reg.effect(mu.effect.type).props[mu.prop]) out.push(`music: ${mu.effect.type} has no setting "${mu.prop}"`); }
    else if (!['scale', 'rotation', 'opacity', 'position'].includes(mu.prop)) out.push(`music: "${mu.prop}" is not a transform property`);
    if (reg.hasModifier('react')) out.push(...settingProblems(mu.react, reg.modifier('react').params, 'react', true));
  }
  if (p.text) {
    const known = new Set(reg.listNodes().flatMap((n) => Object.keys(n.props)));
    for (const k of Object.keys(p.text)) if (!known.has(k)) out.push(`text style: unknown setting "${k}"`);
  }
  // the files it carries, each with its licence
  for (const [id, f] of Object.entries(p.files ?? {})) {
    if (!f || typeof f.path !== 'string' || !f.path) out.push(`file "${id}": no path`);
    if (!f?.licence?.trim()) out.push(`file "${id}": no licence`);
  }
  // its texts in French, where both languages are asked for
  if (opts.french) for (const [what, text] of [['title', p.title ?? p.name], ['description', p.description], ['folder', p.folder]] as const) {
    if (text && !opts.french(text)?.trim()) out.push(`its ${what} "${text}" has no French`);
  }
  if (out.length) return out;
  // its thumbnail: what it does on the sample film, a valid document whose numbers keep within their bounds
  const entry = presetEntry(reg, p);
  const film = entry && await thumbFilm(entry, reg).catch((e: Error) => { out.push(`its thumbnail cannot be drawn: ${e.message}`); return null; });
  if (out.length) return out;
  if (!film) return ['it does nothing on the sample film: no thumbnail'];
  out.push(...filmProblems(film.doc, reg, files));
  return out;
}

/** a film the preset made: valid (its files aside, which come with it) and within the bounds of every setting */
function filmProblems(doc: TrammeDoc, reg: Registry, files: Set<string>): string[] {
  const carried = (message: string) => {
    const asset = /unknown asset "([^"]+)"/.exec(message), token = /unknown token @(\S+)/.exec(message);
    return (!!asset && files.has(asset[1])) || (!!token && PROJECT_TOKENS.has(token[1]));
  };
  const out = validate(doc, reg).filter((i) => !carried(i.message)).map((i) => `on the sample film, ${i.path}: ${i.message}`);
  for (const c of Object.values(doc.compositions)) for (const [id, l] of Object.entries(c.layers)) {
    if (reg.hasNode(l.type)) out.push(...settingProblems(l.props as Record<string, unknown>, reg.node(l.type).props, `on the sample film, ${id}`, true).filter((x) => !x.includes('unknown setting')));
    for (const fx of l.effects ?? []) if (reg.hasEffect(fx.type)) out.push(...settingProblems(fx.props as Record<string, unknown>, reg.effect(fx.type).props, `on the sample film, ${id}, ${fx.type}`, true).filter((x) => !x.includes('unknown setting')));
  }
  return out;
}

/** every problem of a list of presets, each named */
export async function checkPresets(presets: readonly PresetType[], reg: Registry, opts: PresetCheckOptions = {}): Promise<PresetProblem[]> {
  const out: PresetProblem[] = [];
  for (const p of presets) for (const problem of await presetProblems(p, reg, opts)) out.push({ preset: p.name, problem });
  return out;
}

/**
 * the presets a plugin brings, checked before it goes to the marketplace: on the vocabulary it is used with (the
 * editor's and what is installed) plus what it declares itself. Its texts are its author's words, in the language
 * they wrote them: only the editor's and the packs' must carry their French.
 */
export async function pluginPresetProblems(decl: PluginDecl, base: Registry): Promise<PresetProblem[]> {
  if (!decl.presets?.length) return [];
  const own = declarationsModule(decl, decl.id);
  const reg = base.clone().use({
    ...(decl.meta ? { meta: decl.meta } : {}),
    nodes: (own.nodes ?? []).filter((n) => !base.hasNode(n.type)),
    effects: (own.effects ?? []).filter((e) => !base.hasEffect(e.type)),
    presets: decl.presets,
  }, decl.id);
  return checkPresets(decl.presets, reg);
}
