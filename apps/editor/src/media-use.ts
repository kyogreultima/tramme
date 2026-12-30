// Where a medium is used, which media nothing uses, and which files changed elsewhere (plan N14). A medium is used
// when its id stands anywhere outside the media list: a layer's prop, an effect's source, a token, a plugin, or
// quoted in an expression. What is made from it (its lighter copy, its transcription) goes with it when nothing else
// uses that either.

import { transcriptIdOf, type TrammeDoc } from '@tramme/core';

/** whether `value` (any JSON) names the asset `id`: a string that is the id, or an expression that quotes it */
export function mentions(value: unknown, id: string): boolean {
  if (typeof value === 'string') return value === id || value.includes(`'${id}'`) || value.includes(`"${id}"`) || value.includes(`\`${id}\``);
  if (Array.isArray(value)) return value.some((v) => mentions(v, id));
  if (value && typeof value === 'object') return Object.values(value).some((v) => mentions(v, id));
  return false;
}

export interface Use { compId: string; layerId: string; name: string }

/** the layers that show, play or read the asset, composition by composition */
export function assetUses(doc: TrammeDoc, id: string): Use[] {
  const out: Use[] = [];
  for (const [compId, c] of Object.entries(doc.compositions)) {
    for (const layerId of Object.keys(c.layers)) {
      const l = c.layers[layerId];
      if (mentions(l, id)) out.push({ compId, layerId, name: l.name ?? layerId });
    }
  }
  return out;
}

/** whether anything but the media list names the asset: the compositions, the tokens, the plugins */
const usedOutsideAssets = (doc: TrammeDoc, id: string) =>
  mentions(doc.compositions, id) || mentions(doc.tokens, id) || mentions(doc.plugins ?? [], id) || mentions(doc.meta, id);

const MEDIA = new Set(['image', 'video', 'audio']);

/**
 * The media nothing uses (pictures, videos, sounds; a reference kept on purpose stays), with what is made from them
 * (their lighter copy, their transcription, an analysis naming them) when nothing uses that either.
 */
export function unusedMedia(doc: TrammeDoc): string[] {
  const out = new Set<string>();
  for (const [id, a] of Object.entries(doc.assets)) if (MEDIA.has(a.type) && !a.reference && !usedOutsideAssets(doc, id)) out.add(id);
  for (const id of [...out]) {
    for (const [other, a] of Object.entries(doc.assets)) {
      if (out.has(other) || usedOutsideAssets(doc, other)) continue;
      if (other === transcriptIdOf(id) || mentions(a, id)) out.add(other);
    }
  }
  // a medium another kept medium still names (a video's lighter copy) is kept
  for (const id of [...out]) if (Object.entries(doc.assets).some(([other, a]) => !out.has(other) && mentions(a, id))) out.delete(id);
  return [...out];
}

/** the files the media given hold, and their size in bytes as the project lists them */
export function gatherPlan(doc: TrammeDoc, ids: string[], files: { path: string; size: number }[]): { paths: string[]; bytes: number } {
  const kept = new Set(Object.entries(doc.assets).filter(([id]) => !ids.includes(id)).map(([, a]) => a.src).filter(Boolean));
  const paths = [...new Set(ids.map((id) => doc.assets[id]?.src).filter((p): p is string => !!p && !kept.has(p) && !/^[a-z]+:/i.test(p)))];
  const size = new Map(files.map((f) => [f.path, f.size]));
  return { paths, bytes: paths.reduce((n, p) => n + (size.get(p) ?? 0), 0) };
}

/** the media whose file changed since `seen` (path → etag), as the project lists them now; `seen` brought up to date */
export function changedMedia(doc: TrammeDoc, seen: Map<string, string>, files: { path: string; etag: string }[]): string[] {
  const now = new Map(files.map((f) => [f.path, f.etag])), out: string[] = [];
  for (const [id, a] of Object.entries(doc.assets)) {
    if (!MEDIA.has(a.type) || !a.src) continue;
    const before = seen.get(a.src), etag = now.get(a.src);
    if (before !== undefined && etag !== undefined && before !== etag) out.push(id);
  }
  for (const [p, e] of now) seen.set(p, e);
  return out;
}
