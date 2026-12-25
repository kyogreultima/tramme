// What the font picker lists (plan I4): the project's families, and the families a search finds, by name or by the
// letters typed.

import type { TrammeDoc } from '@tramme/core';
import type { Catalogue, Typeface } from './catalogue.ts';
import { scriptsOf, searchTypefaces } from './search.ts';

export interface Family { family: string; asset?: string; font?: Typeface }

/** the project's fonts, a family each (its regular asset first) */
export function projectFamilies(doc: TrammeDoc): Family[] {
  const by = new Map<string, string[]>();
  for (const [id, a] of Object.entries(doc.assets)) if (a.type === 'font' && !a.reference) { const f = a.family || id; by.set(f, [...(by.get(f) ?? []), id]); }
  return [...by].map(([family, ids]) => ({ family, asset: ids.find((id) => /(^|\D)400(\D|$)|-\d+-\d+/.test(String(doc.assets[id].weight ?? ''))) ?? ids[0] }));
}

/** the families a search finds: by the letters typed when they are not Latin (the families that cover them), else by name */
export function findFamilies(catalogue: Catalogue | null, project: Family[], query: string): Family[] {
  const q = query.trim();
  if (!q) return [];
  const scripts = scriptsOf(q).filter((s) => s !== 'latin');
  const named = (f: string) => f.toLowerCase().includes(q.toLowerCase());
  const mine = scripts.length ? [] : project.filter((p) => named(p.family));
  const theirs = !catalogue ? [] : scripts.length
    ? searchTypefaces(catalogue, '', { text: q, count: 30 }).found.map((x) => x.font)
    : catalogue.fonts.filter((f) => named(f.family)).slice(0, 30);
  return [...mine, ...theirs.filter((f) => !mine.some((m) => m.family === f.family)).map((font) => ({ family: font.family, font, asset: project.find((p) => p.family === font.family)?.asset }))];
}

