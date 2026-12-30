// A video per row (plan P8): a table chosen for the versions, each of its rows one version of the film. A column
// reads as a variable of the project, so {{firstName}} writes the row's first name (plan I13); a column named like a
// picture, a video or a sound of the project (the stand-in, « photo ») puts the row's own file in its place, so
// every layer showing it shows the row's. The film itself is not touched: each version is the document as that row
// makes it.

import { foldWord as fold } from './spoken.ts';
import { projectVariables, tableRows, type ProjectVariable } from './text-fields.ts';
import { runChecks, type QualityIssue } from './checks.ts';
import type { Registry } from './registry.ts';
import type { TrammeDoc } from './types.ts';

/** what meta.versions holds: the data asset whose rows are the versions */
export interface VersionsSetting { data: string }

/** the versions' table, as the project chose it; null without one */
export function versionsSetting(doc: Pick<TrammeDoc, 'meta' | 'assets'>): VersionsSetting | null {
  const v = (doc.meta as { versions?: unknown })?.versions as VersionsSetting | undefined;
  return v && typeof v === 'object' && typeof v.data === 'string' && doc.assets[v.data] ? v : null;
}

/** the rows of the versions' table, read with `data`; empty without a table or with no rows */
export function versionRows(doc: Pick<TrammeDoc, 'meta' | 'assets'>, data: (assetId: string) => unknown): Record<string, unknown>[] {
  const s = versionsSetting(doc);
  const rows = s ? tableRows(data(s.data)) : null;
  return (rows ?? []).filter((r): r is Record<string, unknown> => !!r && typeof r === 'object' && !Array.isArray(r));
}

const SWAPPED = new Set(['image', 'video', 'audio']);
const present = (v: unknown) => v !== undefined && v !== null && v !== '';

/** where a row's value says a file is: an asset of the project by its id, name or file name, else a path in the project */
function srcOf(doc: TrammeDoc, value: string, type: string): string {
  const want = fold(value);
  for (const [id, a] of Object.entries(doc.assets)) {
    if (a.type !== type) continue;
    const file = a.src.split('/').pop() ?? '';
    if (fold(id) === want || fold(a.name ?? '') === want || fold(file) === want || fold(file.replace(/\.[^.]+$/, '')) === want) return a.src;
  }
  return /^(https?:|data:|blob:|assets\/|sources\/)/i.test(value) ? value : `assets/${value.replace(/^\.?\/+/, '')}`;
}

/** the stand-ins a table's columns replace: a picture, a video or a sound whose id or name is a column's */
export function rowStandIns(doc: TrammeDoc, columns: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const col of columns) {
    const want = fold(col);
    const hit = Object.entries(doc.assets).find(([id, a]) => SWAPPED.has(a.type) && (fold(id) === want || fold(a.name ?? '') === want));
    if (hit) out[col] = hit[0];
  }
  return out;
}

/**
 * The document as one row makes it: each column a variable's value (its sample kept), each stand-in's file the
 * row's. The document given is left as it is.
 */
export function docForRow(doc: TrammeDoc, row: Record<string, unknown>): TrammeDoc {
  const variables: Record<string, ProjectVariable> = { ...projectVariables(doc) };
  for (const [k, v] of Object.entries(row)) {
    if (!present(v) || typeof v === 'object') continue;
    const had = variables[k];
    variables[k] = had && typeof had === 'object' ? { ...had, value: v as string | number } : (v as string | number);
  }
  const assets = { ...doc.assets };
  for (const [col, id] of Object.entries(rowStandIns(doc, Object.keys(row)))) {
    const v = row[col];
    if (!present(v) || typeof v === 'object') continue;
    const { hash: _hash, ...rest } = assets[id] as typeof assets[string] & { hash?: string };
    assets[id] = { ...rest, src: srcOf(doc, String(v), assets[id].type) };
  }
  return { ...doc, meta: { ...doc.meta, variables }, assets };
}

/** a row's short name, for a list or a file: its first value that is text, else its place */
export function rowLabel(row: Record<string, unknown>, i: number): string {
  const first = Object.values(row).find((v) => typeof v === 'string' && v.trim());
  return first ? String(first).trim() : `${i + 1}`;
}

// ── every row checked (plan P8.2) ────────────────────────────
/** the checks a row's version goes through: a text with a value missing, out of the safe area, over another, too small */
export const ROW_CHECKS = ['text-fields', 'safe-zone', 'text-overlap', 'text-size'] as const;

export interface RowIssues { row: number; label: string; issues: QualityIssue[]; failed?: string }

/** the text checks run on each row's version: the rows that have a warning, with them; a row that could not be checked says why */
export async function checkRows(doc: TrammeDoc, registry: Registry, rows: Record<string, unknown>[], o: { compId?: string; data?: (assetId: string) => unknown; step?: number } = {}): Promise<RowIssues[]> {
  const out: RowIssues[] = [];
  for (let i = 0; i < rows.length; i++) {
    try {
      const issues = (await runChecks(docForRow(doc, rows[i]), registry, o.compId ?? doc.root, { only: [...ROW_CHECKS], data: o.data, step: o.step ?? 0.5 })).filter((x) => x.severity === 'warning');
      if (issues.length) out.push({ row: i, label: rowLabel(rows[i], i), issues });
    } catch (e) { out.push({ row: i, label: rowLabel(rows[i], i), issues: [], failed: (e as Error).message }); }
  }
  return out;
}
