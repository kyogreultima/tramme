// Bringing files into storage as new projects: a .tramme archive (checked
// for structure, its code asked about, then for meaning with its plugins
// loaded), a Lottie animation, an example, a video, or the sources of a
// video to make (pictures, footage, sounds, documents, a whole folder with
// its kit). Nothing reaches storage before the checks pass.

import { type EffectType, type ModifierType, nearestRate, type NodeType, type Registry, stringifyDoc, type TrammeDoc, validate } from '@tramme/core';
import { fromLottie } from '@tramme/interop';
import { builtinRegistry } from '@tramme/nodes';
import { checkProject, codeInventory, DOCUMENT, MANIFEST, newProject, pathIssue, SceneSchema, srcPath, unpackProject, unzipFiles, type CodeInventory, type Issue, type Manifest, type PluginCode, type Scene, formatOf } from '@tramme/project';
import { probeVideo } from '@tramme/render';
import { api } from './api.ts';
import { confirmWith } from './confirm.ts';
import { browserHost, type PluginHost } from './plugins/index.ts';
import type { PluginDecl } from './plugins/protocol.ts';
import { freePath, safeName } from './files.ts';
import { contentHash } from './hash.ts';
import { BRIEF_PATH } from './brief.ts';
import { applyKit, briefOfKit, FONT_FILE, KIT_PATH, namesOf, readKit, relink, type Kit } from './kit.ts';
import { kindOf, SOURCES_DIR } from './sources.ts';
import { freshId, mediaLayer, slug } from './model.ts';
import { t } from './i18n/index.ts';
import { checkMedia, knownName } from './file-checks.ts';

export class ImportError extends Error {
  issues: Issue[];
  constructor(message: string, issues: Issue[] = []) { super(message); this.issues = issues; }
}

export type Progress = (done: number, total: number, label: string) => void;

/** asked before the code an archive carries runs; null skips the question (the shipped examples) */
export type CodeAsk = (inv: CodeInventory) => Promise<boolean>;

/** the label of each kind a plugin can declare */
export const KIND_LABEL: Record<string, () => string> = {
  nodes: () => t('importer.kindNodes'),
  effects: () => t('importer.kindEffects'),
  modifiers: () => t('importer.kindModifiers'),
  tools: () => t('importer.kindTools'),
  prompts: () => t('importer.kindPrompts'),
  checks: () => t('importer.kindChecks'),
  kits: () => t('importer.kindKits'),
  presets: () => t('importer.kindPresets'),
  tours: () => t('importer.kindTours'),
};

/** one plugin, named with what it declares it brings */
const pluginLine = (p: PluginCode) => {
  const kinds = p.kinds.map((k) => KIND_LABEL[k]?.() ?? k).join(', ');
  return `${p.path?.split('/').pop() ?? p.id}${kinds ? ` (${kinds})` : ''}`;
};

/** the import's question, as a dialog over the editor */
const askInEditor: CodeAsk = async (inv) => {
  const code = [
    inv.plugins.length ? t('importer.codePlugins', { n: inv.plugins.length, list: inv.plugins.map(pluginLine).join(', ') }) : '',
    inv.expressions ? t('importer.codeExpressions', { n: inv.expressions, address: inv.addresses[0] ?? '' }) : '',
  ].filter(Boolean).join(', ');
  return confirmWith(t('importer.codeTitle'), t('importer.codeText', { code }), t('importer.codeYes'));
};

/** the document's plugins, imported from the archive's own files */
async function registryOf(doc: TrammeDoc, files: Map<string, Uint8Array>, sandbox?: PluginHost): Promise<Registry> {
  const reg = builtinRegistry().clone();
  if (!(doc.plugins || []).length) return reg;
  // a sandbox is usable (a browser): the modules are imported there, and the
  // page's registry takes their declarations — schemas, never code
  if (sandbox || typeof Worker !== 'undefined') {
    const box = sandbox ?? browserHost('');
    const plugins = (doc.plugins || []).map((id) => {
      const path = srcPath(doc.assets[id]?.src ?? '');
      const data = path ? files.get(path) : undefined;
      if (!data) { if (!sandbox) box.dispose(); throw new ImportError(t('importer.pluginIdNotFound', { id })); }
      return { id, url: URL.createObjectURL(new Blob([data as BlobPart], { type: 'text/javascript' })) };
    });
    try {
      const decls = await box.ensure(plugins).catch((e: Error) => { throw new ImportError(e.message); });
      for (const { id } of plugins) {
        const d = decls.get(id);
        if (!d) throw new ImportError(t('importer.pluginIdNotFound', { id }));
        applyDeclarations(reg, d, id);
      }
    } finally {
      for (const p of plugins) URL.revokeObjectURL(p.url);
      if (!sandbox) box.dispose();
    }
    return reg;
  }
  throw new ImportError(t('importer.codeNeedsSandbox'));
}

/** what a plugin's declarations give the page's registry: every schema the validation reads, no function of the plugin's */
function applyDeclarations(reg: Registry, d: PluginDecl, id: string) {
  reg.use({
    nodes: d.nodes.map((n) => ({ ...n, ...(n.hasPath ? { path: () => null } : {}), render: {} }) as unknown as NodeType),
    effects: d.effects.map((e) => ({ ...e }) as unknown as EffectType),
    modifiers: d.modifiers.map((m) => ({ ...m, apply: () => {} }) as unknown as ModifierType),
  }, id);
}

/**
 * The files of an archive, checked: structure, then the meaning. The code it
 * carries (plugins, expressions) is inventoried before anything runs, and
 * nothing runs until the ask says yes. With a sandbox, the plugins are
 * imported there for the validation and the page never runs their code.
 */
export async function readArchive(data: Uint8Array, ask?: CodeAsk | null, opts?: { sandbox?: PluginHost }): Promise<{ files: Map<string, Uint8Array>; manifest: Manifest; doc: TrammeDoc }> {
  let files: Map<string, Uint8Array>;
  try { files = unpackProject(data); } catch (e) { throw new ImportError((e as Error).message); }
  for (const k of [...files.keys()]) if (k.startsWith('renders/')) files.delete(k);
  const { issues, manifest, doc } = checkProject(files);
  if (issues.length || !manifest || !doc) throw new ImportError(t('importer.thisFileIsNot'), issues);
  const inv = codeInventory(doc, files);
  if ((inv.plugins.length || inv.expressions) && ask !== null && !await (ask ?? askInEditor)(inv)) {
    throw new ImportError(t('importer.codeRefused'));
  }
  const meaning = validate(doc, await registryOf(doc, files, opts?.sandbox)).map((i) => ({ path: `${DOCUMENT}${i.path}`, message: i.message }));
  if (meaning.length) throw new ImportError(t('importer.theProjectSDocument'), meaning);
  return { files, manifest, doc };
}

/** write files into a new project, the document last (those `held` already at their size are left); the project is removed if anything fails */
async function fill(project: Manifest, files: Map<string, Uint8Array | string>, progress?: Progress, held: { path: string; size: number }[] = []): Promise<Manifest> {
  // the media alone: a small file (a conversation, a scene) is written again, its size says too little
  const there = new Map(held.filter((f) => f.path.startsWith('assets/')).map((f) => [f.path, f.size]));
  const rest = [...files.keys()].filter((p) => p !== MANIFEST && p !== DOCUMENT && there.get(p) !== files.get(p)!.length);
  const total = rest.length + 1;
  let done = 0;
  try {
    const queue = [...rest];
    const worker = async () => {
      for (let p = queue.shift(); p; p = queue.shift()) {
        const body = files.get(p)!;
        await api.writeAny(project.id, p, typeof body === 'string' ? new Blob([body]) : new Blob([body as BlobPart]));
        progress?.(++done, total, p);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    const doc = files.get(DOCUMENT)!;
    await api.write(project.id, DOCUMENT, typeof doc === 'string' ? doc : new Blob([doc as BlobPart]), { type: 'application/json' });
    progress?.(total, total, DOCUMENT);
    const thumb = rest.find((p) => /^thumbnail\.(webp|png|jpg)$/.test(p));
    return thumb ? await api.update(project.id, { thumbnail: thumb }) : project;
  } catch (e) {
    await api.remove(project.id, true).catch(() => {});
    throw e;
  }
}

/**
 * a .tramme archive as a new project (a new id unless one is reserved for bringing a local project); ask null skips the code question;
 * place 'cloud': in the account, from the desktop app (bring.ts); into: a project whose import was interrupted, taken up where it stopped
 */
export async function importArchive(file: Blob, progress?: Progress, opts?: { ask?: CodeAsk | null; place?: 'cloud'; id?: string; into?: Manifest }): Promise<Manifest> {
  const { files, manifest, doc } = await readArchive(new Uint8Array(await file.arrayBuffer()), opts?.ask);
  if (opts?.into) return fill(opts.into, files, progress, (await api.info(opts.into.id)).files);
  const root = doc.compositions[doc.root];
  const project = await api.create({ id: opts?.id, name: manifest.name, created: manifest.created, width: root?.width, height: root?.height, fps: root?.fps, duration: root?.duration, empty: true }, opts?.place);
  return fill(project, files, progress);
}

/** a Lottie animation as a new project */
export async function importLottie(file: File, progress?: Progress): Promise<Manifest> {
  let json: unknown;
  try { json = JSON.parse(await file.text()); } catch { throw new ImportError('unreadable JSON'); }
  if (!json || typeof json !== 'object' || !('layers' in json) || !('fr' in json)) throw new ImportError(t('importer.thisJsonIsNeither'));
  const { doc, files, warnings } = fromLottie(json as never);
  const issues = validate(doc, builtinRegistry());
  if (issues.length) throw new ImportError(t('importer.invalidLottieConversion'), issues);
  const name = file.name.replace(/(\.lottie)?\.json$/i, '') || 'Lottie';
  doc.meta.title = name;
  const root = doc.compositions[doc.root];
  const project = await api.create({ name, width: root.width, height: root.height, fps: root.fps, duration: root.duration, empty: true });
  const all = new Map<string, Uint8Array | string>(files.map((f) => [f.path, f.data]));
  all.set(DOCUMENT, stringifyDoc(doc));
  const done = await fill(project, all, progress);
  if (warnings.length) console.info('[tramme] import Lottie :', warnings);
  return done;
}

/** where the editor finds, on first opening, what a project was made from (a video, sources, words) */
export const startKey = (id: string) => `tramme.start.${id}`;

/** what a project was made from, read once when it first opens (start.ts) */
export interface Start { asset?: string; path?: string; name?: string; size?: number; sources?: number; kit?: boolean; prompt?: string }

/** kept for the first opening of the project; lost, the editor opens without its greeting */
function remember(id: string, start: Start) {
  try { sessionStorage.setItem(startKey(id), JSON.stringify(start)); } catch { /* the editor opens without the greeting */ }
}

/** a project's name from the words that describe it: their first line, short */
function nameOf(words: string): string {
  const line = words.split(/\n|(?<=[.!?])\s/)[0].replace(/\s+/g, ' ').trim();
  const name = line.length > 48 ? `${line.slice(0, 47).replace(/\s+\S*$/, '')}…` : line;
  return (name.charAt(0).toUpperCase() + name.slice(1)) || t('home.untitled');
}

/** a project from words alone: the format chosen, the words handed to the assistant as the project opens */
export async function createFromWords(prompt: string, format: { width: number; height: number }): Promise<Manifest> {
  const project = await api.create({ name: nameOf(prompt), ...format, fps: 30 });
  remember(project.id, { prompt });
  return project;
}

/**
 * A video as a new project: the composition takes its size, cadence and
 * length, the video sits on a layer, ready to be dressed with the assistant.
 * Progress counts bytes sent.
 */
export async function importVideo(file: File, progress?: Progress, opts: { prompt?: string } = {}): Promise<Manifest> {
  let info: Awaited<ReturnType<typeof probeVideo>>;
  try { info = await probeVideo(file); } catch (e) { throw new ImportError(`${file.name} : ${(e as Error).message}`); }
  if (!info.decodable) throw new ImportError(t('importer.nameVideoCodecNot', { name: file.name, codec: info.codec ?? t('common.unknown') }));
  if (!(info.duration > 0)) throw new ImportError(t('importer.nameUnreadableDuration', { name: file.name }));
  const even = (n: number) => Math.max(16, Math.min(8192, Math.round(n / 2) * 2));
  const width = even(info.width), height = even(info.height);
  // the video's own rate: a camera's 29.97 kept exact, not rounded to 30 (plan N3)
  const fps = Math.min(120, nearestRate(info.fps));
  const duration = Math.min(3600, Math.round(info.duration * 1000) / 1000);
  const name = file.name.replace(/\.[^.]+$/, '').trim() || t('importer.video');
  const project = await api.create({ name, width, height, fps, duration, empty: true });
  try {
    const path = `assets/video/${safeName(file.name)}`;
    await api.writeAny(project.id, path, file, (sent, total) => progress?.(sent, total, path));
    const { doc } = newProject({ name, width, height, fps, duration, id: project.id });
    const asset = safeName(name).replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'video';
    doc.assets[asset] = { type: 'video', src: path, name, hash: await contentHash(file) };
    const c = doc.compositions[doc.root];
    c.layers.video = mediaLayer(c, 'video', asset, { name, in: 0, out: duration });
    // an interlaced film (a camcorder, a broadcast) deinterlaced from the start (plan N12.2)
    if (info.interlaced) c.layers.video.effects = [{ id: 'deinterlace', type: 'fx.deinterlace', props: {} }];
    c.order = ['video'];
    const issues = validate(doc, builtinRegistry());
    if (issues.length) throw new ImportError(t('importer.invalidVideoProject'), issues);
    await api.write(project.id, DOCUMENT, stringifyDoc(doc), { type: 'application/json' });
    remember(project.id, { asset, path, name: file.name, size: file.size, ...(opts.prompt ? { prompt: opts.prompt } : {}) });
    return project;
  } catch (e) {
    await api.remove(project.id, true).catch(() => {});
    throw e;
  }
}

export const isVideoFile = (f: File) => f.type.startsWith('video/') || formatOf(f.name)?.kind === 'video';

/** a file a video can be made from: a picture, a video, a sound, a document (PDF, markdown) */
export const isSourceFile = (f: File) => kindOf(f) !== 'file';

/** a file brought in with its path in the folder chosen or dropped (its name alone when it came by itself) */
export interface Picked { file: File; path: string }

/** files chosen in a file input, with their path when a folder was chosen */
export const pickedOf = (list: FileList | File[]): Picked[] => Array.from(list).map((file) => ({ file, path: file.webkitRelativePath || file.name }));

/** what was dropped, folders walked through; hidden files (.DS_Store, .git) left out */
export async function droppedOf(dt: DataTransfer): Promise<Picked[]> {
  const entries = Array.from(dt.items ?? []).map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e);
  if (!entries.length) return pickedOf(dt.files);
  const out: Picked[] = [];
  const walk = async (entry: FileSystemEntry): Promise<void> => {
    if (entry.name.startsWith('.')) return;
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
      out.push({ file, path: entry.fullPath.replace(/^\/+/, '') });
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      // a directory is read in batches, until one comes back empty
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
        if (!batch.length) break;
        for (const e of batch) await walk(e);
      }
    }
  };
  for (const e of entries) await walk(e);
  return out;
}

/** a web scene among the files brought in: a folder that holds a scene.json, its files with their path inside it */
export interface SceneFolder { name: string; files: Picked[] }

/**
 * A web scene brought in as a .zip (plan N17.4): each zip among the picked files that holds a scene.json opened into
 * its files, as if its folder had been picked (named after the zip, its own single folder unwrapped); any other zip
 * stays as it is.
 */
export async function openSceneZips(items: Picked[]): Promise<Picked[]> {
  const out: Picked[] = [];
  for (const it of items) {
    if (!/\.zip$/i.test(it.file.name)) { out.push(it); continue; }
    let files: Map<string, Uint8Array>;
    try { files = unzipFiles(new Uint8Array(await it.file.arrayBuffer())); } catch { out.push(it); continue; }
    const paths = [...files.keys()].filter((p) => !p.split('/').some((part) => part.startsWith('.') || part === '__MACOSX'));
    if (!paths.some((p) => /(^|\/)scene\.json$/i.test(p))) { out.push(it); continue; }
    const roots = new Set(paths.map((p) => p.split('/')[0]));
    const wrapped = roots.size === 1 && paths.every((p) => p.includes('/'));
    const name = it.file.name.replace(/\.zip$/i, '');
    for (const p of paths) {
      const inner = wrapped ? p.slice(p.indexOf('/') + 1) : p;
      const file = new File([files.get(p)! as BlobPart], inner.split('/').pop()!);
      out.push({ file, path: `${name}/${inner}` });
    }
  }
  return out;
}

/** the web scene folders among picked files, and the files that belong to none */
export function sceneFoldersOf(items: Picked[]): { scenes: SceneFolder[]; rest: Picked[] } {
  // a scene inside a scene stays its own: the deepest folder holding a scene.json wins
  const dirs = items.map((it) => it.path.match(/^(.+\/)scene\.json$/i)?.[1]).filter((d): d is string => !!d).sort((a, b) => b.length - a.length);
  const scenes = new Map<string, Picked[]>(), rest: Picked[] = [];
  for (const it of items) {
    const dir = dirs.find((d) => it.path.startsWith(d));
    if (!dir) { rest.push(it); continue; }
    scenes.set(dir, [...(scenes.get(dir) ?? []), { file: it.file, path: it.path.slice(dir.length) }]);
  }
  return { scenes: [...scenes].map(([dir, files]) => ({ name: dir.slice(0, -1).split('/').pop()!, files })), rest };
}

/**
 * Writes web scene folders into a project, each under scenes/<id>/ with its own
 * paths kept: the id from the folder's name, made free beside the scenes
 * already there. A folder whose scene.json is not a scene, or whose entry is
 * missing, is refused whole; a file the format does not allow is left out.
 * `taken` holds the project's paths and learns the new ones.
 */
export async function writeSceneFolders(scenes: SceneFolder[], taken: Set<string>, write: (path: string, file: File) => Promise<unknown>): Promise<{ written: string[]; refused: string[]; skipped: string[] }> {
  const written: string[] = [], refused: string[] = [], skipped: string[] = [];
  for (const scene of scenes) {
    let manifest: Scene;
    try {
      const json = scene.files.find((f) => f.path.toLowerCase() === 'scene.json')!;
      manifest = SceneSchema.parse(JSON.parse(await json.file.text()));
    } catch { refused.push(scene.name); continue; }
    if (!scene.files.some((f) => f.path === manifest.entry)) { refused.push(scene.name); continue; }
    const base = slug(scene.name).replace(/_/g, '-').replace(/^[^a-z0-9]+/, '').slice(0, 60) || 'scene';
    let id = base;
    for (let n = 2; [...taken].some((p) => p.startsWith(`scenes/${id}/`)); n++) id = `${base}-${n}`;
    for (const f of scene.files) {
      if (f.path.split('/').some((part) => part.startsWith('.'))) continue;
      const path = `scenes/${id}/${f.path}`;
      if (pathIssue(path)) { skipped.push(`${scene.name}/${f.path}`); continue; }
      await write(path, f.file);
      taken.add(path);
    }
    written.push(`scenes/${id}`);
  }
  return { written, refused, skipped };
}

/** a project made from sources starts landscape; the assistant sets the format once it knows the video */
const SOURCES_FORMAT = { width: 1920, height: 1080, fps: 30, duration: 30 };

/** the kit among the files, when one of their JSON files is one */
async function kitAmong(items: Picked[]): Promise<{ kit: Kit; from: Picked } | null> {
  for (const it of items) {
    if (!/\.json$/i.test(it.file.name) || it.file.size > 2 * 1024 * 1024) continue;
    try {
      const kit = readKit(JSON.parse(await it.file.text()));
      if (kit) return { kit, from: it };
    } catch { /* not JSON, or not a kit */ }
  }
  return null;
}

/**
 * Sources as a new project: files or a whole folder (the one the kit prompt
 * writes, say), every file kept in assets/sources/, the pictures, videos and
 * sounds also assets of the document, so the assistant reads them all (the
 * sources tool), tells what the video should be, then makes it. A kit among
 * them (brief.json) gives the tokens, the fonts it names and the brief.
 * Progress counts bytes sent.
 */
export async function importSources(items: Picked[], progress?: Progress, opts: { prompt?: string; format?: { width: number; height: number } } = {}): Promise<Manifest> {
  // web scene folders come in as scenes (scenes/<id>/), the rest as sources
  const { scenes, rest: named } = sceneFoldersOf(items.filter((it) => !it.path.split('/').some((part) => part.startsWith('.'))));
  // a file whose name says nothing: read by its first bytes (plan N1)
  const visible = await Promise.all(named.map(async (it) => ({ ...it, file: await knownName(it.file) })));
  const found = await kitAmong(visible);
  const fonts = new Set(found?.kit.fonts.map((f) => f.file?.split('/').pop()?.toLowerCase()).filter(Boolean));
  const usable = visible.filter((it) => isSourceFile(it.file) || (FONT_FILE.test(it.file.name) && fonts.has(it.file.name.toLowerCase())));
  if (!usable.length && !scenes.length) throw new ImportError(t('importer.noSources'));
  for (const it of usable) {
    const bad = pathIssue(`${SOURCES_DIR}${safeName(it.file.name)}`);
    if (bad) throw new ImportError(`${it.file.name} : ${bad}`);
    // a video or a sound this browser cannot decode: said before anything is made (plan C17)
    const kind = kindOf(it.file);
    if (kind === 'video' || kind === 'audio') {
      const verdict = await checkMedia(it.file, kind);
      if (verdict && 'refuse' in verdict) throw new ImportError(verdict.refuse);
    }
  }
  // named by the kit, otherwise after the first document, otherwise after the first file or scene
  const lead = (usable.find((it) => kindOf(it.file) === 'document') ?? usable[0])?.file;
  const name = found?.kit.name ?? ((lead?.name ?? scenes[0].name).replace(/\.[^.]+$/, '').trim() || t('importer.sources'));
  const format = { ...SOURCES_FORMAT, ...opts.format };
  const project = await api.create({ name, ...format, empty: true });
  try {
    const { doc } = newProject({ name, ...format, id: project.id });
    const taken = new Set<string>(), total = usable.reduce((n, it) => n + it.file.size, 0);
    /** the folder's paths, to the project's: the kit's paths are rewritten with it */
    const moved = new Map<string, string>();
    // the same file twice in the folder (a copy under another name): one file, one asset
    const byHash = new Map<string, string>();
    let sent = 0;
    for (const { file, path: from } of usable) {
      const hash = await contentHash(file), same = byHash.get(hash);
      if (same) {
        sent += file.size;
        progress?.(sent, total, same);
        for (const n of namesOf(from)) if (!moved.has(n)) moved.set(n, same);
        continue;
      }
      const path = freePath(taken, `${SOURCES_DIR}${safeName(file.name)}`);
      byHash.set(hash, path);
      taken.add(path);
      await api.writeAny(project.id, path, file, (done) => progress?.(sent + done, total, path));
      sent += file.size;
      for (const n of namesOf(from)) if (!moved.has(n)) moved.set(n, path);
      const kind = kindOf(file), base = file.name.replace(/\.[^.]+$/, '');
      if (kind === 'image' || kind === 'video' || kind === 'audio' || kind === 'model') doc.assets[freshId(doc.assets, slug(base).slice(0, 40) || kind)] = { type: kind, src: path, name: base, hash };
    }
    await writeSceneFolders(scenes, taken, (path, file) => api.writeAny(project.id, path, file));
    if (found) {
      applyKit(doc, found.kit, moved);
      // the kit whole, for the assistant; the brief it gives, that the assistant follows from the first message
      await api.write(project.id, KIT_PATH, JSON.stringify(relink(found.kit.raw, moved), null, 1), { type: 'application/json' });
      await api.write(project.id, BRIEF_PATH, JSON.stringify(briefOfKit(doc, found.kit, moved), null, 1), { type: 'application/json' });
      doc.assets.brief = { type: 'json', src: BRIEF_PATH };
    }
    const issues = validate(doc, builtinRegistry());
    if (issues.length) throw new ImportError(t('importer.invalidSourcesProject'), issues);
    await api.write(project.id, DOCUMENT, stringifyDoc(doc), { type: 'application/json' });
    remember(project.id, { sources: usable.length, kit: !!found, ...(opts.prompt ? { prompt: opts.prompt } : {}) });
    return project;
  } catch (e) {
    await api.remove(project.id, true).catch(() => {});
    throw e;
  }
}

/** a file dropped or chosen on the home screen */
export function importFile(file: File, progress?: Progress): Promise<Manifest> {
  // .trame, .emotion: an archive saved under a former name of the tool, converted on import
  if (/\.(tramme|trame|emotion|zip)$/i.test(file.name)) return importArchive(file, progress);
  if (/\.json$/i.test(file.name)) return importLottie(file, progress);
  if (isVideoFile(file)) return importVideo(file, progress);
  return Promise.reject(new ImportError(t('importer.nameATrammeProject', { name: file.name })));
}

