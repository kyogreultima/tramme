// Layers on the system's clipboard (plan K13.2): a copy also goes out as text, a fragment of layers that another tab
// or another project recognises, with what the layers use: the files (fonts among them, by their address in the
// project they come from), the colour and ease tokens, the styles and the modules. Pasted elsewhere, the files are read
// from that address and imported, and the layers name the project's own copies.

import type { Asset, Layer, Registry, Token, TrammeDoc } from '@tramme/core';
import type { Fragment } from './layer-clipboard.ts';

export interface ClipEnvelope {
  tramme: 'clip/1';
  /** the document the layers come from, by its address (the same address: the same project) */
  docUrl: string;
  fragment: Fragment;
  /** the files the layers name, each with its address */
  assets: Record<string, Asset & { url: string }>;
  tokens: Record<string, Token>;
  styles: Record<string, unknown>;
  /** the modules of the document the layers come from, when a layer's kind is one of theirs */
  plugins: string[];
}

type Reg = Pick<Registry, 'hasNode' | 'node' | 'hasEffect' | 'effect'>;

/** each value of a layer's settings that names a file (its node's and its effects' settings of the kind 'asset'), with a way to set it */
function assetSlots(l: Layer, reg: Reg): { get: () => unknown; set: (v: string) => void }[] {
  const out: { get: () => unknown; set: (v: string) => void }[] = [];
  const scan = (schema: Record<string, { type: string }> | undefined, props: Record<string, unknown> | undefined) => {
    if (!schema || !props) return;
    for (const [k, d] of Object.entries(schema)) {
      if (d.type !== 'asset' || !(k in props)) continue;
      const v = props[k];
      if (typeof v === 'string') out.push({ get: () => props[k], set: (x) => { props[k] = x; } });
      else if (v && typeof v === 'object' && typeof (v as { $v?: unknown }).$v === 'string') out.push({ get: () => (v as { $v: string }).$v, set: (x) => { (v as { $v: string }).$v = x; } });
    }
  };
  if (reg.hasNode(l.type)) scan(reg.node(l.type).props, l.props as Record<string, unknown>);
  for (const fx of l.effects ?? []) if (reg.hasEffect(fx.type)) scan(reg.effect(fx.type).props, fx.props as Record<string, unknown>);
  return out;
}

/** the tokens a value names ('@name' anywhere in it) */
function tokenNames(v: unknown, out = new Set<string>()): Set<string> {
  if (typeof v === 'string') { const m = /^@([\w.-]+)$/.exec(v); if (m) out.add(m[1]); }
  else if (Array.isArray(v)) v.forEach((x) => tokenNames(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => tokenNames(x, out));
  return out;
}

/** a copy as it goes on the system's clipboard: the fragment and what its layers use; `known` tells a kind the editor has of itself */
export function envelopeOf(doc: TrammeDoc, f: Fragment, reg: Reg, docUrl: string, known: (type: string) => boolean): ClipEnvelope {
  const assets: ClipEnvelope['assets'] = {}, tokens: ClipEnvelope['tokens'] = {}, styles: ClipEnvelope['styles'] = {};
  const base = new URL(docUrl, 'http://local/');
  for (const l of Object.values(f.layers)) {
    for (const slot of assetSlots(structuredClone(l), reg)) {
      const id = slot.get() as string, a = doc.assets[id];
      if (a && !assets[id]) assets[id] = { ...a, url: new URL(a.src, base).href };
    }
    for (const { style: name } of l.styles ?? []) if (doc.styles?.[name]) styles[name] = structuredClone(doc.styles[name]);
  }
  for (const name of tokenNames([f.layers, styles])) if (doc.tokens[name]) tokens[name] = structuredClone(doc.tokens[name]);
  const foreign = Object.values(f.layers).some((l) => !known(l.type));
  const plugins = foreign ? (doc.plugins ?? []).filter((id) => doc.assets[id]) : [];
  for (const id of plugins) assets[id] = { ...doc.assets[id], url: new URL(doc.assets[id].src, base).href };
  return { tramme: 'clip/1', docUrl: base.href, fragment: f, assets, tokens, styles, plugins };
}

/** the envelope in a text from the clipboard, if it is one */
export function readEnvelope(text: string | null | undefined): ClipEnvelope | null {
  if (!text || !text.startsWith('{') || !text.includes('"clip/1"')) return null;
  try {
    const e = JSON.parse(text) as ClipEnvelope;
    return e?.tramme === 'clip/1' && e.fragment?.tramme === 'layers/1' && Array.isArray(e.fragment.tops) && e.fragment.layers && typeof e.fragment.layers === 'object' ? e : null;
  } catch { return null; }
}

/**
 * The envelope made this document's own: each file the layers name answered by `bring` (the project's asset for it,
 * imported when it is not there yet), the layers naming those; the tokens, styles and modules it lacks added (its own
 * kept). Answers the fragment to paste and the additions to make with it.
 */
export async function adoptEnvelope(doc: TrammeDoc, e: ClipEnvelope, reg: Reg, docUrl: string, bring: (a: Asset & { url: string }, id: string) => Promise<string | null>): Promise<{ fragment: Fragment; tokens: Record<string, Token>; styles: Record<string, unknown>; plugins: string[] }> {
  const here = new URL(docUrl, 'http://local/').href, fragment = structuredClone(e.fragment);
  if (e.docUrl === here) return { fragment, tokens: {}, styles: {}, plugins: [] };
  // from elsewhere: it is pasted as from another composition (into no group of this one)
  fragment.compId = `\u0000${fragment.compId}`;
  const map = new Map<string, string | null>();
  for (const [id, a] of Object.entries(e.assets)) map.set(id, await bring(a, id));
  for (const l of Object.values(fragment.layers)) for (const slot of assetSlots(l, reg)) {
    const to = map.get(slot.get() as string);
    if (to) slot.set(to);
  }
  const tokens = Object.fromEntries(Object.entries(e.tokens).filter(([k]) => !doc.tokens[k]));
  const styles = Object.fromEntries(Object.entries(e.styles).filter(([k]) => !doc.styles?.[k]));
  const plugins = e.plugins.map((id) => map.get(id)).filter((x): x is string => !!x && !(doc.plugins ?? []).includes(x));
  return { fragment, tokens, styles, plugins };
}

/** what a paste from elsewhere brings (plan K13.3): files, a drawing written as SVG, a link, a text, or nothing to paste */
export type Pasted = { kind: 'files' } | { kind: 'svg'; svg: string } | { kind: 'link'; url: string } | { kind: 'text'; text: string } | { kind: 'none' };

/** a paste read: files first (a picture copied comes as one), then a text that is an SVG drawing, a link alone, or words */
export function pastedOf(d: { files: number; text: string }): Pasted {
  if (d.files > 0) return { kind: 'files' };
  const text = d.text.trim();
  if (!text) return { kind: 'none' };
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(text) && /<\/svg>\s*$/i.test(text)) return { kind: 'svg', svg: text };
  if (/^https?:\/\/\S+$/i.test(text)) { try { return { kind: 'link', url: new URL(text).href }; } catch { /* words */ } }
  return { kind: 'text', text: d.text.replace(/\r\n?/g, '\n').replace(/\n+$/, '') };
}

/** a text layer's name from its words or its link: its first words, or the link's site */
export function pastedName(p: { kind: 'link'; url: string } | { kind: 'text'; text: string }): string {
  if (p.kind === 'link') return new URL(p.url).host.replace(/^www\./, '');
  const first = p.text.split('\n')[0].trim();
  return first.length > 32 ? `${first.slice(0, 31)}…` : first;
}
