// The fields of a template (plan S2): what the person fills in, in the order of the film. A document may declare them
// (meta.fields); one that does not shows its own: its texts, its pictures and logo, its music, its brand colours and
// its length. Each field resolved for the panel: what it is, its moment in the film, where its value is written.

import { pointer, staticValue, type Op, type Registry, type TemplateField, type TrammeDoc } from '@tramme/core';
import { filmTexts } from './film-texts.ts';

/** the brand colours a person changes first, in that order */
const BRAND = ['accent', 'plate', 'ink', 'accent2'];

export interface ResolvedField {
  field: TemplateField;
  /** when it first shows (s); the colours, the music and the length, which run through the film, at its end */
  at: number;
  /** text: the words now, their path in the document; image, logo, music: the asset; colour: the token's value */
  text?: string;
  path?: string;
  /** a text past its advised length */
  long?: boolean;
}

/** the advised length of a template's text: room to say a little more than the sample, never less than a short line */
export const advisedLength = (sample: string) => Math.max(14, Math.round(sample.length * 1.6));

/** the fields a film shows when it declares none: its texts (of the root composition), pictures, logo, music, brand colours, length */
export function derivedFields(doc: TrammeDoc, reg: Registry): TemplateField[] {
  const root = doc.compositions[doc.root], out: { f: TemplateField; at: number }[] = [];
  for (const x of filmTexts(doc, reg)) {
    const m = x.path?.match(/^\/compositions\/[^/]+\/layers\/[^/]+\/props\/([^/]+)$/);
    if (x.compId !== doc.root || !x.layerId || !m) continue;
    out.push({ f: { kind: 'text', layer: x.layerId, ...(m[1] !== 'text' ? { prop: m[1] } : {}), max: advisedLength(x.text) }, at: x.t });
  }
  // a picture or a sound once, where it first shows
  const seen = new Map<string, number>();
  for (const l of Object.values(root?.layers ?? {})) {
    for (const v of Object.values((l.props ?? {}) as Record<string, unknown>)) {
      const id = staticValue(v);
      if (typeof id === 'string' && doc.assets[id] && (doc.assets[id].type === 'image' || doc.assets[id].type === 'audio')) seen.set(id, Math.min(seen.get(id) ?? Infinity, l.in ?? 0));
    }
  }
  for (const [id, at] of seen) {
    const a = doc.assets[id];
    out.push({ f: a.type === 'audio' ? { kind: 'music', asset: id } : /logo/i.test(id) ? { kind: 'logo', asset: id } : { kind: 'image', asset: id }, at: a.type === 'audio' ? Infinity : at });
  }
  for (const name of BRAND) if (doc.tokens[name]?.type === 'color') out.push({ f: { kind: 'color', token: name }, at: Infinity });
  out.push({ f: { kind: 'duration' }, at: Infinity });
  return out.sort((a, b) => a.at - b.at).map((x) => x.f);
}

/** the fields the panel shows: the declared ones, else the film's own, each with its moment and value */
export function fieldsOf(doc: TrammeDoc, reg: Registry): ResolvedField[] {
  const fields = doc.meta.fields?.length ? doc.meta.fields : derivedFields(doc, reg);
  const out: ResolvedField[] = [];
  for (const field of fields) {
    if (field.kind === 'text') {
      const cid = field.comp ?? doc.root, layer = doc.compositions[cid]?.layers[field.layer];
      if (!layer) continue;
      const prop = field.prop ?? 'text', raw = staticValue((layer.props as Record<string, unknown> | undefined)?.[prop]);
      const text = typeof raw === 'string' ? raw : Array.isArray(raw) ? (raw as { text: string }[]).map((r) => r.text).join('') : '';
      out.push({ field, at: layer.in ?? 0, text, path: pointer('compositions', cid, 'layers', field.layer, 'props', prop), long: field.max !== undefined && text.length > field.max });
    } else if (field.kind === 'image' || field.kind === 'logo' || field.kind === 'music') {
      if (!doc.assets[field.asset]) continue;
      let at = Infinity;
      if (field.kind !== 'music') for (const l of Object.values(doc.compositions[doc.root]?.layers ?? {})) if (Object.values((l.props ?? {}) as Record<string, unknown>).some((v) => staticValue(v) === field.asset)) at = Math.min(at, l.in ?? 0);
      out.push({ field, at: Number.isFinite(at) ? at : doc.compositions[doc.root]?.duration ?? 0, text: field.asset });
    } else if (field.kind === 'color') {
      const tk = doc.tokens[field.token];
      if (tk?.type === 'color') out.push({ field, at: doc.compositions[doc.root]?.duration ?? 0, text: String(tk.value) });
    } else out.push({ field, at: doc.compositions[doc.root]?.duration ?? 0 });
  }
  // in the order of the film, the ones that run through it last, in the order given
  return out.map((x, i) => ({ x, i })).sort((a, b) => a.x.at - b.x.at || a.i - b.i).map(({ x }) => x);
}

// ── filling them in ───────────────────────────────────────────

/** what puts another asset where one stood: every layer of the film that shows it, and the field that names it */
export function swapAssetOps(doc: TrammeDoc, from: string, to: string): Op[] {
  const ops: Op[] = [];
  for (const [cid, comp] of Object.entries(doc.compositions)) {
    for (const [lid, l] of Object.entries(comp.layers)) {
      for (const [k, v] of Object.entries((l.props ?? {}) as Record<string, unknown>)) if (v === from) ops.push({ op: 'replace', path: pointer('compositions', cid, 'layers', lid, 'props', k), value: to });
    }
  }
  (doc.meta.fields ?? []).forEach((f, i) => { if ('asset' in f && f.asset === from) ops.push({ op: 'replace', path: pointer('meta', 'fields', i, 'asset'), value: to }); });
  return ops;
}

/** a picture's framing in every layer that shows it: filling its frame (cover) or whole within it (contain) */
export function fitOps(doc: TrammeDoc, asset: string, fit: 'cover' | 'contain'): Op[] {
  const ops: Op[] = [];
  for (const [cid, comp] of Object.entries(doc.compositions)) {
    for (const [lid, l] of Object.entries(comp.layers)) {
      const props = (l.props ?? {}) as Record<string, unknown>;
      if (Object.values(props).includes(asset) && 'fit' in props && props.fit !== fit) ops.push({ op: 'replace', path: pointer('compositions', cid, 'layers', lid, 'props', 'fit'), value: fit });
    }
  }
  (doc.meta.fields ?? []).forEach((f, i) => { if (f.kind === 'image' && f.asset === asset) ops.push({ op: f.fit === undefined ? 'add' : 'replace', path: pointer('meta', 'fields', i, 'fit'), value: fit }); });
  return ops;
}

/** a picture's framing as its layers have it */
export const fitOf = (doc: TrammeDoc, asset: string): 'cover' | 'contain' => {
  for (const l of Object.values(doc.compositions[doc.root]?.layers ?? {})) {
    const props = (l.props ?? {}) as Record<string, unknown>;
    if (Object.values(props).includes(asset) && props.fit === 'contain') return 'contain';
  }
  return 'cover';
};

/** how long the film can be made: its last scene held from 2 s to 20 s more than it is, within the declared bounds */
export function lengthBounds(doc: TrammeDoc): { min: number; max: number; now: number } {
  const root = doc.compositions[doc.root], now = root.duration;
  let last = 0;
  for (const l of Object.values(root.layers)) if (Math.abs((l.out ?? now) - now) < 1e-3 && (l.in ?? 0) > 0) last = Math.max(last, l.in ?? 0);
  const declared = doc.meta.fields?.find((f) => f.kind === 'duration') as { min?: number; max?: number } | undefined;
  const min = Math.max(declared?.min ?? 0, +(last + 2).toFixed(2)), max = Math.max(min, Math.min(declared?.max ?? Infinity, +(now + 20).toFixed(2)));
  return { min, max, now };
}

/** the film made `seconds` long: its last scene, and what runs to the end (the music, the ground), held longer or less long */
export function lengthOps(doc: TrammeDoc, seconds: number): Op[] {
  const root = doc.compositions[doc.root], { min, max, now } = lengthBounds(doc);
  // a length that is not a number (an emptied or garbled box) changes nothing
  if (!Number.isFinite(seconds)) return [];
  const to = +Math.min(max, Math.max(min, seconds)).toFixed(3);
  if (Math.abs(to - now) < 1e-3) return [];
  const ops: Op[] = [{ op: 'replace', path: pointer('compositions', doc.root, 'duration'), value: to }];
  for (const [id, l] of Object.entries(root.layers)) if (l.out !== undefined && Math.abs(l.out - now) < 1e-3) ops.push({ op: 'replace', path: pointer('compositions', doc.root, 'layers', id, 'out'), value: to });
  return ops;
}
