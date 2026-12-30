// A table brought into the project (plan P1): a CSV, TSV, .xlsx or .ods dropped or picked, cells pasted from a
// spreadsheet, or the link of a sheet published on the web. Each waits in a preview (TableImport.tsx) where the
// reading can be set right (separator, encoding, first row, decimal mark, date order); imported, the original is
// kept under assets/data/ and the table becomes one JSON file of typed columns beside it, a data asset.

import { signal } from '@preact/signals';
import { pointer, type Asset } from '@tramme/core';
import { readTableFile, readTrack, tableFile, tableKind, trackKind, readStreets, type TrackFile, type StreetsFile, type ReadTable, type Separator, type TableEncoding, type TableOptions } from '@tramme/project';
import { fileProject, requireFileProject, safeName, takenPaths, upload } from './files.ts';
import { freshId } from './model.ts';
import { commit, S, toast } from './state.ts';
import { t } from './i18n/index.ts';

/** a table waiting in the preview: its name and bytes, and whether it was pasted (then it can still become a text) */
export interface PendingTable { name: string; bytes: Uint8Array; pasted?: string }
export const pendingTables = signal<PendingTable[]>([]);
/** the box that asks for a sheet's link is open */
export const tableLinkAsked = signal(false);

/** the choices the preview lets the person change; none set: as guessed */
export type TableChoice = TableOptions & { sep?: Separator; encoding?: TableEncoding };

/** a table in the preview as it reads with the choices made */
export const previewTable = (p: PendingTable, choice: TableChoice): ReadTable & { encoding?: TableEncoding; sep?: Separator } => readTableFile(p.name, p.bytes, choice);

/** the largest table file brought in (bytes) */
const TABLE_MAX = 50 * 1024 * 1024;

/** tables dropped or picked: each read, then shown in the preview one after the other */
export async function askTables(files: File[]): Promise<void> {
  const next: PendingTable[] = [];
  for (const f of files) {
    if (f.size > TABLE_MAX) { toast(t('tables.tooLarge', { name: f.name }), 'error'); continue; }
    next.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
  }
  if (next.length) pendingTables.value = [...pendingTables.peek(), ...next];
}

/** cells pasted from a spreadsheet: tabs between cells, on two lines at least, two cells on a line */
export const looksLikeCells = (text: string) => {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
  return lines.length >= 2 && lines.filter((l) => l.includes('\t')).length >= Math.max(2, lines.length * 0.6);
};

/** pasted cells shown in the preview */
export function askPastedCells(text: string): void {
  pendingTables.value = [...pendingTables.peek(), { name: `${t('tables.pastedName')}.tsv`, bytes: new TextEncoder().encode(text), pasted: text }];
}

/**
 * The address a sheet's link is read from: a sheet published on the web from Google Sheets is read as CSV unless it
 * was published in another table format (its page, pubhtml, is not the table); any other link is read as it is.
 */
export function sheetLink(link: string): string {
  const url = new URL(link.trim());
  if (url.hostname === 'docs.google.com' && /\/spreadsheets\/d\/e\/[^/]+\/pub(html)?$/.test(url.pathname)) {
    url.pathname = url.pathname.replace(/pubhtml$/, 'pub');
    // a format chosen when publishing (xlsx, ods, tsv, csv) is kept; the page is read as CSV
    if (!/^(csv|tsv|xlsx|ods)$/.test(url.searchParams.get('output') ?? '')) url.searchParams.set('output', 'csv');
  }
  return url.toString();
}

/** the table a link points at, read as a file into the preview */
export async function askTableLink(link: string): Promise<void> {
  let address: string;
  try { address = sheetLink(link); } catch { toast(t('tables.badLink'), 'error'); return; }
  let res: Response;
  try { res = await fetch(address); } catch { toast(t('tables.linkUnreadable'), 'error', 10000); return; }
  if (!res.ok) { toast(t('tables.linkAnswered', { status: res.status }), 'error'); return; }
  if (Number(res.headers.get('content-length') ?? 0) > TABLE_MAX) { toast(t('tables.tooLarge', { name: address }), 'error'); return; }
  const type = res.headers.get('content-type') ?? '', bytes = new Uint8Array(await res.arrayBuffer());
  const last = decodeURIComponent(new URL(address).pathname.split('/').pop() || 'sheet');
  const ext = /spreadsheetml/.test(type) || new URL(address).searchParams.get('output') === 'xlsx' ? 'xlsx' : /opendocument\.spreadsheet/.test(type) ? 'ods'
    : /tab-separated/.test(type) ? 'tsv' : tableKind(last) ? last.split('.').pop()! : 'csv';
  const base = last.replace(/\.[a-z0-9]+$/i, '').replace(/^pub$/, 'sheet') || 'sheet';
  if (/text\/html/.test(type)) { toast(t('tables.linkIsPage'), 'error', 10000); return; }
  pendingTables.value = [...pendingTables.peek(), { name: `${base}.${ext}`, bytes }];
}

/** the first table waiting closed without importing it */
export const skipTable = () => { pendingTables.value = pendingTables.peek().slice(1); };

/** the first table waiting brought in with the choices made: its original kept, its JSON written, a data asset declared; the asset's id */
export async function importTable(choice: TableChoice): Promise<string | null> {
  const p = pendingTables.peek()[0];
  if (!p) return null;
  const read = previewTable(p, choice);
  if (!read.columns.length || !read.rows.length) { toast(t('tables.empty', { name: p.name }), 'error'); return null; }
  const id = await importDataPair(p.name, p.bytes, (original) => tableFile(read, original), 'table', t('tables.importName', { name: p.name.replace(/\.[^.]+$/, '') }));
  if (!id) return null;
  toast(t('tables.imported', { name: p.name.replace(/\.[^.]+$/, ''), rows: read.rows.length, columns: read.columns.length }), 'info', 8000);
  skipTable();
  return id;
}

/**
 * A file brought in as data: its original kept under assets/data/ as it came, the JSON it is read into written beside
 * it (`jsonOf` given the original's path), a data asset declared; the asset's id, null when it failed (said in a toast).
 */
export async function importDataPair(fileName: string, bytes: Blob | Uint8Array, jsonOf: (original: string) => unknown, fallbackId: string, label: string): Promise<string | null> {
  const project = fileProject();
  try {
    const taken = await takenPaths();
    const name = safeName(fileName), stem = name.replace(/\.[^.]+$/, '');
    const original = await upload(taken, `assets/data/${name}`, bytes);
    const json = await upload(taken, `assets/data/${stem}.json`, new Blob([JSON.stringify(jsonOf(original), null, 1)], { type: 'application/json' }));
    requireFileProject(project);
    const doc = S.doc.peek(), id = freshId(doc.assets, stem.toLowerCase().replace(/[^a-z0-9_-]+/g, '-') || fallbackId);
    const asset: Asset = { type: 'json', src: json, name: fileName.replace(/\.[^.]+$/, '') };
    commit(label, [{ op: 'add', path: pointer('assets', id), value: asset }]);
    return id;
  } catch (e) {
    toast(t('panel.couldNotImportName', { name: fileName, error: (e as Error).message }), 'error');
    return null;
  }
}

/** a route file (GPX, KML, GeoJSON; plan P7.3) brought in: read into the lines a map draws, its original kept beside; the asset's id */
export async function importTrack(file: File): Promise<string | null> {
  const kind = trackKind(file.name);
  if (!kind) return null;
  const stem = file.name.replace(/\.[^.]+$/, '');
  let read: TrackFile | StreetsFile;
  // an OpenStreetMap export is a street plan (plan P7.5), the rest routes
  try { read = kind === 'osm' ? readStreets(await file.text(), stem) : readTrack(await file.text(), kind, stem); }
  catch (e) { toast(t('panel.couldNotImportName', { name: file.name, error: (e as Error).message }), 'error'); return null; }
  const id = await importDataPair(file.name, file, (source) => ({ ...read, source }), kind === 'osm' ? 'streets' : 'route', t('tracks.importName', { name: read.name }));
  if (id && read.format === 'tramme/track') toast(t('tracks.imported', { name: read.name, lines: read.lines.length, points: read.points.length }), 'info', 8000);
  if (id && read.format === 'tramme/streets') toast(t('tracks.streets', { name: read.name, ways: Object.values(read.ways).reduce((n, l) => n + (l?.length ?? 0), 0) }), 'info', 8000);
  return id;
}

