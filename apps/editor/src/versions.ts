// The project's versions (plan C, L15, S8): named snapshots of the document kept beside it, the current document being the
// current version; made from the toolbar, from a gesture of the history, or by the editor itself (before a big change,
// after an hour of work, before going back to a version), each with its picture.

import { stringifyDoc, type Op, type TrammeDoc } from '@tramme/core';
import { api } from './api.ts';
import { requireFileProject, type FileProject } from './files.ts';
import { locale } from './i18n/index.ts';

// ── the project's versions: named points one can come back to ──
/** the saved document itself is the current version; the snapshots live beside it */
export const VERSIONS_INDEX = 'versions/index.json';
/** a version: its document's file, its label, when it was kept, its picture, and whether the editor made it on its own */
export interface Snap { file: string; label: string; at: string; thumb?: string; auto?: boolean }
/** at most, the versions a person names, and the ones the editor makes on its own (counted apart: these never push out those) */
export const NAMED_VERSIONS = 30, AUTO_VERSIONS = 10;
const validVersionFile = (file: unknown, ext = 'json'): file is string => typeof file === 'string' && new RegExp(`^versions/(?!index\\.json$)[a-z0-9][a-z0-9-]{0,80}\\.${ext}$`, 'i').test(file);

export async function listVersions(project: FileProject): Promise<Snap[]> {
  try {
    const r = await api.readText(project.id, VERSIONS_INDEX);
    requireFileProject(project);
    if (!r) return [];
    const j = JSON.parse(r.text) as { versions?: Snap[] };
    if (!Array.isArray(j.versions)) return [];
    return j.versions
      .filter((v): v is Snap => !!v && validVersionFile(v.file) && typeof v.label === 'string' && v.label.length <= 200 && typeof v.at === 'string' && v.at.length <= 64)
      .map((v) => ({ file: v.file, label: v.label, at: v.at, ...(validVersionFile(v.thumb, 'webp') ? { thumb: v.thumb } : {}), ...(v.auto === true ? { auto: true } : {}) }))
      .slice(0, NAMED_VERSIONS + AUTO_VERSIONS);
  } catch { requireFileProject(project); return []; }
}

/** the versions kept, newest first: the named ones up to their cap, the automatic ones up to theirs; and the ones pushed out */
export function keepVersions(list: Snap[]): { kept: Snap[]; dropped: Snap[] } {
  let named = 0, auto = 0;
  const kept: Snap[] = [], dropped: Snap[] = [];
  for (const v of list) {
    if (v.auto ? ++auto <= AUTO_VERSIONS : ++named <= NAMED_VERSIONS) kept.push(v);
    else dropped.push(v);
  }
  return { kept, dropped };
}

/** a version's files: its document, and its picture when it has one */
export const versionFiles = (v: Snap) => [v.file, ...(v.thumb ? [v.thumb] : [])];

/**
 * A document kept as a version, with a label (by default the moment it is kept) and a picture: one made for it, or
 * 'project' for the project's own picture of its last save (a version made on the way to a change, before the
 * change is drawn). The versions now, newest first.
 */
export async function addVersion(project: FileProject, doc: TrammeDoc, label?: string, opts: { auto?: boolean; thumb?: Blob | 'project' | null } = {}): Promise<Snap[]> {
  const id = project.id, now = new Date();
  const stem = `versions/${now.toISOString().replace(/[:.]/g, '-')}${opts.auto ? '-auto' : ''}`, file = `${stem}.json`;
  await api.write(id, file, stringifyDoc(doc), { type: 'application/json' });
  requireFileProject(project);
  let thumb: string | undefined;
  const picture = opts.thumb === 'project' ? await fetch(api.fileUrl(id, 'thumbnail.webp')).then((r) => (r.ok ? r.blob() : null)).catch(() => null) : opts.thumb;
  if (picture) {
    // a version without its picture is still a version: the picture is never worth failing it
    try { await api.write(id, `${stem}.webp`, picture, { type: 'image/webp' }); thumb = `${stem}.webp`; } catch { /* kept without */ }
    requireFileProject(project);
  }
  const prev = await listVersions(project);
  const stamp = now.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const made: Snap = { file, label: label ? `${stamp} · ${label}`.slice(0, 200) : stamp, at: now.toISOString(), ...(thumb ? { thumb } : {}), ...(opts.auto ? { auto: true } : {}) };
  const { kept, dropped } = keepVersions([made, ...prev]);
  await api.write(id, VERSIONS_INDEX, JSON.stringify({ versions: kept }), { type: 'application/json' });
  requireFileProject(project);
  // a version pushed out by its cap is deleted with its index row: its files would otherwise stay forever
  await Promise.all(dropped.flatMap(versionFiles).map((f) => api.removeFile(id, f).catch(() => {})));
  return kept;
}

/** a version taken out of the list, its files deleted; the versions left */
export async function removeVersion(project: FileProject, v: Snap): Promise<Snap[]> {
  const id = project.id;
  await Promise.all(versionFiles(v).map((f) => api.removeFile(id, f)));
  requireFileProject(project);
  const next = (await listVersions(project)).filter((x) => x.file !== v.file);
  await api.write(id, VERSIONS_INDEX, JSON.stringify({ versions: next }), { type: 'application/json' });
  requireFileProject(project);
  return next;
}

// ── the versions the editor makes on its own (plan S8.1) ──
/** layers taken out at once, from this many, make a change big: a version is kept before it */
const MANY_LAYERS = 3;
/**
 * Why a change is big enough to keep the film as it was before it, or null: the assistant's change (its source
 * starts `ai:`), several layers or a composition taken out at once.
 */
export function bigChange(ops: Op[], source: string): 'assistant' | 'removed' | null {
  if (source.startsWith('ai:')) return 'assistant';
  let layers = 0;
  for (const o of ops) {
    if (o.op !== 'remove') continue;
    const p = o.path.split('/');
    if (p[1] === 'compositions' && p.length === 3) return 'removed';
    if (p[1] === 'compositions' && p[3] === 'layers' && p.length === 5 && ++layers >= MANY_LAYERS) return 'removed';
  }
  return null;
}

/** the time of work that makes a version on its own, and the pause past which the time between two changes is not work (seconds) */
export const WORK_HOUR = 3600, WORK_PAUSE = 120;
/**
 * The work counted since the last automatic version: the time between two changes, each gap counted up to a pause
 * (a person away is not working). `due` once an hour of it is reached, the count then starting again.
 */
export function workTime(clock: { seconds: number; last: number | null }, now: number): { clock: { seconds: number; last: number }; due: boolean } {
  const seconds = clock.seconds + (clock.last === null ? 0 : Math.min(WORK_PAUSE, Math.max(0, now - clock.last)));
  return seconds >= WORK_HOUR ? { clock: { seconds: 0, last: now }, due: true } : { clock: { seconds, last: now }, due: false };
}
