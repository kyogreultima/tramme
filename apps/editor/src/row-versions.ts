// A video per row in the editor (plan P8): the versions' table read once it is chosen, a row picked for the preview,
// and the document each row makes (core row-versions.ts). The preview alone draws the row's version; the film edited
// stays the one with its samples.

import { computed, effect, signal } from '@preact/signals';
import { docForRow, rowLabel, tableRows, versionsSetting, type Op, type TrammeDoc } from '@tramme/core';
import { fileProject } from './files.ts';
import { readProjectText } from './plugins/read-project-text.ts';
import { S, screenRow } from './state.ts';

/** the rows of the versions' table, as last read: [] without a table */
export const versionTable = signal<Record<string, unknown>[]>([]);
/** the row the preview shows (from 0), or null for the film with its samples */
export const versionRow = signal<number | null>(null);

let reading = '';
/** the versions' table read again when the project chooses another one, or when its file changes (a reload) */
export async function readVersionTable(doc: TrammeDoc | null = S.doc.peek()): Promise<void> {
  const s = doc ? versionsSetting(doc) : null, src = s && doc ? doc.assets[s.data]?.src : undefined;
  const key = `${S.project.peek()?.id ?? ''}:${src ?? ''}:${S.version.peek()}`;
  if (key === reading) return;
  reading = key;
  if (!src) { versionTable.value = []; versionRow.value = null; return; }
  try {
    const text = await readProjectText(fileProject().id, src);
    if (reading !== key) return;
    const rows = tableRows(JSON.parse(text ?? 'null')) ?? [];
    versionTable.value = rows.filter((r): r is Record<string, unknown> => !!r && typeof r === 'object' && !Array.isArray(r));
  } catch { if (reading === key) versionTable.value = []; }
  if (versionRow.peek() !== null && versionRow.peek()! >= versionTable.peek().length) versionRow.value = null;
}
if (typeof window !== 'undefined') effect(() => { const doc = S.doc.value; void (doc && versionsSetting(doc)?.data); void S.version.value; void readVersionTable(doc); });

/** the document the preview draws for the row picked: the row's version, else the document as it is */
export function previewForRow(doc: TrammeDoc): TrammeDoc {
  const i = versionRow.value, rows = versionTable.value;
  return doc && i !== null && rows[i] && versionsSetting(doc) ? docForRow(doc, rows[i]) : doc;
}

/** the rows' short names, for the stepper and the lists */
export const versionLabels = computed(() => versionTable.value.map((r, i) => rowLabel(r, i)));

/** the operation that chooses the versions' table (or none) */
export function versionsOps(doc: TrammeDoc, assetId: string | null): Op[] {
  const had = (doc.meta as { versions?: unknown }).versions !== undefined;
  if (!assetId) return had ? [{ op: 'remove', path: '/meta/versions' }] : [];
  return [{ op: had ? 'replace' : 'add', path: '/meta/versions', value: { data: assetId } }];
}

// the preview's hook: set once, read by screenDoc whenever a row is picked
if (typeof window !== 'undefined') screenRow.value = previewForRow;
