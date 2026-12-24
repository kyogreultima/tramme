// A film exported in segments (plan D11): each segment a short film of its own, from
// one key frame to the next, kept in the browser's private storage with what the
// export was (the document as it was, its choices, the segments written). A pause
// ends the segment under way; the export goes on with a new one. After the page
// was closed or crashed, the export is taken up again at the last segment written.
// The segments are joined into the one file at the end, without encoding again.
// Where the private storage cannot be written, the segments stay in memory: a pause
// still works, a crash loses the export.

import { privateFolder } from './export-sink.ts';
import { t } from './i18n/index.ts';

/** what is kept of an export to take it up again: who it was, what it rendered, how far it went */
export interface ResumeState {
  v: 1;
  id: string;
  /** when it started, ms */
  started: number;
  /** what the export renders, as it must be again to go on: size, rate, frames, codec, bitrate… */
  signature: string;
  /** the segments written, in order: frames [from, to) of the span */
  segments: { from: number; to: number }[];
  /** the caller's own: the job to make again (document, choices, name) */
  job?: unknown;
}

export interface SegmentStore {
  readonly state: ResumeState;
  /** a finished segment, kept with its frames */
  put(bytes: Uint8Array, from: number, to: number): Promise<void>;
  get(i: number): Promise<Uint8Array>;
  /** a segment no longer needed (copied into the film) */
  drop(i: number): Promise<void>;
  /** the bytes the segments take */
  bytes(): number;
  /** the export is over (finished, or stopped for good): its segments go */
  close(): Promise<void>;
  /** whether the segments survive the page (the private storage) */
  readonly lasting: boolean;
}

/**
 * The export held by this page while it runs or waits (Web Locks): another tab does not take it up,
 * and a page closed or crashed lets it go by itself. None where the browser has no locks.
 */
async function holdExport(id: string): Promise<(() => void) | null> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (!locks) return () => {};
  return new Promise((resolve) => {
    void locks.request(`tramme-export-${id}`, { ifAvailable: true }, (lock) => {
      if (!lock) { resolve(null); return undefined; }
      return new Promise<void>((release) => resolve(release));
    });
  });
}
async function heldExports(): Promise<Set<string>> {
  try { return new Set(((await navigator.locks?.query())?.held ?? []).map((l) => l.name ?? '')); } catch { return new Set(); }
}

const dirName = (state: ResumeState) => `job-${state.started}-${state.id.replace(/[^\w-]+/g, '_')}`;
const segName = (i: number) => `seg-${String(i).padStart(5, '0')}.bin`;

/** opens an export's segments: those of an export of the same id and signature when kept, else none */
export async function openSegments(id: string, signature: string, job?: unknown): Promise<SegmentStore> {
  const release = await holdExport(id);
  if (!release) throw new Error(t('export.runningElsewhere'));
  const store = await openStore(id, signature, job);
  const close = store.close.bind(store);
  return Object.assign(store, { close: async () => { try { await close(); } finally { release(); } } });
}

async function openStore(id: string, signature: string, job?: unknown): Promise<SegmentStore> {
  const root = await privateFolder();
  const kept = root ? (await listKept(root)).find((s) => s.state.id === id) : undefined;
  if (kept && kept.state.signature !== signature) await root!.removeEntry(kept.name, { recursive: true }).catch(() => {});
  const state: ResumeState = kept && kept.state.signature === signature ? kept.state : { v: 1, id, started: Date.now(), signature, segments: [], job };
  if (!root) return memoryStore(state);
  try {
    const dir = await root.getDirectoryHandle(dirName(state), { create: true });
    return await folderStore(root, dir, state);
  } catch { return memoryStore(state); }
}

function memoryStore(state: ResumeState): SegmentStore {
  const parts = new Map<number, Uint8Array>();
  return {
    state, lasting: false,
    async put(bytes, from, to) { parts.set(state.segments.length, bytes); state.segments.push({ from, to }); },
    async get(i) { const b = parts.get(i); if (!b) throw new Error(`segment ${i} is missing`); return b; },
    async drop(i) { parts.delete(i); },
    bytes: () => [...parts.values()].reduce((n, b) => n + b.length, 0),
    async close() { parts.clear(); },
  };
}

async function writeFile(dir: FileSystemDirectoryHandle, name: string, data: Uint8Array | string) {
  const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
  await w.write(data as FileSystemWriteChunkType);
  await w.close();
}

async function folderStore(root: FileSystemDirectoryHandle, dir: FileSystemDirectoryHandle, state: ResumeState): Promise<SegmentStore> {
  const sizes = new Map<number, number>();
  // the segments said written whose file is whole are kept; the state stops at the first that is not
  for (let i = 0; i < state.segments.length; i++) {
    const size = await dir.getFileHandle(segName(i)).then((h) => h.getFile()).then((f) => f.size, () => 0);
    if (!size) { state.segments.length = i; break; }
    sizes.set(i, size);
  }
  const save = () => writeFile(dir, 'state.json', JSON.stringify(state));
  await save();
  return {
    state, lasting: true,
    async put(bytes, from, to) {
      const i = state.segments.length;
      // the segment first, then the state that names it: a crash between the two loses the segment, never the film
      await writeFile(dir, segName(i), bytes);
      sizes.set(i, bytes.length);
      state.segments.push({ from, to });
      await save();
    },
    async get(i) { return new Uint8Array(await (await (await dir.getFileHandle(segName(i))).getFile()).arrayBuffer()); },
    async drop(i) { await dir.removeEntry(segName(i)).catch(() => {}); sizes.delete(i); },
    bytes: () => [...sizes.values()].reduce((n, b) => n + b, 0),
    async close() { await root.removeEntry(dirName(state), { recursive: true }).catch(() => {}); },
  };
}

async function listKept(root: FileSystemDirectoryHandle): Promise<{ name: string; state: ResumeState }[]> {
  const out: { name: string; state: ResumeState }[] = [];
  for await (const [name, handle] of (root as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
    if (handle.kind !== 'directory' || !name.startsWith('job-')) continue;
    try {
      const file = await (await (handle as FileSystemDirectoryHandle).getFileHandle('state.json')).getFile();
      const state = JSON.parse(await file.text()) as ResumeState;
      if (state?.v === 1 && typeof state.id === 'string') out.push({ name, state });
    } catch { /* a folder without its state: left to the cleaning */ }
  }
  return out;
}

/** the exports left unfinished by an earlier page (closed, crashed), the most recent first */
export async function unfinishedExports(): Promise<ResumeState[]> {
  const root = await privateFolder();
  if (!root) return [];
  const held = await heldExports();
  return (await listKept(root)).map((k) => k.state).filter((s) => s.segments.length > 0 && !held.has(`tramme-export-${s.id}`)).sort((a, b) => b.started - a.started);
}

/** an unfinished export no longer wanted */
export async function forgetExport(id: string): Promise<void> {
  const root = await privateFolder();
  if (!root) return;
  for (const k of await listKept(root)) if (k.state.id === id) await root.removeEntry(k.name, { recursive: true }).catch(() => {});
}
