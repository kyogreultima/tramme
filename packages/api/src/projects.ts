// Projects in a bucket (R2 on the Worker, IndexedDB in the browser): every
// file of project <id> lives at projects/<id>/<path>. The manifest is kept by
// the server (dates, size of the main composition); the editor writes the
// document and the other files.

import { deflateSync, Zip, ZipPassThrough } from 'fflate';
import { folderName, FOLDER_MAX, trashExpired, tagList, TAG_MAX, TAGS_MAX, formatOf, isMedia, upgradeFile, currentPath, LEGACIES, DOCUMENT, isChatPath, LIMITS, MANIFEST, ManifestSchema, mimeOf, newId, newProject, parseDocument, pathIssue, type Manifest } from '@tramme/project';
import type { Bucket, StoredBody, StoredObject } from './bucket.ts';
import { HttpError, json, readJson } from './http.ts';

const ID = /^[a-z0-9][a-z0-9-]{2,63}$/;
const key = (id: string, path = '') => `projects/${id}/${path}`;

function checkId(id: string) {
  if (!ID.test(id)) throw new HttpError(400, 'invalid project id');
}

async function allKeys(bucket: Bucket, prefix: string): Promise<StoredObject[]> {
  const out: StoredObject[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix, cursor });
    out.push(...page.objects);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return out;
}

/**
 * A project stored under a former name of the tool (trame.json, document.trame.json,
 * .trame/; or emotion): its files take today's names, its manifest and document today's versions.
 * Done once, the first time it is read. False when there is nothing to convert.
 */
async function migrateStored(bucket: Bucket, id: string): Promise<boolean> {
  let found = false;
  for (const l of LEGACIES) if (await bucket.head(key(id, l.manifest))) { found = true; break; }
  if (!found) return false;
  for (const o of await allKeys(bucket, key(id))) {
    const path = o.key.slice(key(id).length), next = currentPath(path);
    if (next === path) continue;
    const obj = await bucket.get(o.key);
    if (!obj) continue;
    const data = upgradeFile(path, new Uint8Array(await obj.arrayBuffer()));
    await bucket.put(key(id, next), data, { httpMetadata: { contentType: mimeOf(next) } });
    await bucket.delete(o.key);
  }
  return true;
}

export async function readManifest(bucket: Bucket, id: string): Promise<Manifest> {
  checkId(id);
  let obj = await bucket.get(key(id, MANIFEST));
  if (!obj && (await migrateStored(bucket, id))) obj = await bucket.get(key(id, MANIFEST));
  if (!obj) throw new HttpError(404, 'project not found');
  const r = ManifestSchema.safeParse(await obj.json());
  if (!r.success) throw new HttpError(500, 'unreadable project manifest');
  return r.data;
}

async function writeManifest(bucket: Bucket, m: Manifest) {
  await bucket.put(key(m.id, MANIFEST), JSON.stringify(m, null, 2) + '\n', { httpMetadata: { contentType: mimeOf(MANIFEST) } });
  return m;
}

async function freeId(bucket: Bucket, name: string): Promise<string> {
  for (;;) {
    const id = newId(name);
    if (!(await bucket.head(key(id, MANIFEST)))) return id;
  }
}

// ── projects ─────────────────────────────────────────────────

/**
 * The projects, most recent first: those in use, or with `trash` those in the trash, the latest put there first.
 * A project in the trash for more than TRASH_DAYS is erased on the way (plan S4).
 */
export async function listProjects(bucket: Bucket, opts: { trash?: boolean } = {}) {
  const ids: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: 'projects/', delimiter: '/', cursor });
    ids.push(...page.delimitedPrefixes.map((p) => p.slice('projects/'.length, -1)));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  const all = (await Promise.all(ids.filter((id) => ID.test(id)).map((id) => readManifest(bucket, id).catch(() => null)))).filter((m): m is Manifest => !!m);
  const now = Date.now();
  for (const m of all.filter((x) => trashExpired(x, now))) await erase(bucket, m.id);
  if (opts.trash) return all.filter((m) => m.trashed && !trashExpired(m, now)).sort((a, b) => b.trashed!.localeCompare(a.trashed!));
  return all.filter((m) => !m.trashed).sort((a, b) => b.modified.localeCompare(a.modified));
}

/** every file of a project gone: how many, and the room they took */
async function erase(bucket: Bucket, id: string) {
  const objects = await allKeys(bucket, key(id)), keys = objects.map((o) => o.key);
  for (let i = 0; i < keys.length; i += 1000) await bucket.delete(keys.slice(i, i + 1000));
  return { files: keys.length, bytes: objects.reduce((a, o) => a + (o.size ?? 0), 0) };
}

interface CreateBody { id?: string; name?: string; width?: number; height?: number; fps?: number; duration?: number; created?: string; empty?: boolean }

/**
 * A new project. With `empty`, only the manifest is written: the editor then
 * sends the files of an imported archive, the document last.
 */
export async function createProject(bucket: Bucket, req: Request) {
  const b = await readJson<CreateBody>(req);
  const name = (b.name ?? '').trim();
  if (!name || name.length > 200) throw new HttpError(400, 'project name required (200 characters at most)');
  const int = (v: unknown, d: number, max: number) => (Number.isInteger(v) && (v as number) > 0 && (v as number) <= max ? (v as number) : d);
  const width = int(b.width, 1920, 8192), height = int(b.height, 1080, 8192), fps = typeof b.fps === 'number' && b.fps > 0 && b.fps <= 240 ? b.fps : 30;
  const duration = typeof b.duration === 'number' && b.duration > 0 && b.duration <= 3600 ? b.duration : 5;
  if (b.id !== undefined) {
    checkId(b.id);
    if (!b.empty) throw new HttpError(400, 'a requested project id is only for an empty import');
  }
  const { manifest, doc } = newProject({ name, width, height, fps, duration, id: b.id ?? await freeId(bucket, name), app: 'tramme' });
  if (b.created && !Number.isNaN(Date.parse(b.created))) manifest.created = b.created;
  if (b.id !== undefined) {
    const claimed = await bucket.put(key(manifest.id, MANIFEST), JSON.stringify(manifest, null, 2) + '\n', {
      httpMetadata: { contentType: mimeOf(MANIFEST) }, onlyIf: new Headers({ 'if-none-match': '*' }),
    });
    if (!claimed) throw new HttpError(409, 'project already exists');
    return json(manifest, 201);
  }
  if (!b.empty) await bucket.put(key(manifest.id, DOCUMENT), JSON.stringify(doc, null, 2) + '\n', { httpMetadata: { contentType: mimeOf(DOCUMENT) } });
  await writeManifest(bucket, manifest);
  return json(manifest, 201);
}

export async function projectInfo(bucket: Bucket, id: string) {
  const manifest = await readManifest(bucket, id);
  const files = (await allKeys(bucket, key(id))).map((o) => ({ path: o.key.slice(key(id).length), size: o.size, etag: o.httpEtag, modified: o.uploaded.toISOString() }));
  return json({ manifest, files });
}

export async function updateProject(bucket: Bucket, id: string, req: Request) {
  const m = await readManifest(bucket, id);
  const b = await readJson<{ name?: string; thumbnail?: string | null; template?: boolean; folder?: string | null; tags?: string[]; favorite?: boolean }>(req);
  if (b.name !== undefined) {
    const name = String(b.name).trim();
    if (!name || name.length > 200) throw new HttpError(400, 'invalid name');
    m.name = name;
  }
  if (b.thumbnail === null) delete m.thumbnail;
  else if (b.thumbnail !== undefined) {
    if (!/^thumbnail\.(webp|png|jpg)$/.test(b.thumbnail)) throw new HttpError(400, 'thumbnail: thumbnail.webp, .png or .jpg');
    m.thumbnail = b.thumbnail;
  }
  // one of the person's templates, or no longer (plan S2.3)
  if (b.template === true) m.template = true;
  else if (b.template === false) delete m.template;
  else if (b.template !== undefined) throw new HttpError(400, 'template: true or false');
  // how the person files it (plan S3): a folder (null or empty: none), tags (empty: none), a favourite
  if (b.folder === null || b.folder === '') delete m.folder;
  else if (b.folder !== undefined) {
    const f = folderName(b.folder);
    if (!f) throw new HttpError(400, `folder: a name of 1 to ${FOLDER_MAX} characters`);
    m.folder = f;
  }
  if (b.tags !== undefined) {
    const tags = tagList(b.tags);
    if (!tags) throw new HttpError(400, `tags: up to ${TAGS_MAX} words of 1 to ${TAG_MAX} characters`);
    if (tags.length) m.tags = tags; else delete m.tags;
  }
  if (b.favorite === true) m.favorite = true;
  else if (b.favorite === false) delete m.favorite;
  else if (b.favorite !== undefined) throw new HttpError(400, 'favorite: true or false');
  m.modified = new Date().toISOString();
  return json(await writeManifest(bucket, m));
}

/** a project put in the trash (plan S4), or with `forever` erased with all its files */
export async function deleteProject(bucket: Bucket, id: string, forever = false) {
  const m = await readManifest(bucket, id);
  if (forever) return json({ deleted: id, ...(await erase(bucket, id)) });
  if (!m.trashed) { m.trashed = new Date().toISOString(); await writeManifest(bucket, m); }
  return json({ trashed: id, at: m.trashed });
}

/** a project out of the trash, back in the list as it was */
export async function restoreProject(bucket: Bucket, id: string) {
  const m = await readManifest(bucket, id);
  if (!m.trashed) throw new HttpError(409, 'this project is not in the trash');
  delete m.trashed;
  return json(await writeManifest(bucket, m));
}

/** every project of the trash erased: how many, and the room freed */
export async function emptyTrash(bucket: Bucket) {
  let deleted = 0, files = 0, bytes = 0;
  for (const m of await listProjects(bucket, { trash: true })) {
    const r = await erase(bucket, m.id);
    deleted++; files += r.files; bytes += r.bytes;
  }
  return json({ deleted, files, bytes });
}

export async function duplicateProject(bucket: Bucket, id: string, req: Request) {
  const src = await readManifest(bucket, id);
  const b = await readJson<{ name?: string }>(req).catch(() => ({}) as { name?: string });
  const name = (b.name ?? `${src.name} (copy)`).trim().slice(0, 200);
  const now = new Date().toISOString();
  // a copy is a project of its own: a template's copy is not a template (plan S2.3), nor a favourite, nor in the trash; it stays in its folder, with its tags
  const { template: _template, favorite: _favorite, trashed: _trashed, ...kept } = src;
  const m: Manifest = { ...kept, id: await freeId(bucket, name), name, created: now, modified: now };
  for (const o of await allKeys(bucket, key(id))) {
    const path = o.key.slice(key(id).length);
    if (path === MANIFEST || path.startsWith('renders/') || isChatPath(path)) continue;
    const obj = await bucket.get(o.key);
    if (obj) await bucket.put(key(m.id, path), await obj.arrayBuffer(), { httpMetadata: obj.httpMetadata });
  }
  return json(await writeManifest(bucket, m), 201);
}

/**
 * A file of the archive compressed in one piece (deflateSync), the archive still
 * streaming file by file. fflate's streaming deflate (ZipDeflate, 0.8.3) writes
 * matches further back than its window on some files (a TrueType font, level 6
 * and 9): the archive could not be opened again ("invalid distance"), the export
 * in the cloud failed. Each file is pushed whole, in one final chunk.
 */
export class ZipWholeDeflate extends ZipPassThrough {
  constructor(filename: string) {
    super(filename);
    this.compression = 8;
  }
  override process(chunk: Uint8Array, final: boolean): void {
    if (!final) throw new Error('ZipWholeDeflate takes a file in one chunk');
    this.ondata(null, deflateSync(chunk, { level: 6 }), true);
  }
}

/** the project as a .tramme archive, zipped while it streams out */
export async function exportProject(bucket: Bucket, id: string) {
  const m = await readManifest(bucket, id);
  const objects = (await allKeys(bucket, key(id))).filter((o) => !o.key.slice(key(id).length).startsWith('renders/'));
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  (async () => {
    let queue: Uint8Array[] = [];
    let failed: unknown = null;
    const zip = new Zip((err, chunk) => { if (err) failed = err; else queue.push(chunk); });
    const flush = async () => { const q = queue; queue = []; for (const c of q) await writer.write(c); };
    try {
      for (const o of objects) {
        const path = o.key.slice(key(id).length);
        const obj = await bucket.get(o.key);
        if (!obj) continue;
        // media are already compressed: stored as they are, and streamed piece by piece, so a
        // video larger than the Worker's memory (128 MB) never has to be held whole
        if (formatOf(path)?.packed) {
          const file = new ZipPassThrough(path);
          zip.add(file);
          const reader = (obj.body as ReadableStream<Uint8Array>).getReader();
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            file.push(value, false);
            if (failed) throw failed;
            await flush();
          }
          file.push(new Uint8Array(0), true);
        } else {
          const file = new ZipWholeDeflate(path);
          zip.add(file);
          file.push(new Uint8Array(await obj.arrayBuffer()), true);
        }
        if (failed) throw failed;
        await flush();
      }
      zip.end();
      await flush();
      await writer.close();
    } catch (e) {
      await writer.abort(e);
    }
  })();
  const file = `${m.name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')}.tramme`;
  return new Response(readable, {
    headers: {
      'content-type': 'application/zip',
      'content-disposition': `attachment; filename="${file.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(file)}`,
      'cache-control': 'no-store',
    },
  });
}

// ── files ────────────────────────────────────────────────────

function checkPath(path: string) {
  const bad = pathIssue(path);
  if (bad) throw new HttpError(400, `${path} : ${bad}`);
}

export async function getFile(bucket: Bucket, id: string, path: string, req: Request) {
  checkId(id);
  checkPath(path);
  const obj = await bucket.get(key(id, path), { range: req.headers, onlyIf: req.headers });
  if (!obj) throw new HttpError(404, `file not found: ${path}`);
  const headers = new Headers({
    'content-type': mimeOf(path),
    etag: obj.httpEtag,
    // an address that names its version (?v=, the home page's thumbnails) is kept by the browser: a new version is a new address
    'cache-control': new URL(req.url).searchParams.has('v') ? 'private, max-age=31536000, immutable' : 'no-cache',
    'accept-ranges': 'bytes',
    'x-content-type-options': 'nosniff',
    // a file opened on its own (an SVG, a page) runs nothing
    'content-security-policy': "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; font-src 'self' data:; sandbox",
  });
  if (!('body' in obj)) return new Response(null, { status: req.headers.has('if-none-match') ? 304 : 412, headers });
  const body = obj as StoredBody;
  if (req.headers.has('range') && body.range) {
    const r = body.range as { offset?: number; length?: number; suffix?: number };
    const start = r.suffix !== undefined ? body.size - r.suffix : r.offset ?? 0;
    const length = r.suffix !== undefined ? r.suffix : r.length ?? body.size - start;
    headers.set('content-range', `bytes ${start}-${start + length - 1}/${body.size}`);
    headers.set('content-length', String(length));
    return new Response(body.body, { status: 206, headers });
  }
  headers.set('content-length', String(body.size));
  return new Response(body.body, { headers });
}

export async function putFile(bucket: Bucket, id: string, path: string, req: Request) {
  const m = await readManifest(bucket, id);
  checkPath(path);
  if (path === MANIFEST) throw new HttpError(403, 'the manifest is kept by the server');
  const declared = Number(req.headers.get('content-length') ?? 0);
  if (declared > LIMITS.file) throw new HttpError(413, 'file too large');
  const data = await req.arrayBuffer();
  if (data.byteLength > LIMITS.file) throw new HttpError(413, 'file too large');
  if (path === DOCUMENT || isChatPath(path)) {
    let text: string;
    try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(data); } catch { throw new HttpError(422, 'UTF-8 text expected'); }
    if (path === DOCUMENT) {
      try {
        const doc = parseDocument(text);
        const root = doc.compositions[doc.root];
        if (root) Object.assign(m, { width: root.width, height: root.height, duration: root.duration });
      } catch (e) { throw new HttpError(422, (e as Error).message); }
    } else {
      try { JSON.parse(text); } catch { throw new HttpError(422, 'unreadable JSON'); }
    }
  }
  // If-Match: refuse to overwrite a version this client has not seen (another tab)
  const obj = await bucket.put(key(id, path), data, {
    httpMetadata: { contentType: mimeOf(path) },
    onlyIf: req.headers.has('if-match') ? req.headers : undefined,
  });
  if (!obj) throw new HttpError(412, 'the file changed elsewhere since it was opened');
  if (!path.startsWith('renders/')) {
    m.modified = new Date().toISOString();
    await writeManifest(bucket, m);
  }
  return json({ path, size: obj.size, etag: obj.httpEtag, modified: m.modified }, 200, { etag: obj.httpEtag });
}

export async function deleteFile(bucket: Bucket, id: string, path: string) {
  const m = await readManifest(bucket, id);
  checkPath(path);
  if (path === MANIFEST || path === DOCUMENT) throw new HttpError(403, 'the manifest and the document cannot be deleted');
  await bucket.delete(key(id, path));
  if (m.thumbnail === path) delete m.thumbnail;
  m.modified = new Date().toISOString();
  await writeManifest(bucket, m);
  return json({ deleted: path });
}

// ── large files, in parts ────────────────────────────────────
// A sound or a video can exceed one request: the editor starts an upload,
// sends parts of LIMITS.part (several at once), then completes it.

/** starts an upload: { uploadId, partSize } */
export async function startUpload(bucket: Bucket, id: string, req: Request) {
  await readManifest(bucket, id);
  const b = await readJson<{ path?: string; size?: number }>(req);
  const path = String(b.path ?? '');
  checkPath(path);
  if (!isMedia(path)) throw new HttpError(400, 'multipart upload: sounds, videos and 3D models (.glb) only');
  if (!(Number(b.size) > 0) || Number(b.size) > LIMITS.media) throw new HttpError(413, 'file too large');
  const up = await bucket.createMultipartUpload(key(id, path), { httpMetadata: { contentType: mimeOf(path) } });
  return json({ uploadId: up.uploadId, partSize: LIMITS.part }, 201);
}

/** one part (numbered from 1) */
export async function uploadPart(bucket: Bucket, id: string, uploadId: string, req: Request, url: URL) {
  checkId(id);
  const path = url.searchParams.get('path') ?? '';
  checkPath(path);
  const n = Number(url.searchParams.get('part'));
  if (!Number.isInteger(n) || n < 1 || n > 10000) throw new HttpError(400, 'invalid part number');
  const data = await req.arrayBuffer();
  if (data.byteLength > LIMITS.part) throw new HttpError(413, 'part too large');
  const part = await bucket.resumeMultipartUpload(key(id, path), uploadId).uploadPart(n, data);
  return json({ partNumber: part.partNumber, etag: part.etag });
}

/** the parts put together: the file exists from now on */
export async function completeUpload(bucket: Bucket, id: string, uploadId: string, req: Request) {
  const m = await readManifest(bucket, id);
  const b = await readJson<{ path?: string; parts?: { partNumber: number; etag: string }[] }>(req);
  const path = String(b.path ?? '');
  checkPath(path);
  if (!Array.isArray(b.parts) || !b.parts.length) throw new HttpError(400, 'missing parts');
  const obj = await bucket.resumeMultipartUpload(key(id, path), uploadId).complete(b.parts.sort((x, y) => x.partNumber - y.partNumber));
  if (!path.startsWith('renders/')) { m.modified = new Date().toISOString(); await writeManifest(bucket, m); }
  return json({ path, size: obj.size, etag: obj.httpEtag, modified: m.modified });
}

export async function abortUpload(bucket: Bucket, id: string, uploadId: string, url: URL) {
  checkId(id);
  const path = url.searchParams.get('path') ?? '';
  checkPath(path);
  await bucket.resumeMultipartUpload(key(id, path), uploadId).abort();
  return json({ aborted: uploadId });
}
