// My presets (plan F3.2): a layer kept as a preset of one kind (the layer, a group, its effects, its
// animations, its text style, its colour), named and filed in a folder, in this project or in the
// personal library every project reads. A preset is a small plugin made of data only: its module
// exports `meta` and `presets` as JSON and nothing else, so it can travel (a .tramme-preset file, the
// marketplace) and be read without running anything. The files it uses go in its package beside it.

import { presetFrom, presetKindsOf, pointer, type Op, type PresetKind, type PresetType, type Registry, type ToolType, type TrammeDoc } from '@tramme/core';
import { t } from './i18n/index.ts';
import { installFile, installWithFiles } from './installed.ts';

/** a name for a file, from words: lower case, digits and dashes */
export const slugOf = (words: string) => words.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'preset';

/** what a preset plugin says of itself */
export interface PresetMeta { name: string; description?: string; licence?: string; author?: string; version?: string }

const DATA_HEAD = '// presets kept with Save as preset (Tramme): data only, no code.';

/** a preset plugin's module: its card and its presets as JSON, nothing that runs */
export function presetModule(meta: PresetMeta, presets: PresetType[]): string {
  const card = { name: meta.name, version: meta.version ?? '1.0.0', api: 1, ...(meta.description ? { description: meta.description } : {}), ...(meta.licence ? { licence: meta.licence } : {}), ...(meta.author ? { author: meta.author } : {}) };
  return `${DATA_HEAD}\nexport const meta = ${JSON.stringify(card)};\nexport const presets = ${JSON.stringify(presets)};\n`;
}

/** a preset plugin's module read back as data, never run; null when it is anything but what presetModule writes */
export function readPresetModule(code: string): { meta: PresetMeta; presets: PresetType[] } | null {
  const m = /^\/\/ [^\n]*\nexport const meta = (\{[^\n]*\});\nexport const presets = (\[[^\n]*\]);\n?$/.exec(code);
  if (!m) return null;
  try {
    const meta = JSON.parse(m[1]) as PresetMeta, presets = JSON.parse(m[2]) as PresetType[];
    if (!meta || typeof meta.name !== 'string' || !Array.isArray(presets) || !presets.length || presets.some((p) => !p || typeof p.name !== 'string')) return null;
    return { meta, presets };
  } catch { return null; }
}

/** the folders the person has filed presets in */
export const foldersOf = (presets: readonly PresetType[]) => [...new Set(presets.filter((p) => p.kept && p.folder).map((p) => p.folder!))].sort((a, b) => a.localeCompare(b));

export interface PresetAsk { layer?: string; kind?: PresetKind; name?: string; folder?: string; where?: 'project' | 'library'; licence?: string }

/** what saving reads and writes: the document, the chosen layers, a project file written, a project file read */
export interface PresetEnv { doc: TrammeDoc; compId: string; selection: readonly string[]; registry: Registry; writeFile(path: string, data: string): Promise<string>; readFile?(path: string): Promise<Blob | null> }

/** keeps a layer as a preset: its file written (in the project or the library), and the operations that add a project's one to the document */
export async function savePreset(a: PresetAsk, ctx: PresetEnv): Promise<{ ops: Op[]; label: string; text: string; notice: string }> {
  const id = a.layer ?? ctx.selection[0];
  const c = ctx.doc.compositions[ctx.compId], layer = id ? c?.layers[id] : undefined;
  if (!id || !layer) throw new Error('choose the layer to keep as a preset');
  const kinds = presetKindsOf(layer, ctx.registry);
  const kind = a.kind ?? kinds[0];
  if (!kinds.includes(kind)) throw new Error(`${id} has no ${kind} to keep (it has: ${kinds.join(', ')})`);
  const title = (a.name ?? layer.name ?? id).trim() || id;
  const where = a.where ?? 'library';
  const slug = slugOf(title);
  const taken = new Set([...ctx.registry.listPresets().map((x) => x.preset.name), ...Object.keys(ctx.doc.assets).map((k) => `my-${k.replace(/^preset-/, '')}`)]);
  let name = `my-${slug}`, n = 2;
  while (taken.has(name)) name = `my-${slug}-${n++}`;
  const preset = presetFrom(kind, ctx.doc, ctx.compId, id, ctx.registry, { name, title, folder: a.folder?.trim() || undefined, licence: a.licence?.trim() || undefined });
  const file = `preset-${name.slice(3)}.js`;
  const meta: PresetMeta = { name: title, description: t('myPresets.fromLayer', { name: title }), licence: preset.licence };
  if (where === 'project') {
    // in this project its files are the project's own: the preset names them by their ids
    const { files: _files, ...here } = preset;
    const path = await ctx.writeFile(`plugins/${file}`, presetModule(meta, [here]));
    const mod = file.replace(/\.js$/, '');
    const ops: Op[] = [{ op: 'add', path: pointer('assets', mod), value: { type: 'module', src: path, name: mod } }];
    ops.push(ctx.doc.plugins ? { op: 'add', path: '/plugins/-', value: mod } : { op: 'add', path: '/plugins', value: [mod] });
    return { ops, label: t('myPresets.saved', { name: title }), text: `Preset "${title}" (${kind}) kept in this project as ${path}; it sits under My presets in the Library.`, notice: t('myPresets.savedHere', { name: title }) };
  }
  // in the library: the files it uses go in its package, beside it
  const files = new Map<string, Uint8Array>();
  for (const [asset, f] of Object.entries(preset.files ?? {})) {
    const blob = await ctx.readFile?.(ctx.doc.assets[asset].src);
    if (!blob) throw new Error(`${ctx.doc.assets[asset].src} could not be read`);
    files.set(f.path, new Uint8Array(await blob.arrayBuffer()));
  }
  const code = presetModule(meta, [preset]);
  if (files.size) await installWithFiles(file, code, files); else await installFile(file, code);
  return { ops: [], label: t('myPresets.saved', { name: title }), text: `Preset "${title}" (${kind}) kept in the personal library as ${file}${files.size ? ` with ${files.size} file(s)` : ''}; every project shows it under My presets in the Library.`, notice: t('myPresets.savedLibrary', { name: title }) };
}

type Input = PresetAsk;

const save: ToolType<Input> = {
  name: 'preset-save', title: 'Save as preset',
  description: 'keeps a layer as a preset of one kind (the layer, a group and what it holds, its effects, its animations, its text style or its colour), named and filed in a folder, in this project or in the personal library every project reads; it then sits under My presets in the Library',
  input: {
    type: 'object',
    properties: {
      layer: { type: 'string', title: 'Layer', description: 'the chosen layer by default' },
      kind: { enum: ['layer', 'group', 'effects', 'motion', 'text', 'color'], title: 'What it keeps', description: 'the layer itself (a group for a group) by default' },
      name: { type: 'string', title: 'Name', description: 'the layer\'s name by default' },
      folder: { type: 'string', title: 'Folder' },
      where: { enum: ['project', 'library'], title: 'Where', description: 'library (every project) by default' },
      licence: { type: 'string', title: 'Licence', description: 'when it is meant to be shared (CC-BY-4.0, CC0-1.0...)' },
    },
  },
  ai: { when: 'the user wants to reuse a look, a title, an animation or a colour they made in other places or films' },
  async run(a, ctx) {
    const r = await savePreset(a, ctx as unknown as PresetEnv);
    return r.ops.length ? r : { label: r.label, text: r.text, notice: r.notice };
  },
};

export const PRESET_TOOLS: ToolType[] = [save as unknown as ToolType];
