// What the editor relies on from storage, whatever answers it: R2 on the
// Worker, IndexedDB in the browser (personal mode). Each bucket runs this same
// suite (storage.test.ts, apps/editor/test/local-store.test.ts); a future one
// (the desktop app's folders) must pass it too.

import { describe, expect, it } from 'vitest';
import { unzipSync } from 'fflate';
import { DOCUMENT, MANIFEST, type Manifest } from '@tramme/project';
import { failure, storageRoute, type Bucket } from '../src/index.ts';

export function storageContract(name: string, makeBucket: () => Bucket) {
  const setup = () => {
    const bucket = makeBucket();
    const call = async (path: string, init: RequestInit = {}) => {
      const url = new URL(`http://localhost${path}`);
      // errors answered as the Worker and the service worker answer them
      const res = await storageRoute(new Request(url, init), bucket, url).catch(failure);
      if (!res) throw new Error(`not a storage route: ${path}`);
      return res;
    };
    const create = async (body: Record<string, unknown> = { name: 'First' }) =>
      (await (await call('/api/projects', { method: 'POST', body: JSON.stringify(body) })).json()) as Manifest;
    return { bucket, call, create };
  };

  describe(`storage contract: ${name}`, () => {
    it('creates, lists and reads a project, its document and its manifest', async () => {
      const { call, create } = setup();
      const m = await create({ name: 'First', width: 1080, height: 1920 });
      expect(m).toMatchObject({ name: 'First', width: 1080, height: 1920 });
      const second = await create({ name: 'Second' });
      const list = (await (await call('/api/projects')).json()) as Manifest[];
      expect(list.map((x) => x.id).sort()).toEqual([m.id, second.id].sort());
      const info = (await (await call(`/api/projects/${m.id}`)).json()) as { manifest: Manifest; files: { path: string; etag: string }[] };
      expect(info.files.map((f) => f.path).sort()).toEqual([DOCUMENT, MANIFEST].sort());
      const doc = await call(`/api/projects/${m.id}/files/${DOCUMENT}`);
      expect(doc.status).toBe(200);
      expect(doc.headers.get('etag')).toBe(info.files.find((f) => f.path === DOCUMENT)!.etag);
      expect(await doc.json()).toHaveProperty('compositions');
      expect((await call('/api/projects/nope-1234')).status).toBe(404);
    });

    it('keeps a requested import id and refuses a second project with that id', async () => {
      const { call } = setup();
      const body = { id: 'local-film-123', name: 'Original', empty: true };
      const first = await call('/api/projects', { method: 'POST', body: JSON.stringify(body) });
      expect(first.status).toBe(201);
      expect(((await first.json()) as Manifest).id).toBe(body.id);
      const repeated = await call('/api/projects', { method: 'POST', body: JSON.stringify(body) });
      expect(repeated.status).toBe(409);
      expect((await (await call('/api/projects')).json()) as Manifest[]).toHaveLength(1);
      const simultaneous = await Promise.all([1, 2].map(() => call('/api/projects', {
        method: 'POST', body: JSON.stringify({ ...body, id: 'local-film-456' }),
      })));
      expect(simultaneous.map((r) => r.status).sort()).toEqual([201, 409]);
    });

    it('refuses to overwrite a file changed elsewhere (If-Match), and says when nothing changed (If-None-Match)', async () => {
      const { call, create } = setup();
      const m = await create();
      const path = `/api/projects/${m.id}/files/assets/notes.json`;
      const first = await call(path, { method: 'PUT', body: 'one' });
      const etag = first.headers.get('etag')!;
      expect(etag).toMatch(/^".+"$/);
      const second = await call(path, { method: 'PUT', body: 'two', headers: { 'if-match': etag } });
      expect(second.status).toBe(200);
      const stale = await call(path, { method: 'PUT', body: 'three', headers: { 'if-match': etag } });
      expect(stale.status).toBe(412);
      expect(await (await call(path)).text()).toBe('two');
      const now = second.headers.get('etag')!;
      expect((await call(path, { headers: { 'if-none-match': now } })).status).toBe(304);
    });

    it('lets the browser keep a file whose address names its version, and asks again for one that does not', async () => {
      const { call, create } = setup();
      const m = await create();
      const path = `/api/projects/${m.id}/files/assets/notes.json`;
      await call(path, { method: 'PUT', body: 'one' });
      expect((await call(path)).headers.get('cache-control')).toBe('no-cache');
      expect((await call(`${path}?v=2026-11-22T10%3A00%3A00Z`)).headers.get('cache-control')).toBe('private, max-age=31536000, immutable');
    });

    it('stores and reads the editor version index and snapshots', async () => {
      const { call, create } = setup();
      const m = await create();
      for (const file of ['versions/index.json', 'versions/2026-11-09T07-40-00-000Z.json']) {
        const path = `/api/projects/${m.id}/files/${file}`;
        expect((await call(path, { method: 'PUT', body: '{}' })).status).toBe(200);
        expect(await (await call(path)).text()).toBe('{}');
      }
    });

    it('refuses malformed encoded project file paths', async () => {
      const { call, create } = setup();
      const m = await create();
      for (const path of ['assets/%ZZ.json', 'assets/%E0%A4%A.json']) {
        expect((await call(`/api/projects/${m.id}/files/${path}`)).status).toBe(400);
      }
    });

    it('refuses malformed library names and serves encoded valid names with their MIME type', async () => {
      const { call } = setup();
      for (const route of ['/api/library/%ZZ.js', '/api/sounds/%ZZ.wav']) {
        expect((await call(route)).status).toBe(400);
      }
      expect((await call('/api/sounds/whoosh.wav', { method: 'PUT', body: new Uint8Array([1]) })).status).toBe(200);
      const sound = await call('/api/sounds/whoosh%2Ewav');
      expect(sound.status).toBe(200);
      expect(sound.headers.get('content-type')).toBe('audio/wav');
    });

    it('reads a part of a file (Range), as the video layer seeks', async () => {
      const { call, create } = setup();
      const m = await create();
      const path = `/api/projects/${m.id}/files/assets/data.wav`;
      await call(path, { method: 'PUT', body: new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) });
      const part = await call(path, { headers: { range: 'bytes=2-5' } });
      expect(part.status).toBe(206);
      expect(part.headers.get('content-range')).toBe('bytes 2-5/10');
      expect([...new Uint8Array(await part.arrayBuffer())]).toEqual([2, 3, 4, 5]);
      const open = await call(path, { headers: { range: 'bytes=7-' } });
      expect([...new Uint8Array(await open.arrayBuffer())]).toEqual([7, 8, 9]);
      const tail = await call(path, { headers: { range: 'bytes=-3' } });
      expect(tail.headers.get('content-range')).toBe('bytes 7-9/10');
      expect([...new Uint8Array(await tail.arrayBuffer())]).toEqual([7, 8, 9]);
      const whole = await call(path);
      expect(whole.headers.get('content-length')).toBe('10');
    });

    it('renames, deletes a file, duplicates, exports and deletes a project', async () => {
      const { call, create } = setup();
      const m = await create({ name: 'Trip' });
      await call(`/api/projects/${m.id}/files/assets/a.json`, { method: 'PUT', body: 'a' });
      const renamed = (await (await call(`/api/projects/${m.id}`, { method: 'PATCH', body: JSON.stringify({ name: 'Road trip' }) })).json()) as Manifest;
      expect(renamed.name).toBe('Road trip');
      const copy = (await (await call(`/api/projects/${m.id}/duplicate`, { method: 'POST', body: '{}' })).json()) as Manifest;
      expect(copy.id).not.toBe(m.id);
      expect(await (await call(`/api/projects/${copy.id}/files/assets/a.json`)).text()).toBe('a');
      const zip = unzipSync(new Uint8Array(await (await call(`/api/projects/${m.id}/export`)).arrayBuffer()));
      expect(Object.keys(zip).sort()).toEqual(['assets/a.json', DOCUMENT, MANIFEST].sort());
      expect((await call(`/api/projects/${m.id}/files/assets/a.json`, { method: 'DELETE' })).status).toBe(200);
      expect((await call(`/api/projects/${m.id}/files/assets/a.json`)).status).toBe(404);
      expect((await call(`/api/projects/${m.id}`, { method: 'DELETE' })).status).toBe(200);
      const list = (await (await call('/api/projects')).json()) as Manifest[];
      expect(list.map((x) => x.id)).toEqual([copy.id]);
    });

    it('marks a project as one of the person\'s templates, and a copy of it as a project of its own (plan S2.3)', async () => {
      const { call, create } = setup();
      const m = await create({ name: 'Mine' });
      const patch = (body: unknown) => call(`/api/projects/${m.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      const on = (await (await patch({ template: true })).json()) as Manifest;
      expect(on.template).toBe(true);
      expect(((await (await call('/api/projects')).json()) as Manifest[]).find((x) => x.id === m.id)?.template).toBe(true);
      const copy = (await (await call(`/api/projects/${m.id}/duplicate`, { method: 'POST', body: JSON.stringify({ name: 'From mine' }) })).json()) as Manifest;
      expect(copy.name).toBe('From mine');
      expect(copy.template).toBeUndefined();
      expect((await patch({ template: 'yes' })).status).toBe(400);
      const off = (await (await patch({ template: false })).json()) as Manifest;
      expect('template' in off).toBe(false);
      // a rename says nothing of it, and leaves it as it is
      await patch({ template: true });
      expect(((await (await patch({ name: 'Mine again' })).json()) as Manifest).template).toBe(true);
    });

    it('files a project in a folder, with tags and as a favourite; a copy keeps its folder and tags (plan S3.1)', async () => {
      const { call, create } = setup();
      const m = await create({ name: 'Filed' });
      const patch = (body: unknown) => call(`/api/projects/${m.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      const filed = (await (await patch({ folder: '  Clients   2027 ', tags: ['Promo', 'promo', ' Été '], favorite: true })).json()) as Manifest;
      expect([filed.folder, filed.tags, filed.favorite]).toEqual(['Clients 2027', ['Promo', 'Été'], true]);
      const copy = (await (await call(`/api/projects/${m.id}/duplicate`, { method: 'POST', body: '{}' })).json()) as Manifest;
      expect([copy.folder, copy.tags, copy.favorite]).toEqual(['Clients 2027', ['Promo', 'Été'], undefined]);
      for (const bad of [{ folder: 'x'.repeat(81) }, { tags: [''] }, { tags: 'promo' }, { tags: Array.from({ length: 13 }, (_, i) => `t${i}`) }, { favorite: 1 }]) expect((await patch(bad)).status, JSON.stringify(bad)).toBe(400);
      const cleared = (await (await patch({ folder: null, tags: [], favorite: false })).json()) as Manifest;
      expect(['folder' in cleared, 'tags' in cleared, 'favorite' in cleared]).toEqual([false, false, false]);
      expect('folder' in ((await (await patch({ folder: 'A' })).json()) as Manifest)).toBe(true);
      expect('folder' in ((await (await patch({ folder: '' })).json()) as Manifest)).toBe(false);
    });

    it('puts a deleted project in the trash, restores it, erases it for good and empties the trash (plan S4)', async () => {
      const { bucket, call, create } = setup();
      const ids = async (q = '') => ((await (await call(`/api/projects${q}`)).json()) as Manifest[]).map((x) => x.id);
      const a = await create({ name: 'Kept' }), b = await create({ name: 'Binned' }), c = await create({ name: 'Old' });
      await call(`/api/projects/${b.id}/files/assets/a.json`, { method: 'PUT', body: '12345' });
      // deleted: in the trash, out of the list, its files still there
      const gone = (await (await call(`/api/projects/${b.id}`, { method: 'DELETE' })).json()) as { trashed: string; at: string };
      expect(gone.trashed).toBe(b.id);
      expect(Number.isNaN(Date.parse(gone.at))).toBe(false);
      expect(await ids()).not.toContain(b.id);
      expect(await ids('?trash=1')).toEqual([b.id]);
      expect(await (await call(`/api/projects/${b.id}/files/assets/a.json`)).text()).toBe('12345');
      // back as it was
      const back = (await (await call(`/api/projects/${b.id}/restore`, { method: 'POST' })).json()) as Manifest;
      expect(['trashed' in back, back.name]).toEqual([false, 'Binned']);
      expect((await ids()).sort()).toEqual([a.id, b.id, c.id].sort());
      expect((await call(`/api/projects/${b.id}/restore`, { method: 'POST' })).status).toBe(409);
      // put there a month ago: erased when the list is read
      const old = (await (await call(`/api/projects/${c.id}`)).json()) as { manifest: Manifest };
      await bucket.put(`projects/${c.id}/${MANIFEST}`, JSON.stringify({ ...old.manifest, trashed: new Date(Date.now() - 31 * 86_400_000).toISOString() }));
      expect(await ids('?trash=1')).toEqual([]);
      expect((await call(`/api/projects/${c.id}`)).status).toBe(404);
      // emptied: every project of the trash erased, the room freed said
      await call(`/api/projects/${b.id}`, { method: 'DELETE' });
      const emptied = (await (await call('/api/projects?trash=1', { method: 'DELETE' })).json()) as { deleted: number; files: number; bytes: number };
      expect([emptied.deleted, emptied.files >= 3, emptied.bytes > 5]).toEqual([1, true, true]);
      expect((await call(`/api/projects/${b.id}`)).status).toBe(404);
      // erased for good at once
      const erased = (await (await call(`/api/projects/${a.id}?forever=1`, { method: 'DELETE' })).json()) as { deleted: string; files: number };
      expect(erased.deleted).toBe(a.id);
      expect(await ids()).toEqual([]);
      expect(await ids('?trash=1')).toEqual([]);
    });

    it('puts a large file together from its parts', async () => {
      const { call, create } = setup();
      const m = await create();
      const start = await call(`/api/projects/${m.id}/uploads`, { method: 'POST', body: JSON.stringify({ path: 'assets/clip.mp4', size: 6 }) });
      const { uploadId } = (await start.json()) as { uploadId: string };
      const q = `path=${encodeURIComponent('assets/clip.mp4')}`;
      const parts = [];
      for (const [n, bytes] of [[2, [4, 5, 6]], [1, [1, 2, 3]]] as const) {
        parts.push(await (await call(`/api/projects/${m.id}/uploads/${uploadId}?${q}&part=${n}`, { method: 'PUT', body: new Uint8Array(bytes) })).json());
      }
      const done = await call(`/api/projects/${m.id}/uploads/${uploadId}/complete`, { method: 'POST', body: JSON.stringify({ path: 'assets/clip.mp4', parts }) });
      expect(done.status).toBe(200);
      expect([...new Uint8Array(await (await call(`/api/projects/${m.id}/files/assets/clip.mp4`)).arrayBuffer())]).toEqual([1, 2, 3, 4, 5, 6]);
      // nothing of the upload left among the project's files
      const info = (await (await call(`/api/projects/${m.id}`)).json()) as { files: { path: string }[] };
      expect(info.files.map((f) => f.path)).toContain('assets/clip.mp4');
      expect(info.files.every((f) => !f.path.includes('upload'))).toBe(true);
    });

    it('keeps plugins and sounds in libraries, a sound with its description', async () => {
      const { call } = setup();
      await call('/api/library/stars.js', { method: 'PUT', body: 'export default {}' });
      await call('/api/sounds/whoosh.wav', { method: 'PUT', body: new Uint8Array([1, 2]), headers: { 'x-tramme-entry': JSON.stringify({ kind: 'whoosh' }) } });
      expect(((await (await call('/api/library')).json()) as { name: string }[]).map((x) => x.name)).toEqual(['stars.js']);
      expect(await (await call('/api/library/stars.js')).text()).toBe('export default {}');
      const sounds = (await (await call('/api/sounds')).json()) as { name: string; entry?: unknown }[];
      expect(sounds).toMatchObject([{ name: 'whoosh.wav', entry: { kind: 'whoosh' } }]);
      await call('/api/sounds/whoosh.wav', { method: 'DELETE' });
      expect(await (await call('/api/sounds')).json()).toEqual([]);
    });
  });
}
