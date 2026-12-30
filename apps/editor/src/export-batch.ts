// Several files from one export (plan D14): a file per section between two
// markers, per scene, per composition, per format of the film (plan S5.3), or per language (the compositions the
// localize pack made for each language). Each file is named from a pattern,
// {project}-{composition}-{format}-{size}-{language}-{date}-{n}, shown before
// the export, and made a name every system takes (Windows' forbidden characters
// and reserved names included).

import { rowLabel, versionsSetting, type TrammeDoc } from '@tramme/core';
import { scenesOf } from './scenes.ts';
import { familyOf } from './format-links.ts';

export type BatchBy = 'markers' | 'scenes' | 'comps' | 'formats' | 'languages' | 'rows';
export const BATCH_BY: BatchBy[] = ['markers', 'scenes', 'comps', 'formats', 'languages', 'rows'];

export interface BatchItem {
  /** what the list shows, and the {section} of the name */
  label: string;
  compId: string;
  /** the part of the composition, seconds; the whole of it when none */
  range?: [number, number];
  /** the language of a language version, as its composition says it */
  language?: string;
  /** the row of the versions' table this file is the version of (plan P8.3), and its values for the file's name */
  row?: number;
  values?: Record<string, unknown>;
}

/** a part shorter than this is not a file (two markers on one moment) */
const MIN = 1e-3;

/** the files one export makes, for a composition, cut the way asked; `rows` the versions' table's, for a file per row */
export function batchItems(doc: TrammeDoc, compId: string, by: BatchBy, rows: Record<string, unknown>[] = []): BatchItem[] {
  const c = doc.compositions[compId];
  if (!c) return [];
  // a version of the film per row of the versions' table (plan P8.3)
  if (by === 'rows') return versionsSetting(doc) ? rows.map((r, i) => ({ label: rowLabel(r, i), compId, row: i, values: r })) : [];
  if (by === 'markers') {
    // from the start to the first marker, from each to the next, from the last to the end (the export's in and out marks aside)
    const times = [...new Set((c.markers ?? []).filter((m) => m.kind !== 'in' && m.kind !== 'out' && m.t > MIN && m.t < c.duration - MIN).map((m) => +m.t.toFixed(4)))].sort((a, b) => a - b);
    if (!times.length) return [];
    const edges = [0, ...times, c.duration];
    const named = new Map((c.markers ?? []).map((m) => [+m.t.toFixed(4), m.label || '']));
    return edges.slice(0, -1).map((from, i) => ({ label: named.get(from) || (i === 0 ? 'start' : `${from.toFixed(2)}s`), compId, range: [from, edges[i + 1]] as [number, number] })).filter((x) => x.range[1] - x.range[0] > MIN);
  }
  if (by === 'scenes') {
    const scenes = scenesOf(doc, compId);
    if (scenes.length < 2) return [];
    // a scene that is a composition of its own is exported whole, as itself
    return scenes.map((s) => (s.comp && doc.compositions[s.comp] ? { label: s.name, compId: s.comp } : { label: s.name, compId, range: [s.from, s.to] as [number, number] }));
  }
  if (by === 'comps') return Object.entries(doc.compositions).map(([id, x]) => ({ label: x.name || id, compId: id }));
  // the film and its linked formats (plan S5.3)
  if (by === 'formats') return familyOf(doc, compId).map((id) => ({ label: doc.compositions[id].name || id, compId: id }));
  // the language versions: "Film · Español", made as <id>-<code> beside the original
  const versions = Object.entries(doc.compositions).filter(([id, x]) => id.startsWith(`${compId}-`) && (x.name ?? '').startsWith(`${c.name} · `));
  if (!versions.length) return [];
  return [{ label: c.name || compId, compId }, ...versions.map(([id, x]) => ({ label: x.name || id, compId: id, language: (x.name ?? '').slice(c.name.length + 3) }))];
}

export const DEFAULT_NAME_PATTERN = '{project}-{composition}-{size}-{n}';

/** the words a pattern takes, English or French */
const ALIASES: Record<string, string> = { projet: 'project', taille: 'size', langue: 'language', scene: 'section', scène: 'section' };

/** characters no file name may hold on Windows: the separators become dashes, the rest (and the control characters) go */
const SEPARATORS = /[:/\\|]/g;
const FORBIDDEN = /[<>"?*\u0000-\u001f]/g;
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

/** a name every system takes: forbidden characters out, no reserved name, no dot or space at the end, 150 characters at most */
export function safeFileName(name: string): string {
  let s = name.replace(SEPARATORS, '-').replace(FORBIDDEN, '').replace(/\s+/g, ' ').replace(/-{2,}/g, '-').replace(/^[-\s.]+|[-\s.]+$/g, '');
  if (!s) s = 'export';
  if (RESERVED.test(s)) s = `_${s}`;
  return s.slice(0, 150).replace(/[\s.]+$/, '');
}

/** the names of the files, from a pattern: an empty value takes its dash with it; two files never share a name */
export function fileNames(pattern: string, items: { vars: Record<string, unknown> }[]): string[] {
  const used = new Map<string, number>();
  const width = String(items.length).length;
  return items.map(({ vars }, i) => {
    const all: Record<string, string> = { n: String(i + 1).padStart(Math.max(2, width), '0') };
    // a key as the pattern writes it, whatever its case (a column's {Prénom} or {prénom})
    for (const [k, v] of Object.entries(vars)) if ((typeof v === 'string' && v !== '') || typeof v === 'number') all[k.toLowerCase()] = String(v);
    const filled = pattern.replace(/\{([^{}]+)\}/g, (_, key: string) => {
      const k = key.trim().toLowerCase();
      return all[ALIASES[k] ?? k] ?? '';
    });
    const name = safeFileName(filled);
    const seen = used.get(name.toLowerCase()) ?? 0;
    used.set(name.toLowerCase(), seen + 1);
    return seen ? `${name}-${seen + 1}` : name;
  });
}

/** today as a file name has it: 2026-12-24 */
export const fileDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
