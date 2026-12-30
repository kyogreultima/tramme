// The Tramme project format, version 1. A project is a set of files:
//
//   tramme.json            manifest (this file's schema)
//   document.tramme.json   the document (schema tramme/1)
//   assets/                 files referenced by the document's assets
//   plugins/                modules listed in the document's plugins
//   scenes/<id>/             a web scene's scene.json and its local files
//   thumbnail.webp          picture for the home screen (optional)
//   .tramme/chats/         the assistant's conversations (<id>.json) and their index (index.json)
//   .tramme/chat.json      a single conversation (older projects; still read)
//   renders/                exports (never part of an archive)
//
// The same files live in storage (an R2 prefix, a folder) while working, and
// in a .tramme archive (zip) to import or export. Everything here runs in
// browsers, Node and Workers (no eval, no file system).

import { z } from 'zod';
import { DocSchema } from '@tramme/core/schema';
import { fromLaterVersion } from '@tramme/core/doc-version';
import { upgradeDoc, type TrammeDoc } from '@tramme/core/types';
import { exactRate } from '@tramme/core/rates';
import { SceneSchema } from './scene.ts';
import { ASSET_FORMATS, isAudioOrVideo } from './media-formats.ts';

export const PROJECT_FORMAT = 'tramme-project/1';
export const MANIFEST = 'tramme.json';
export const DOCUMENT = 'document.tramme.json';
export const CHAT = '.tramme/chat.json';
export const CHATS = '.tramme/chats/';
export const CHAT_INDEX = '.tramme/chats/index.json';
/** a conversation file, or the index of conversations */
export const isChatPath = (path: string) => path === CHAT || /^\.tramme\/chats\/[a-z0-9-]{1,64}\.json$/.test(path);
export const chatPath = (id: string) => `${CHATS}${id}.json`;

const legacy = (name: string) => ({ format: `${name}-project/1`, manifest: `${name}.json`, document: `document.${name}.json`, dir: `.${name}/`, archive: `.${name}` });
/** the same project format under the tool's former names (trame, before that emotion) */
export const LEGACIES = [legacy('trame'), legacy('emotion')];

/** where a file of a former-name project goes today */
export function currentPath(path: string): string {
  for (const l of LEGACIES) {
    if (path === l.manifest) return MANIFEST;
    if (path === l.document) return DOCUMENT;
    if (path.startsWith(l.dir)) return `.tramme/${path.slice(l.dir.length)}`;
  }
  return path;
}

/** a project saved under a former name: its manifest has the old file name */
export const isLegacyProject = (paths: Iterable<string>) => { const s = new Set(paths); return !s.has(MANIFEST) && LEGACIES.some((l) => s.has(l.manifest)); };

/** the manifest or the document of a former-name project, rewritten for today; other files unchanged */
export function upgradeFile(path: string, data: Uint8Array): Uint8Array {
  const p = currentPath(path);
  if (p !== MANIFEST && p !== DOCUMENT) return data;
  try {
    const j = JSON.parse(new TextDecoder().decode(data));
    if (p === MANIFEST && LEGACIES.some((l) => l.format === j.format)) j.format = PROJECT_FORMAT;
    if (p === DOCUMENT) upgradeDoc(j);
    return new TextEncoder().encode(JSON.stringify(j, null, 2) + '\n');
  } catch { return data; }
}

/** a former-name project with today's names and versions; any other project as it is */
export function migrateProject(files: Map<string, Uint8Array>): Map<string, Uint8Array> {
  if (!isLegacyProject(files.keys())) return files;
  const out = new Map<string, Uint8Array>();
  for (const [p, data] of files) out.set(currentPath(p), upgradeFile(p, data));
  return out;
}

/** the limits of how a project is filed (plan S3) */
export const FOLDER_MAX = 80, TAG_MAX = 40, TAGS_MAX = 12;
export const ManifestSchema = z.strictObject({
  format: z.literal(PROJECT_FORMAT),
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{2,63}$/, 'id: lowercase letters, digits and hyphens'),
  name: z.string().min(1).max(200),
  /** ISO dates */
  created: z.string(),
  modified: z.string(),
  /** the composition shown on the home screen */
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  duration: z.number().positive().optional(),
  thumbnail: z.string().optional(),
  app: z.string().optional(),
  /** offered on the home screen as one of the person's templates (plan S2.3) */
  template: z.boolean().optional(),
  /** how the person files it (plan S3): a folder, some tags, a favourite */
  folder: z.string().min(1).max(FOLDER_MAX).optional(),
  tags: z.array(z.string().min(1).max(TAG_MAX)).max(TAGS_MAX).optional(),
  favorite: z.boolean().optional(),
  /** in the trash since then (plan S4): out of the list, erased after TRASH_DAYS */
  trashed: z.string().optional(),
});
/** how long a project stays in the trash before it is erased (plan S4) */
export const TRASH_DAYS = 30;
/** true when a project has been in the trash long enough to be erased */
export const trashExpired = (m: { trashed?: string }, now = Date.now()) => !!m.trashed && now - Date.parse(m.trashed) >= TRASH_DAYS * 86_400_000;
/** a folder's name as the person typed it, trimmed; null when it says nothing */
export function folderName(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().replace(/\s+/g, ' ');
  return s && s.length <= FOLDER_MAX ? s : null;
}
/** tags as kept: trimmed, without doubles (whatever their case), within the limits; null when one is not a word */
export function tagList(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const out: string[] = [], seen = new Set<string>();
  for (const x of v) {
    if (typeof x !== 'string') return null;
    const s = x.trim().replace(/\s+/g, ' ');
    if (!s || s.length > TAG_MAX) return null;
    if (!seen.has(s.toLowerCase())) { seen.add(s.toLowerCase()); out.push(s); }
  }
  return out.length <= TAGS_MAX ? out : null;
}
export type Manifest = z.infer<typeof ManifestSchema>;

/** limits for one project (Cloudflare Workers accept request bodies up to 100 MB) */
export const LIMITS = {
  /** one request (Workers accept bodies up to 100 MB) */
  file: 95 * 1024 * 1024,
  /** a sound or a video, sent in parts */
  media: 4 * 1024 * 1024 * 1024,
  /** size of one part of a large file */
  part: 32 * 1024 * 1024,
  /** a .tramme archive opened in the browser or the command line */
  archive: 2 * 1024 * 1024 * 1024,
  files: 2000,
};

/** a sound or a video of the project: may exceed one request, sent in parts */
/** a sound, a video or a 3D model (.glb): sent in parts, up to the media limit */
export const isMedia = (path: string) => (/^(assets|renders)\/.+\.[^./]+$/i.test(path) && isAudioOrVideo(path)) || /^assets\/.+\.glb$/i.test(path);
/** the largest size admitted for a file at this path */
export const maxSize = (path: string) => (isMedia(path) ? LIMITS.media : LIMITS.file);

const EXT: Record<string, string[]> = {
  // the files of assets/ are the one table's (media-formats.ts)
  assets: Object.keys(ASSET_FORMATS),
  plugins: ['js', 'mjs'],
  scenes: ['html', 'css', 'js', 'mjs', 'json', 'txt', 'svg', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'woff', 'woff2', 'ttf', 'otf', 'glb', 'gltf', 'bin', 'mp4', 'webm', 'wav', 'mp3', 'ogg'],
  renders: ['mp4', 'webm', 'mov', 'gif', 'png', 'zip', 'json', 'svg', 'wav'],
  versions: ['json', 'webp'],
};

export const MIME: Record<string, string> = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8', txt: 'text/plain; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', svg: 'image/svg+xml',
  ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2', pdf: 'application/pdf',
  md: 'text/markdown; charset=utf-8', markdown: 'text/markdown; charset=utf-8', cube: 'text/plain; charset=utf-8',
  wav: 'audio/wav', mp3: 'audio/mpeg', ogg: 'audio/ogg', m4a: 'audio/mp4', flac: 'audio/flac',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', zip: 'application/zip',
  glb: 'model/gltf-binary', gltf: 'model/gltf+json',
  ...Object.fromEntries(Object.entries(ASSET_FORMATS).map(([e, f]) => [e, f.mime])),
};
export const mimeOf = (path: string) => MIME[path.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream';

/**
 * Why a path cannot be a file of a project, or null when it can. Paths are
 * relative, with '/' separators, inside one of the known places.
 */
export function pathIssue(path: string): string | null {
  if (!path || path.length > 300) return 'empty or too long path';
  if (path.startsWith('/') || path.includes('\\') || /^[a-z]+:/i.test(path)) return 'absolute path not allowed';
  const parts = path.split('/');
  if (parts.some((p) => p === '' || p === '.' || p === '..')) return 'invalid path';
  if (parts.some((p) => /[\u0000-\u001f<>:"|?*]/.test(p))) return 'forbidden character in the path';
  if (path === MANIFEST || path === DOCUMENT || isChatPath(path)) return null;
  if (/^thumbnail\.(webp|png|jpg)$/.test(path)) return null;
  if (parts[0] === 'scenes' && (parts.length < 3 || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(parts[1]))) return 'invalid scene folder';
  const ext = path.includes('.') ? path.split('.').pop()!.toLowerCase() : '';
  const allowed = EXT[parts[0]];
  if (!allowed || parts.length < 2) return 'location not allowed by the format (assets/, plugins/, scenes/, renders/)';
  return allowed.includes(ext) ? null : `extension .${ext} not allowed in ${parts[0]}/`;
}

/** a relative src of the document, as the path of a project file */
export function srcPath(src: string): string | null {
  if (/^[a-z]+:/i.test(src) || src.startsWith('/')) return null;
  const parts: string[] = [];
  for (const p of src.split('/')) {
    if (p === '' || p === '.') continue;
    if (p === '..') { if (!parts.length) return null; parts.pop(); } else parts.push(p);
  }
  return parts.join('/');
}

export interface Issue { path: string; message: string }

/** a fresh id: readable from the name, unique enough for one person's projects */
export function newId(name: string): string {
  const base = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'project';
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 6);
  return `${base.length < 3 ? 'project' : base}-${rand}`;
}

/**
 * Structure of a whole project: manifest, document schema, every asset and
 * plugin present, every path admitted, sizes. The meaning of the document
 * (node types, expressions, plugins) is checked by the editor, where they run.
 */
export function checkProject(files: Map<string, Uint8Array>): { issues: Issue[]; manifest?: Manifest; doc?: TrammeDoc } {
  const issues: Issue[] = [];
  const text = (p: string) => new TextDecoder().decode(files.get(p));
  if (files.size > LIMITS.files) issues.push({ path: '', message: `too many files (${files.size}, ${LIMITS.files} at most)` });
  for (const [p, data] of files) {
    const bad = pathIssue(p);
    if (bad) issues.push({ path: p, message: bad });
    if (data.byteLength > maxSize(p)) issues.push({ path: p, message: 'file too large' });
  }
  let manifest: Manifest | undefined;
  if (!files.has(MANIFEST)) issues.push({ path: MANIFEST, message: 'manifest missing: this is not a Tramme project' });
  else {
    try {
      const r = ManifestSchema.safeParse(JSON.parse(text(MANIFEST)));
      if (r.success) manifest = r.data;
      else issues.push(...r.error.issues.map((i) => ({ path: `${MANIFEST}/${i.path.join('/')}`, message: i.message })));
    } catch { issues.push({ path: MANIFEST, message: 'unreadable JSON' }); }
  }
  let doc: TrammeDoc | undefined;
  if (!files.has(DOCUMENT)) issues.push({ path: DOCUMENT, message: 'document missing' });
  else {
    try {
      const raw = upgradeDoc(JSON.parse(text(DOCUMENT)));
      const r = DocSchema.safeParse(raw);
      if (r.success) doc = raw as TrammeDoc;
      else issues.push(...r.error.issues.slice(0, 20).map((i) => ({ path: `${DOCUMENT}/${i.path.join('/')}`, message: i.message })));
    } catch { issues.push({ path: DOCUMENT, message: 'unreadable JSON' }); }
  }
  if (doc) {
    for (const [id, a] of Object.entries(doc.assets)) {
      const p = srcPath(a.src);
      if (p === null) issues.push({ path: `${DOCUMENT}/assets/${id}/src`, message: `path outside the project: ${a.src}` });
      else if (!files.has(p)) issues.push({ path: `${DOCUMENT}/assets/${id}/src`, message: `missing file: ${p}` });
    }
    for (const id of doc.plugins || []) if (doc.assets[id]?.type !== 'module') issues.push({ path: `${DOCUMENT}/plugins`, message: `plugin "${id}" without a module` });
  }
  const sceneRoots = new Set([...files.keys()].filter((p) => p.startsWith('scenes/')).map((p) => p.split('/').slice(0, 2).join('/')));
  for (const root of sceneRoots) {
    const manifestPath = `${root}/scene.json`;
    if (!files.has(manifestPath)) { issues.push({ path: manifestPath, message: 'scene manifest missing' }); continue; }
    try {
      const parsed = SceneSchema.safeParse(JSON.parse(text(manifestPath)));
      if (!parsed.success) {
        issues.push(...parsed.error.issues.slice(0, 20).map((i) => ({ path: `${manifestPath}/${i.path.join('/')}`, message: i.message })));
        continue;
      }
      const entryPath = `${root}/${parsed.data.entry}`;
      if (!/\.html$/i.test(parsed.data.entry) || pathIssue(entryPath)) issues.push({ path: `${manifestPath}/entry`, message: 'scene entry must be a local HTML file in this scene' });
      else if (!files.has(entryPath)) issues.push({ path: `${manifestPath}/entry`, message: `missing scene entry: ${entryPath}` });
    } catch { issues.push({ path: manifestPath, message: 'unreadable scene manifest JSON' }); }
  }
  return { issues, manifest, doc };
}

/** manifest and document of a new, empty project */
export function newProject(opts: { name: string; width: number; height: number; fps: number; duration: number; id?: string; app?: string }): { manifest: Manifest; doc: TrammeDoc } {
  const now = new Date().toISOString();
  const manifest: Manifest = {
    format: PROJECT_FORMAT, id: opts.id ?? newId(opts.name), name: opts.name, created: now, modified: now,
    width: opts.width, height: opts.height, duration: opts.duration, ...(opts.app ? { app: opts.app } : {}),
  };
  const doc: TrammeDoc = {
    schema: 'tramme/1',
    meta: { title: opts.name },
    tokens: {
      background: { type: 'color', value: '#0E0F12' },
      text: { type: 'color', value: '#F4F5F7' },
      accent: { type: 'color', value: '#2EC4B6' },
      smooth: { type: 'ease', value: [0.42, 0, 0.58, 1] },
      snappy: { type: 'ease', value: [0.16, 1, 0.3, 1] },
    },
    assets: {},
    root: 'main',
    compositions: {
      main: {
        name: opts.name, width: opts.width, height: opts.height, fps: exactRate(opts.fps), duration: opts.duration,
        background: '@background', motionBlur: { samples: 8, shutter: 0.5 }, layers: {}, order: [],
      },
    },
  };
  return { manifest, doc };
}

/** the document must parse before anything is written */
export function parseDocument(text: string): TrammeDoc {
  const raw = upgradeDoc(JSON.parse(text));
  if (fromLaterVersion(raw).length) throw new Error('invalid document: saved by a newer version of Tramme (update Tramme to write it)');
  const r = DocSchema.safeParse(raw);
  if (!r.success) throw new Error(`invalid document: ${r.error.issues[0]?.path.join('/')} ${r.error.issues[0]?.message}`);
  return raw as TrammeDoc;
}
