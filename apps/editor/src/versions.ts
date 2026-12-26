// The project's versions (plan C, L15): named snapshots of the document kept beside it, the current document being the
// current version; made from the toolbar, or from a gesture of the history.

import { stringifyDoc, type TrammeDoc } from '@tramme/core';
import { api } from './api.ts';
import { requireFileProject, type FileProject } from './files.ts';
import { locale } from './i18n/index.ts';

// ── the project's versions: named points one can come back to ──
/** the saved document itself is the current version; the snapshots live beside it */
export const VERSIONS_INDEX = 'versions/index.json';
export interface Snap { file: string; label: string; at: string }
const validVersionFile = (file: unknown): file is string => typeof file === 'string' && /^versions\/(?!index\.json$)[a-z0-9][a-z0-9-]{0,80}\.json$/i.test(file);

export async function listVersions(project: FileProject): Promise<Snap[]> {
  try {
    const r = await api.readText(project.id, VERSIONS_INDEX);
    requireFileProject(project);
    if (!r) return [];
    const j = JSON.parse(r.text) as { versions?: Snap[] };
    return Array.isArray(j.versions) ? j.versions.filter((v): v is Snap => !!v && validVersionFile(v.file) && typeof v.label === 'string' && v.label.length <= 200 && typeof v.at === 'string' && v.at.length <= 64).slice(0, 30) : [];
  } catch { requireFileProject(project); return []; }
}

/** a document kept as a version, with a label (by default the moment it is kept); the versions now, newest first (30 at most) */
export async function addVersion(project: FileProject, doc: TrammeDoc, label?: string): Promise<Snap[]> {
  const id = project.id, now = new Date();
  const file = `versions/${now.toISOString().replace(/[:.]/g, '-')}.json`;
  await api.write(id, file, stringifyDoc(doc), { type: 'application/json' });
  requireFileProject(project);
  const prev = await listVersions(project);
  const stamp = now.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const next = [{ file, label: label ? `${stamp} · ${label}`.slice(0, 200) : stamp, at: now.toISOString() }, ...prev].slice(0, 30);
  await api.write(id, VERSIONS_INDEX, JSON.stringify({ versions: next }), { type: 'application/json' });
  requireFileProject(project);
  // a version pushed out by the cap is deleted with its index row: the file would otherwise stay forever
  await Promise.all(prev.filter((v) => !next.some((n) => n.file === v.file)).map((v) => api.removeFile(id, v.file).catch(() => {})));
  return next;
}
