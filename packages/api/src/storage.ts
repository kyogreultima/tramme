// The storage routes: projects, their files, and the libraries shared by the
// projects. The same routes answer from R2 on the Worker and from IndexedDB in
// the browser's service worker (personal mode), so the editor never knows
// which one it talks to.
//
//   GET    /api/projects                        manifests, most recent first (?trash=1: those in the trash, plan S4)
//   DELETE /api/projects?trash=1                empty the trash: {deleted, files, bytes}
//   POST   /api/projects                        new project {name, width, height, fps, duration, empty?}
//   GET    /api/projects/:id                    manifest and file list
//   PATCH  /api/projects/:id                    rename {name}, thumbnail, template, folder, tags, favorite
//   DELETE /api/projects/:id                    to the trash (?forever=1: erased with its files)
//   POST   /api/projects/:id/restore            out of the trash
//   POST   /api/projects/:id/duplicate          {name?}
//   GET    /api/projects/:id/export             the project as a .tramme archive
//   GET    /api/projects/:id/files/<path>       a file (ranges, ETag)
//   PUT    /api/projects/:id/files/<path>       write a file (If-Match to avoid overwriting another tab)
//   DELETE /api/projects/:id/files/<path>
//   POST   /api/projects/:id/uploads            large sound or video: {path, size} -> {uploadId, partSize}
//   PUT    /api/projects/:id/uploads/:upload?path&part   one part
//   POST   /api/projects/:id/uploads/:upload/complete    {path, parts}
//   DELETE /api/projects/:id/uploads/:upload?path
//   GET    /api/library, /api/library/<name>.js the plugin library (GET, PUT, DELETE a plugin)
//   GET    /api/sounds, /api/sounds/<name>      the sound library (GET, PUT with x-tramme-entry, DELETE a sound)
//   GET    /api/styles, /api/styles/<name>.json the styles kept to start projects with (GET, PUT, DELETE)

import type { Bucket } from './bucket.ts';
import { HttpError, json } from './http.ts';
import { deleteFromShelf, getFromShelf, listShelf, putOnShelf, SHELVES } from './library.ts';
import { abortUpload, completeUpload, createProject, deleteFile, deleteProject, duplicateProject, emptyTrash, restoreProject, exportProject, getFile, listProjects, projectInfo, putFile, startUpload, updateProject, uploadPart } from './projects.ts';

/** the routes of storage, under /api/ */
export const STORAGE = ['projects', 'library', 'sounds', 'styles'];

/** the answer of a storage route, or null when the request is not one */
export async function storageRoute(req: Request, bucket: Bucket, url: URL): Promise<Response | null> {
  const parts = url.pathname.slice('/api/'.length).split('/');
  const m = req.method;
  if (parts[0] === 'library' || parts[0] === 'sounds' || parts[0] === 'styles') {
    const shelf = parts[0] === 'library' ? SHELVES.plugins : parts[0] === 'styles' ? SHELVES.styles : SHELVES.sounds;
    const [, name] = parts;
    if (!name && m === 'GET') return listShelf(bucket, shelf);
    if (name && (m === 'GET' || m === 'HEAD')) return getFromShelf(bucket, shelf, name);
    if (name && m === 'PUT') return putOnShelf(bucket, shelf, name, req);
    if (name && m === 'DELETE') return deleteFromShelf(bucket, shelf, name);
  }
  if (parts[0] === 'projects') {
    const [, id, sub] = parts;
    if (!id) {
      if (m === 'GET') return json(await listProjects(bucket, { trash: url.searchParams.get('trash') === '1' }));
      if (m === 'POST') return createProject(bucket, req);
      if (m === 'DELETE' && url.searchParams.get('trash') === '1') return emptyTrash(bucket);
    } else if (!sub) {
      if (m === 'GET') return projectInfo(bucket, id);
      if (m === 'PATCH') return updateProject(bucket, id, req);
      if (m === 'DELETE') return deleteProject(bucket, id, url.searchParams.get('forever') === '1');
    } else if (sub === 'duplicate' && m === 'POST') return duplicateProject(bucket, id, req);
    else if (sub === 'restore' && m === 'POST') return restoreProject(bucket, id);
    else if (sub === 'export' && m === 'GET') return exportProject(bucket, id);
    else if (sub === 'uploads') {
      const [, , , uploadId, action] = parts;
      if (!uploadId && m === 'POST') return startUpload(bucket, id, req);
      if (uploadId && !action && m === 'PUT') return uploadPart(bucket, id, uploadId, req, url);
      if (uploadId && action === 'complete' && m === 'POST') return completeUpload(bucket, id, uploadId, req);
      if (uploadId && !action && m === 'DELETE') return abortUpload(bucket, id, uploadId, url);
    }
    else if (sub === 'files' && parts.length > 3) {
      let path: string;
      try { path = parts.slice(3).map(decodeURIComponent).join('/'); }
      catch { throw new HttpError(400, 'invalid encoded file path'); }
      if (m === 'GET' || m === 'HEAD') return getFile(bucket, id, path, req);
      if (m === 'PUT') return putFile(bucket, id, path, req);
      if (m === 'DELETE') return deleteFile(bucket, id, path);
    }
  }
  return null;
}
