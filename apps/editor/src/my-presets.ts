// My presets (plan F3.2): a layer kept as a preset of one kind (the layer, a group, its effects, its
// animations, its text style, its colour), named and filed in a folder, in this project or in the
// personal library every project reads. A preset is a small plugin made of data only: its module
// exports `meta` and `presets` as JSON and nothing else, so it can travel (a .tramme-preset file, the
// marketplace) and be read without running anything. The files it uses go in its package beside it.

import { pointer, presetFrom, presetKindsOf, ToolError, type Op, type PresetKind, type PresetType, type Registry, type ToolType, type TrammeDoc } from '@tramme/core';
import { t } from './i18n/index.ts';
import { writePluginPackage } from '@tramme/project';
import { installed, installFile, installWithFiles, type Installed } from './installed.ts';
import { presetModule, type PresetMeta } from './preset-module.ts';

export { presetModule, readPresetModule, type PresetMeta } from './preset-module.ts';

/** a name for a file, from words: lower case, digits and dashes */
export const slugOf = (words: string) => words.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'preset';

/** the folders the person has filed presets in */
export const foldersOf = (presets: readonly PresetType[]) => [...new Set(presets.filter((p) => p.kept && p.folder).map((p) => p.folder!))].sort((a, b) => a.localeCompare(b));

export interface PresetAsk { layer?: string; kind?: PresetKind; name?: string; folder?: string; where?: 'project' | 'library'; licence?: string }

/** what saving reads and writes: the document, the chosen layers, a project file written, a project file read */
export interface PresetEnv { doc: TrammeDoc; compId: string; selection: readonly string[]; registry: Registry; writeFile(path: string, data: string): Promise<string>; readFile?(path: string): Promise<Blob | null> }

/** keeps a layer as a preset: its file written (in the project or the library), and the operations that add a project's one to the document */
export async function savePreset(a: PresetAsk, ctx: PresetEnv): Promise<{ ops: Op[]; label: string; text: string; notice: string }> {
  const id = a.layer ?? ctx.selection[0];
  const c = ctx.doc.compositions[ctx.compId], layer = id ? c?.layers[id] : undefined;
  if (!id || !layer) throw new ToolError('needs-layer', 'choose the layer to keep as a preset');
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
  ai: { when: 'the user wants to reuse a look, a title, an animation or a colour they made in other places or films', avoid: 'a preset kept for one use; a name the user would not recognise' },
  async run(a, ctx) {
    const r = await savePreset(a, ctx as unknown as PresetEnv);
    return r.ops.length ? r : { label: r.label, text: r.text, notice: r.notice };
  },
};

export const PRESET_TOOLS: ToolType[] = [save as unknown as ToolType];

// ── a preset as a file, shared, taken away (plan F3.3) ────────
/** where a preset of the Library lives: an installed plugin of the personal library, or a module of this project */
export function presetHome(from: string | undefined, doc: TrammeDoc): { library: Installed } | { project: string } | null {
  if (!from) return null;
  const lib = installed.peek().find((p) => `installed:${p.file}` === from);
  if (lib) return { library: lib };
  return doc.assets[from]?.type === 'module' ? { project: from } : null;
}

/** the ids of the document's media a preset names (a picture, a font), found in its JSON */
function namedAssets(p: PresetType, doc: TrammeDoc): string[] {
  const json = JSON.stringify({ ...p, files: undefined });
  return Object.keys(doc.assets).filter((id) => doc.assets[id].type !== 'module' && json.includes(JSON.stringify(id)));
}

/**
 * A preset as a .tramme-preset file: the package of a plugin, its module data only, the files it uses
 * beside it with their licence. One of the library is its plugin as installed; one of this project is
 * made with the project's files it names.
 */
export async function presetFile(p: PresetType, from: string | undefined, doc: TrammeDoc, read: (src: string) => Promise<Blob | null>): Promise<File> {
  const home = presetHome(from, doc);
  if (!home) throw new Error(`${p.title ?? p.name}: not one of my presets`);
  const name = `${slugOf(p.title ?? p.name)}.tramme-preset`;
  if ('library' in home) return new File([writePluginPackage({ module: home.library.code, files: home.library.files }) as Uint8Array<ArrayBuffer>], name, { type: 'application/zip' });
  const files = new Map<string, Uint8Array>(), listed: NonNullable<PresetType['files']> = {};
  for (const id of namedAssets(p, doc)) {
    const a = doc.assets[id], blob = await read(a.src);
    if (!blob) throw new Error(`${a.src} could not be read`);
    const path = `files/${id}-${(a.src.split('/').pop() ?? id).replace(/[^\w.-]+/g, '-')}`;
    files.set(path, new Uint8Array(await blob.arrayBuffer()));
    listed[id] = { path, type: a.type, ...(a.name ? { name: a.name } : {}), ...(a.licence ? { licence: a.licence } : {}) };
  }
  const module = presetModule({ name: p.title ?? p.name, licence: p.licence, author: p.author }, [{ ...p, ...(files.size ? { files: listed } : {}) }]);
  return new File([writePluginPackage({ module, files }) as Uint8Array<ArrayBuffer>], name, { type: 'application/zip' });
}

/** the operations that take a project's preset out of the document (its module and its place among the plugins) */
export function removeProjectPresetOps(doc: TrammeDoc, module: string): Op[] {
  const ops: Op[] = [{ op: 'remove', path: pointer('assets', module) }];
  const at = (doc.plugins ?? []).indexOf(module);
  if (at >= 0) ops.unshift(doc.plugins!.length === 1 ? { op: 'remove', path: '/plugins' } : { op: 'remove', path: `/plugins/${at}` });
  return ops;
}
