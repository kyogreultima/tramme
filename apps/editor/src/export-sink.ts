// Where an export's file is written as it is made (plan D4), so that a long film
// never sits whole in memory: the file the person chose with the system's dialog
// (Chrome, Edge), else a file of the browser's private storage (OPFS) handed over
// once finished, else memory (a browser with neither). A phone's app writes to its
// exports folder already (device.ts). A finished file is a Blob read from disk.

import type { StreamTargetChunk } from 'mediabunny';
import { Zip, ZipPassThrough } from 'fflate';
import { t } from './i18n/index.ts';

/** what writes the bytes of a file: the stream mediabunny's StreamTarget fills, its end, its abandon */
export interface ExportSink {
  writable: WritableStream<StreamTargetChunk>;
  /** the file, closed: a Blob read from disk */
  finish: () => Promise<Blob>;
  /** an export stopped: what was written is dropped */
  abort: () => Promise<void>;
  /** the file's name where the person chose to put it (the dialog), none when it is the browser's to hand over */
  savedAs?: string;
}

const DIR = 'tramme-exports';
/** a file left by an export started more than this long ago is no longer read or written (another tab's export is younger) */
const STALE_MS = 6 * 3600_000;
/** an export that can be taken up again (export-resume.ts) is kept this long */
const RESUMABLE_MS = 7 * 24 * 3600_000;

/** the folder of the browser's private storage the exports are written to, or null where there is none (or it cannot be written from here) */
export async function privateFolder(): Promise<FileSystemDirectoryHandle | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return null;
    if (typeof FileSystemFileHandle === 'undefined' || !('createWritable' in FileSystemFileHandle.prototype)) return null;
    return await (await navigator.storage.getDirectory()).getDirectoryHandle(DIR, { create: true });
  } catch { return null; }
}

/** the files left in the private storage by exports of earlier sessions, removed (at the start, and before a new export) */
export async function clearExportLeftovers(now = Date.now(), all = false): Promise<number> {
  const dir = await privateFolder();
  if (!dir) return 0;
  let removed = 0;
  for await (const [name, handle] of (dir as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
    // the segments of an export that can be taken up again (job-<started>-…): kept a week
    if (handle.kind !== 'file') {
      const started = Number(name.split('-')[1]);
      if (name.startsWith('job-') && (all || !Number.isFinite(started) || now - started > RESUMABLE_MS)) await dir.removeEntry(name, { recursive: true }).then(() => { removed++; }, () => {});
      continue;
    }
    const at = Number(name.split('-')[0]);
    if (!all && Number.isFinite(at) && now - at < STALE_MS) continue;
    await dir.removeEntry(name).then(() => { removed++; }, () => {});
  }
  return removed;
}

/** a sink over a file handle: written in place (seeks included), read back from disk once closed */
async function handleSink(handle: FileSystemFileHandle, remove?: () => Promise<void>, savedAs?: string): Promise<ExportSink> {
  const stream = await handle.createWritable();
  return {
    writable: stream as unknown as WritableStream<StreamTargetChunk>,
    finish: async () => { await stream.close().catch(() => {}); return handle.getFile(); },
    abort: async () => { await stream.abort().catch(() => {}); await remove?.(); },
    savedAs,
  };
}

/**
 * The sink of an export: the file chosen at the click when there is one, else a file of the private
 * storage when its free room holds the weight expected (an error saying so when it does not), else null
 * (the export keeps its file in memory).
 */
export async function exportSink(name: string, opts: { picked?: FileSystemFileHandle | null; estimate?: number } = {}): Promise<ExportSink | null> {
  if (opts.picked) return handleSink(opts.picked, undefined, opts.picked.name);
  const dir = await privateFolder();
  if (!dir) return null;
  if (opts.estimate) {
    const room = await navigator.storage.estimate().catch(() => null);
    const free = room?.quota !== undefined && room.usage !== undefined ? room.quota - room.usage : null;
    if (free !== null && free < opts.estimate * 1.1) throw new Error(t('export.noRoom', { need: Math.ceil(opts.estimate / 1e6), free: Math.floor(free / 1e6) }));
  }
  await clearExportLeftovers();
  const file = `${Date.now()}-${name.replace(/[^\w.-]+/g, '_')}`;
  const handle = await dir.getFileHandle(file, { create: true });
  return handleSink(handle, () => dir.removeEntry(file).catch(() => {}));
}

/**
 * A ZIP written as its entries come (plan D4), stored without compression (PNG pictures are compressed
 * already): into a sink when there is one, gathered in memory otherwise.
 */
export function zipStream(sink: ExportSink | null) {
  const writer = sink?.writable.getWriter() ?? null;
  const parts: Uint8Array[] = [];
  let at = 0, failed: unknown = null, pending: Promise<void> = Promise.resolve();
  let done!: () => void, broke!: (e: unknown) => void;
  const over = new Promise<void>((ok, ko) => { done = ok; broke = ko; });
  const zip = new Zip((error, chunk, final) => {
    if (error) { failed = error; broke(error); return; }
    if (writer) {
      const position = at;
      at += chunk.length;
      pending = pending.then(() => writer.write({ type: 'write', data: chunk, position }));
    } else parts.push(chunk);
    if (final) pending.then(done, broke);
  });
  return {
    /** one entry, its bytes whole; waits for the sink to take them (memory stays at about one entry) */
    async add(name: string, data: Uint8Array) {
      if (failed) throw failed;
      const entry = new ZipPassThrough(name);
      zip.add(entry);
      entry.push(data, true);
      await pending;
    },
    /** the archive closed: its blob */
    async end(): Promise<Blob> {
      zip.end();
      await over;
      if (writer) { writer.releaseLock(); return sink!.finish(); }
      return new Blob(parts as BlobPart[], { type: 'application/zip' });
    },
  };
}
