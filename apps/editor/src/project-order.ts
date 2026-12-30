// How the home screen orders and filters the person's projects (plan S3.2): favourites first, then by the order
// chosen (the latest change, the name, the length, the format); a folder, a tag and the words searched narrow the list.

import type { Manifest } from '@tramme/project';

export type ProjectSort = 'date' | 'name' | 'length' | 'format';
export const PROJECT_SORTS: ProjectSort[] = ['date', 'name', 'length', 'format'];
/** the folder filter: every project, those in no folder, or one folder by name */
export const ALL = '*', NONE = '';

/** a film's shape, for the order by format: upright first, then square, then wide; the same shape by size */
const shape = (m: Manifest) => {
  const w = m.width ?? 16, h = m.height ?? 9, r = w / h;
  return [r < 0.95 ? 0 : r <= 1.05 ? 1 : 2, -(w * h)] as const;
};

export function sortProjects(list: Manifest[], by: ProjectSort): Manifest[] {
  const name = (a: Manifest, b: Manifest) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
  const order = (a: Manifest, b: Manifest): number => {
    if (by === 'name') return name(a, b);
    if (by === 'length') return (b.duration ?? 0) - (a.duration ?? 0) || name(a, b);
    if (by === 'format') { const [sa, za] = shape(a), [sb, zb] = shape(b); return sa - sb || za - zb || name(a, b); }
    return b.modified.localeCompare(a.modified);
  };
  return [...list].sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite) || order(a, b));
}

export interface ProjectFilter { query?: string; folder?: string; tag?: string | null }

export function filterProjects(list: Manifest[], f: ProjectFilter): Manifest[] {
  const q = f.query?.trim().toLowerCase();
  return list.filter((m) => (!q || m.name.toLowerCase().includes(q) || m.tags?.some((t) => t.toLowerCase().includes(q)))
    && (f.folder === undefined || f.folder === ALL || (m.folder ?? NONE) === f.folder)
    && (!f.tag || !!m.tags?.some((t) => t.toLowerCase() === f.tag!.toLowerCase())));
}

/** the folders in use, by name */
export const foldersOf = (list: Manifest[]) => [...new Set(list.map((m) => m.folder).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b));

/** the tags in use, the most used first, each once whatever its case */
export function tagsOf(list: Manifest[]): string[] {
  const n = new Map<string, { tag: string; count: number }>();
  for (const m of list) for (const t of m.tags ?? []) { const k = t.toLowerCase(), x = n.get(k); if (x) x.count++; else n.set(k, { tag: t, count: 1 }); }
  return [...n.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)).map((x) => x.tag);
}

/** a size in bytes as people read it */
export function sizeText(bytes: number, lang = 'en'): string {
  const units = ['B', 'kB', 'MB', 'GB'];
  let v = bytes, i = 0;
  while (v >= 1000 && i < units.length - 1) { v /= 1000; i++; }
  return `${new Intl.NumberFormat(lang, { maximumFractionDigits: v < 10 && i > 0 ? 1 : 0 }).format(v)} ${units[i]}`;
}
