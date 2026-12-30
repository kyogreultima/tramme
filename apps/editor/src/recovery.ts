// What a closing tab never loses (plan S13.2): each change is kept in this browser the moment it is made, with the
// version of the server it was made on, and dropped once the server holds it. A tab that closed in between (killed,
// crashed, the computer turned off) finds it at the next opening: the change comes back as one step that undo takes away,
// and when the server moved on meanwhile the save meets the other version and asks which to keep.
//
// Kept at once, in the same task as the change, in the browser's local storage, which writes before anything else runs:
// a page busy opening a project left an IndexedDB write waiting for most of a second. A document too big for it (over a
// megabyte of text) goes to IndexedDB instead.

import { idbRecords } from './local/idb.ts';

const records = typeof indexedDB === 'undefined' ? null : idbRecords('tramme-recovery');
const PREFIX = 'tramme.unsaved.';
/** the most of a document kept in local storage, in characters; a larger one goes to IndexedDB */
export const LOCAL_MOST = 1_000_000;

/** a change kept for a project: the document as it was, and the server's version it builds on */
export interface Unsaved { text: string; base: string; at: number }

const local = (): Storage | null => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };
const kept = () => { try { performance.mark('tramme:kept'); } catch { /* no measures here */ } };

/** IndexedDB: one write at a time, the last asked winning */
let writing: Promise<void> = Promise.resolve(), next: { id: string; text: string; base: string } | null = null;
function keepBig(id: string, text: string, base: string): Promise<void> {
  if (!records) return Promise.resolve();
  const pending = !!next;
  next = { id, text, base };
  if (pending) return writing;
  writing = writing.then(async () => {
    const w = next; next = null;
    if (!w) return;
    await records.put({ key: w.id, data: new Blob([w.text], { type: 'application/json' }), etag: w.base, uploaded: new Date() });
    kept();
  }).catch((e) => { console.warn('[tramme] recovery:', (e as Error).message); });
  return writing;
}

export function keepUnsaved(id: string, text: string, base: string): Promise<void> {
  const store = local();
  if (store && text.length <= LOCAL_MOST) {
    try {
      store.setItem(PREFIX + id, JSON.stringify({ text, base, at: Date.now() } satisfies Unsaved));
      kept();
      // an older, bigger copy in IndexedDB would come back instead
      if (records) { next = null; writing = writing.then(() => records.delete([id])).catch(() => {}); }
      return Promise.resolve();
    } catch { /* the storage is full: IndexedDB */ }
  }
  store?.removeItem(PREFIX + id);
  return keepBig(id, text, base);
}

/** the server holds it now: nothing left to bring back (after any write still under way) */
export function dropUnsaved(id: string): Promise<void> {
  local()?.removeItem(PREFIX + id);
  if (!records) return Promise.resolve();
  next = null;
  writing = writing.then(() => records.delete([id])).catch((e) => { console.warn('[tramme] recovery:', (e as Error).message); });
  return writing;
}

/** what a project kept and never saved, if anything */
export async function unsavedOf(id: string): Promise<Unsaved | null> {
  const raw = local()?.getItem(PREFIX + id);
  if (raw) {
    try {
      const u = JSON.parse(raw) as Unsaved;
      if (typeof u.text === 'string' && typeof u.base === 'string') return u;
    } catch { /* unreadable: nothing */ }
  }
  if (!records) return null;
  try {
    const r = await records.get(id);
    return r ? { text: await r.data.text(), base: r.etag, at: r.uploaded.getTime() } : null;
  } catch { return null; }
}
