// Every text of the film in one list (plan I15): the texts of the layers of every composition, the words inside a
// layer's data (a chart's labels, a conversation's lines), the parameters and defaults of the components, and the
// words of the transcriptions the captions read. Each with where it is (its composition, its layer, its instant), so
// a name repeated in ten places is found, replaced in one operation (one undo), or sent out as a CSV for a reading
// or a translation and taken back.

import { isRuns, pointer, replaceWords, type Op, type Registry, type TextRun, type TrammeDoc, type Transcript } from '@tramme/core';
import { parseCsv } from '../../../plugins/charts.js';
import { saveTranscript } from './caption-edit.ts';

export interface FilmText {
  /** what names it in a CSV: where it lives in the document (a JSON pointer), or the transcription and its word */
  key: string;
  compId: string;
  layerId?: string;
  /** the layer's name, or the component's */
  layer: string;
  /** the property, the data's field, the parameter */
  field: string;
  text: string;
  /** when it shows: the layer's in point in its composition (s) */
  t: number;
  /** where it is written: a JSON pointer to the value in the document */
  path?: string;
  /** a transcription's words (captions): the asset and the word's place */
  transcript?: string;
  word?: number;
}

/** properties of the string type that hold no words to read (codes, units, settings) */
const NOT_WORDS = new Set(['from', 'to', 'currency', 'unit', 'bullet', 'features', 'src', 'url', 'code', 'format', 'expression', 'glsl', 'source', 'shader', 'axes', 'path']);
/** in a layer's data (a JSON property): the fields whose strings are words */
const WORD_FIELDS = new Set(['label', 'text', 'title', 'who', 'name', 'caption', 'subtitle', 'sub', 'item', 'line', 'message', 'note', 'description']);
const hasWords = (s: string) => /\p{L}/u.test(s);

/** a text value's words: a string, runs, or the static value or keys around either */
function textOf(v: unknown): string | null {
  if (typeof v === 'string') return v;
  if (isRuns(v)) return v.map((r) => r.text).join('');
  if (v && typeof v === 'object' && '$v' in (v as object)) return textOf((v as { $v: unknown }).$v);
  return null;
}

/** a text value with f applied to each of its strings: its runs one by one, its static value, its keys */
export function mapText(v: unknown, f: (s: string) => string): unknown {
  if (typeof v === 'string') return f(v);
  if (isRuns(v)) return v.map((r: TextRun) => ({ ...r, text: f(r.text) }));
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    if ('$v' in o) return { ...o, $v: mapText(o.$v, f) };
    if (Array.isArray(o.$k)) return { ...o, $k: o.$k.map((k) => (k && typeof k === 'object' ? { ...(k as object), v: mapText((k as { v: unknown }).v, f) } : k)) };
  }
  return v;
}

/** the strings with words inside a layer's data, each with its pointer below the property */
function dataStrings(v: unknown, at: string[] = [], field = ''): { path: string[]; text: string; field: string }[] {
  if (typeof v === 'string') return WORD_FIELDS.has(field) && hasWords(v) ? [{ path: at, text: v, field }] : [];
  if (Array.isArray(v)) return v.flatMap((x, i) => dataStrings(x, [...at, String(i)], field));
  if (v && typeof v === 'object') return Object.entries(v as Record<string, unknown>).flatMap(([k, x]) => dataStrings(x, [...at, k], k));
  return [];
}

/** every text of the film, composition by composition, layer by layer, then the transcriptions' words */
export function filmTexts(doc: TrammeDoc, reg: Registry, transcriptOf: (asset: string) => Transcript | null | undefined = () => null): FilmText[] {
  const out: FilmText[] = [], read = new Set<string>();
  for (const [compId, comp] of Object.entries(doc.compositions)) {
    // a component's own parameters: their defaults
    for (const [name, prm] of Object.entries(comp.params ?? {})) {
      if (typeof prm.default === 'string' && hasWords(prm.default)) out.push({ key: pointer('compositions', compId, 'params', name, 'default'), compId, layer: comp.name ?? compId, field: prm.label ?? name, text: prm.default, t: 0, path: pointer('compositions', compId, 'params', name, 'default') });
    }
    for (const [layerId, layer] of Object.entries(comp.layers)) {
      // a node of a module not loaded here: its properties read by what they hold
      let node: { props: Record<string, { type: string; label?: string }> };
      try { node = reg.node(layer.type); } catch { node = { props: Object.fromEntries(Object.entries(layer.props ?? {}).map(([k, v]) => [k, { type: k === 'transcript' ? 'asset' : textOf(v) !== null ? 'string' : 'json' }])) }; }
      const name = layer.name ?? layerId, t = layer.in ?? 0, base = ['compositions', compId, 'layers', layerId];
      const props = (layer.props ?? {}) as Record<string, unknown>;
      for (const [k, def] of Object.entries(node.props)) {
        const v = props[k];
        if (v === undefined) continue;
        if ((def.type === 'text' || def.type === 'string') && !NOT_WORDS.has(k)) {
          const s = textOf(v);
          if (s && hasWords(s)) out.push({ key: pointer(...base, 'props', k), compId, layerId, layer: name, field: def.label ?? k, text: s, t, path: pointer(...base, 'props', k) });
        } else if (def.type === 'json') {
          for (const d of dataStrings(v)) out.push({ key: pointer(...base, 'props', k, ...d.path), compId, layerId, layer: name, field: `${def.label ?? k} · ${d.field}`, text: d.text, t, path: pointer(...base, 'props', k, ...d.path) });
        } else if (def.type === 'asset' && k === 'transcript' && typeof v === 'string' && !read.has(v)) {
          // the words a caption layer reads, once for each transcription
          read.add(v);
          const tr = transcriptOf(v);
          tr?.words.forEach((w, i) => { if (hasWords(w.w)) out.push({ key: `transcript:${v}:${i}`, compId, layerId, layer: name, field: 'transcript', text: w.w, t: t + w.s, transcript: v, word: i }); });
        }
      }
      // an instance of a component: the words it gives its parameters
      for (const [pn, pv] of Object.entries(layer.params ?? {})) {
        const s = textOf(pv);
        if (s && hasWords(s)) out.push({ key: pointer(...base, 'params', pn), compId, layerId, layer: name, field: pn, text: s, t, path: pointer(...base, 'params', pn) });
      }
    }
  }
  return out;
}

export interface FindOptions { matchCase?: boolean; wholeWord?: boolean }

/** what a search finds: the words as typed, in their case or any, whole or inside others */
export function findPattern(find: string, o: FindOptions = {}): RegExp | null {
  if (!find) return null;
  const esc = find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(o.wholeWord ? `(?<![\\p{L}\\p{N}_])${esc}(?![\\p{L}\\p{N}_])` : esc, `gu${o.matchCase ? '' : 'i'}`);
}

/** the texts a search finds */
export const findTexts = (list: FilmText[], find: string, o: FindOptions = {}) => {
  const re = findPattern(find, o);
  return re ? list.filter((x) => { re.lastIndex = 0; return re.test(x.text); }) : [];
};

/** a value at a JSON pointer of the document */
function at(doc: TrammeDoc, path: string): unknown {
  return path.split('/').slice(1).map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~')).reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), doc);
}

/**
 * A search replaced in all the texts it finds: the operations on the document (one change, so one undo), and the
 * transcriptions to write again with their new words (each saved as a new file, its asset pointed to it by an op
 * of the same change). A transcription's words are replaced whole, as words.
 */
export function replaceTexts(doc: TrammeDoc, list: FilmText[], find: string, by: string, o: FindOptions = {}, transcriptOf: (asset: string) => Transcript | null | undefined = () => null): { ops: Op[]; transcripts: Map<string, Transcript>; count: number } {
  const re = findPattern(find, o), ops: Op[] = [], transcripts = new Map<string, Transcript>();
  let count = 0;
  if (!re) return { ops, transcripts, count };
  const done = new Set<string>();
  for (const x of list) {
    if (x.path && !done.has(x.path)) {
      done.add(x.path);
      let n = 0;
      const value = mapText(at(doc, x.path), (s) => s.replace(re, () => { n++; return by; }));
      if (n) { ops.push({ op: 'replace', path: x.path, value }); count += n; }
    } else if (x.transcript && !transcripts.has(x.transcript) && !done.has(`t:${x.transcript}`)) {
      done.add(`t:${x.transcript}`);
      const tr = transcriptOf(x.transcript);
      if (!tr) continue;
      const r = replaceWords(tr.words, find, by, { caseSensitive: !!o.matchCase });
      if (r.count) { transcripts.set(x.transcript, { ...tr, words: r.words }); count += r.count; }
    }
  }
  return { ops, transcripts, count };
}

/**
 * One text set to new words where it lives: a value of the document (runs keep the first run's style, as the words
 * may no longer fall in the same runs), or a word of a transcription. The transcriptions map carries the words of
 * those already changed in the same change.
 */
export function setTextOps(doc: TrammeDoc, x: FilmText, next: string, transcriptOf: (asset: string) => Transcript | null | undefined = () => null, transcripts = new Map<string, Transcript>()): { ops: Op[]; transcripts: Map<string, Transcript> } {
  if (x.path) {
    const v = at(doc, x.path);
    return { ops: [{ op: 'replace', path: x.path, value: isRuns(v) ? [{ ...v[0], text: next }] : mapText(v, () => next) }], transcripts };
  }
  if (x.transcript && x.word !== undefined) {
    const tr = transcripts.get(x.transcript) ?? transcriptOf(x.transcript);
    if (tr) transcripts.set(x.transcript, { ...tr, words: tr.words.map((w, i) => (i === x.word ? { ...w, w: next } : w)) });
  }
  return { ops: [], transcripts };
}

/** a CSV field written: quoted when it must be */
export const csvField = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** the texts as a CSV for a reading or a translation: where, what, and an empty column for the new words */
export function textsCsv(list: FilmText[]): string {
  const rows = [['key', 'composition', 'layer', 'field', 'time', 'text', 'new text'], ...list.map((x) => [x.key, x.compId, x.layer, x.field, x.t.toFixed(2), x.text, ''])];
  return `${rows.map((r) => r.map(csvField).join(',')).join('\n')}\n`;
}

/**
 * A CSV taken back: each row whose new text differs from the text, applied where its key says (one change). A row
 * whose text no longer matches the film's is left as it is and counted, so words changed since are not lost.
 */
export function textsFromCsv(doc: TrammeDoc, list: FilmText[], csv: string, transcriptOf: (asset: string) => Transcript | null | undefined = () => null): { ops: Op[]; transcripts: Map<string, Transcript>; applied: number; stale: number } {
  const rows = parseCsv(csv) as string[][], head = rows[0] ?? [];
  const ki = head.indexOf('key'), ti = head.indexOf('text'), ni = head.indexOf('new text');
  const byKey = new Map(list.map((x) => [x.key, x])), ops: Op[] = [], transcripts = new Map<string, Transcript>();
  let applied = 0, stale = 0;
  if (ki < 0 || ni < 0) return { ops, transcripts, applied, stale };
  for (const r of rows.slice(1)) {
    const x = byKey.get(r[ki]), next = r[ni];
    if (!x || next === undefined || next === '' || next === x.text) continue;
    if (ti >= 0 && r[ti] !== x.text) { stale++; continue; }
    const one = setTextOps(doc, x, next, transcriptOf, transcripts);
    ops.push(...one.ops);
    applied++;
  }
  return { ops, transcripts, applied, stale };
}

/** a change's operations with its transcriptions written: each saved as a new file, its asset pointed to it, all one change */
export async function textChangeOps(doc: TrammeDoc, r: { ops: Op[]; transcripts: Map<string, Transcript> }, write: (path: string, body: Blob) => Promise<string>): Promise<Op[]> {
  const files: Op[] = [];
  for (const [asset, tr] of r.transcripts) files.push(await saveTranscript(doc, asset, tr, write));
  return [...r.ops, ...files];
}
