// Room left for the projects (plan S13.4): read before a file is written, so a file that will not fit is said before
// it fails, with what this project can let go of to make room: its automatic versions, its light copies (the exports
// read the originals), its exports, and the trash of every project.
//
// The room is known where the projects live in this browser (personal mode: the browser's quota). A server's disk is
// not read from here, so a project kept on a server is never stopped by this.

import { signal } from '@preact/signals';
import type { TrammeDoc } from '@tramme/core';
import type { ProjectFile } from './api.ts';
import type { Snap } from './versions.ts';

/** kept free beyond the file itself: the project's own saves and versions still go through */
export const ROOM_MARGIN = 50 * 1024 * 1024;
/** less than this left: said when a project opens */
export const ROOM_LOW = 200 * 1024 * 1024;

/** where the room is read: the browser's quota where the projects live in it (null: not known here) */
let source: () => Promise<number | null> = async () => null;
export function setRoomSource(read: () => Promise<number | null>) { source = read; }
/** the browser's own: what its quota leaves */
export async function browserRoom(): Promise<number | null> {
  const e = await navigator.storage?.estimate?.().catch(() => null);
  return e?.quota !== undefined && e.usage !== undefined ? Math.max(0, e.quota - e.usage) : null;
}
export const roomLeft = () => source().catch(() => null);

export type FreeKind = 'versions' | 'proxies' | 'renders' | 'trash';
/** something the project can let go of: its files and their size (the trash: its size not known) */
export interface Freeable { kind: FreeKind; files: string[]; bytes: number | null; versions?: Snap[]; proxies?: string[] }

/** what can go, from the project's files, its document and its versions; the largest first, the trash last */
export function freeable(files: ProjectFile[], doc: TrammeDoc, versions: Snap[]): Freeable[] {
  const size = new Map(files.map((f) => [f.path, f.size]));
  const bytesOf = (paths: string[]) => paths.reduce((n, p) => n + (size.get(p) ?? 0), 0);
  const auto = versions.filter((v) => v.auto);
  const versionPaths = auto.flatMap((v) => [v.file, ...(v.thumb ? [v.thumb] : [])]);
  // a light copy: an asset that stands for another one in the preview
  const proxies = Object.entries(doc.assets ?? {}).filter(([, a]) => typeof (a as { proxy?: unknown }).proxy === 'string').map(([, a]) => (a as { proxy: string }).proxy).filter((id) => doc.assets[id]);
  const proxyPaths = proxies.map((id) => (doc.assets[id] as { src?: string }).src).filter((p): p is string => typeof p === 'string' && size.has(p));
  const renders = files.filter((f) => f.path.startsWith('renders/')).map((f) => f.path);
  const out: Freeable[] = [
    { kind: 'versions', files: versionPaths, bytes: bytesOf(versionPaths), versions: auto },
    { kind: 'proxies', files: proxyPaths, bytes: bytesOf(proxyPaths), proxies },
    { kind: 'renders', files: renders, bytes: bytesOf(renders) },
  ];
  return [...out.filter((f) => f.files.length).sort((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0)), { kind: 'trash', files: [], bytes: null }];
}

/** whether a file of this size fits, with the margin kept free (null room: not known, so it goes) */
export const fits = (bytes: number, room: number | null) => room === null || bytes + ROOM_MARGIN <= room;

/** the question on screen (RoomDialog): the room needed and left; answered true to go on, false to give the file up */
export const roomAsk = signal<{ need: number; left: number; answer: (go: boolean) => void } | null>(null);

/**
 * Before a file of this size is written: it goes when it fits (or the room is not known here); otherwise the question
 * says how much is missing and what can go, and the file goes once there is room, or not at all.
 */
export async function roomFor(bytes: number): Promise<boolean> {
  const left = await roomLeft();
  if (fits(bytes, left)) return true;
  roomAsk.value?.answer(false);
  return new Promise<boolean>((done) => { roomAsk.value = { need: bytes, left: left!, answer: (go) => { roomAsk.value = null; done(go); } }; });
}
