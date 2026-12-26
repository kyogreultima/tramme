// What can be done to chosen keys (plan L4): stretched, reversed in time, mirrored (there and back), spread evenly,
// aligned on the playhead, the useless ones removed; keys copied and pasted later or onto another property of the same
// kind; a layer's whole animation copied onto another; the previous and next key from the playhead.

import { keysOf, propPath, rawProp, resolveTokens, sampleKeyframes, type Bezier, type EaseSpec, type Keyframe, type Op, type TrammeDoc } from '@tramme/core';
import { simplifyKeys } from './curve-view.ts';

/** chosen keys ("layer|prop|index") by property */
export function groupKeys(ids: readonly string[]): Map<string, Set<number>> {
  const by = new Map<string, Set<number>>();
  for (const kid of ids) {
    const [id, name, i] = kid.split('|'), key = `${id}|${name}`;
    if (!by.has(key)) by.set(key, new Set());
    by.get(key)!.add(Number(i));
  }
  return by;
}

const r5 = (t: number) => Math.round(Math.max(0, t) * 1e5) / 1e5;

/** each chosen property's keys rewritten by `f` (its keys, the chosen indices); one replace per property that changed */
export function rewriteKeysOps(doc: TrammeDoc, compId: string, ids: readonly string[], f: (keys: Keyframe[], idx: Set<number>) => Keyframe[]): Op[] {
  const ops: Op[] = [];
  for (const [key, idx] of groupKeys(ids)) {
    const [id, name] = key.split('|'), keys = keysOf(rawProp(doc, compId, id, name));
    if (!keys) continue;
    const next = f(keys, idx);
    if (JSON.stringify(next) !== JSON.stringify(keys)) ops.push({ op: 'replace', path: `${propPath(compId, id, name)}/$k`, value: next });
  }
  return ops;
}

const sorted = (keys: Keyframe[]) => [...keys].sort((a, b) => a.t - b.t);
const span = (keys: Keyframe[], idx: Set<number>) => { const ts = keys.filter((_, i) => idx.has(i)).map((k) => k.t); return [Math.min(...ts), Math.max(...ts)]; };

/** the chosen keys' times stretched by `factor` about `about` (Alt and a drag of the selection's edge) */
export const stretchKeysOps = (doc: TrammeDoc, compId: string, ids: readonly string[], factor: number, about: number) =>
  rewriteKeysOps(doc, compId, ids, (keys, idx) => sorted(keys.map((k, i) => (idx.has(i) ? { ...k, t: r5(about + (k.t - about) * factor) } : k))));

/** a segment's curve run backwards: the same shape, read from its end */
export function reversedEase(e: EaseSpec | undefined): EaseSpec | undefined {
  if (Array.isArray(e)) return [1 - e[2], 1 - e[3], 1 - e[0], 1 - e[1]].map((x) => Math.round(x * 1000) / 1000) as Bezier;
  if (e && typeof e === 'object' && 'points' in e) return { points: [...e.points].reverse().map((y) => Math.round((1 - y) * 1e4) / 1e4) };
  return e;
}

/** the chosen keys reversed in time within their span, each segment's curve read backwards */
export const reverseKeysOps = (doc: TrammeDoc, compId: string, ids: readonly string[]) =>
  rewriteKeysOps(doc, compId, ids, (keys, idx) => {
    const [a, b] = span(keys, idx), chosen = keys.map((k, i) => ({ k, i })).filter((x) => idx.has(x.i));
    // a segment's curve belongs to the key where it starts: once reversed, the segment starts at the other key
    const turned = chosen.map(({ k }, j) => {
      const prev = chosen[j - 1]?.k;
      const { ease: _, ...rest } = k;
      const e = j > 0 ? reversedEase(prev?.ease) : undefined;
      return { ...rest, t: r5(a + b - k.t), ...(e !== undefined && e !== 'linear' ? { ease: e } : {}) } as Keyframe;
    });
    return sorted([...keys.filter((_, i) => !idx.has(i)), ...turned]);
  });

/** the chosen keys mirrored: after the last, the same keys back to the first value (there and back), the keys after them moved on */
export const mirrorKeysOps = (doc: TrammeDoc, compId: string, ids: readonly string[]) =>
  rewriteKeysOps(doc, compId, ids, (keys, idx) => {
    const [a, b] = span(keys, idx), chosen = sorted(keys.filter((_, i) => idx.has(i))), n = chosen.length, d = b - a;
    if (n < 2) return keys;
    const withEase = (k: Keyframe, e: EaseSpec | undefined): Keyframe => { const { ease: _, ...rest } = k; return { ...rest, ...(e !== undefined && e !== 'linear' ? { ease: e } : {}) } as Keyframe; };
    // a segment's curve belongs to its first key: on the way back, each segment is the forward one read backwards
    const last = withEase(chosen[n - 1], reversedEase(chosen[n - 2].ease));
    const back = Array.from({ length: n - 1 }, (_, q) => {
      const j = n - 2 - q, src = chosen[j];
      return withEase({ ...src, t: r5(b + (b - src.t)) }, j > 0 ? reversedEase(chosen[j - 1].ease) : chosen[n - 1].ease);
    });
    const before = keys.filter((k, i) => !idx.has(i) && k.t <= b), after = keys.filter((k, i) => !idx.has(i) && k.t > b).map((k) => ({ ...k, t: r5(k.t + d) }));
    return sorted([...before, ...chosen.slice(0, -1), last, ...back, ...after]);
  });

/** the chosen keys spread evenly between the first and the last */
export const spreadKeysOps = (doc: TrammeDoc, compId: string, ids: readonly string[]) =>
  rewriteKeysOps(doc, compId, ids, (keys, idx) => {
    const [a, b] = span(keys, idx), order = keys.map((k, i) => ({ t: k.t, i })).filter((x) => idx.has(x.i)).sort((x, y) => x.t - y.t), n = order.length;
    if (n < 3) return keys;
    const at = new Map(order.map((x, j) => [x.i, r5(a + ((b - a) * j) / (n - 1))]));
    return sorted(keys.map((k, i) => (at.has(i) ? { ...k, t: at.get(i)! } : k)));
  });

/** each property's chosen keys moved so the first of them is on the playhead, their spacing kept */
export const alignKeysOps = (doc: TrammeDoc, compId: string, ids: readonly string[], playhead: number) =>
  rewriteKeysOps(doc, compId, ids, (keys, idx) => { const [a] = span(keys, idx); return sorted(keys.map((k, i) => (idx.has(i) ? { ...k, t: r5(k.t + playhead - a) } : k))); });

/** the keys that change nothing removed: each the curve without it gives back (holds repeated, a straight line's middle) */
export function uselessKeysOps(doc: TrammeDoc, compId: string, ids: readonly string[]): { ops: Op[]; removed: number } {
  let removed = 0;
  const ops = rewriteKeysOps(doc, compId, ids, (keys, idx) => {
    const type = Array.isArray(resolveTokens('vec2', keys[0].v, doc.tokens)) ? 'vec2' : 'number';
    const nums = (v: unknown) => (Array.isArray(v) ? v.map(Number) : [Number(v)]);
    const at = (ks: Keyframe[], t: number) => nums(sampleKeyframes(type, ks, t, doc.tokens));
    // only the chosen keys may go: the others stay put
    const kept = simplifyKeys(keys, (trial, t) => {
      if (keys.some((k, i) => !idx.has(i) && !trial.includes(k))) return Infinity;
      const p = at(trial, t), q = at(keys, t);
      return Math.max(...p.map((x, i) => Math.abs(x - q[i])));
    }, 1e-6);
    removed += keys.length - kept.length;
    return kept;
  });
  return { ops, removed };
}

// ── copy and paste ───────────────────────────────────────────
/** what was copied last: keys, or a layer's whole animation */
export const keyClipboard: { keys: CopiedKeys | null; animation: { compId: string; layer: string } | null } = { keys: null, animation: null };

/** keys copied: each property's chosen keys, their times as they were */
export interface CopiedKeys { props: { layer: string; prop: string; type: 'vec2' | 'number' | 'other'; keys: Keyframe[] }[] }

const kindOf = (doc: TrammeDoc, keys: Keyframe[]): 'vec2' | 'number' | 'other' => { const v = resolveTokens('vec2', keys[0]?.v, doc.tokens); return Array.isArray(v) ? (v.length === 2 ? 'vec2' : 'other') : typeof v === 'number' ? 'number' : 'other'; };

export function copyKeys(doc: TrammeDoc, compId: string, ids: readonly string[]): CopiedKeys {
  return { props: [...groupKeys(ids)].flatMap(([key, idx]) => { const [layer, prop] = key.split('|'), keys = keysOf(rawProp(doc, compId, layer, prop)); return keys ? [{ layer, prop, type: kindOf(doc, keys), keys: structuredClone(keys.filter((_, i) => idx.has(i))) }] : []; }) };
}

/**
 * Copied keys pasted from the playhead (their spacing kept, the earliest on it): onto their own properties, or, with
 * `onto` (a chosen property), all onto that one when it holds the same kind of value. Keys already at a pasted time give way.
 */
export function pasteKeysOps(doc: TrammeDoc, compId: string, copied: CopiedKeys, playhead: number, onto?: { layer: string; prop: string }): Op[] {
  const t0 = Math.min(...copied.props.flatMap((p) => p.keys.map((k) => k.t)));
  const ops: Op[] = [];
  const targets = onto ? copied.props.slice(0, 1).map((p) => ({ ...p, layer: onto.layer, prop: onto.prop })) : copied.props;
  for (const p of targets) {
    const raw = rawProp(doc, compId, p.layer, p.prop), have = keysOf(raw);
    if (onto) { const kind = have ? kindOf(doc, have) : kindOf(doc, [{ t: 0, v: raw }]); if (kind !== p.type) continue; }
    const moved = p.keys.map((k) => ({ ...k, t: r5(k.t - t0 + playhead) })), half = 0.5 / doc.compositions[compId].fps;
    const kept = (have ?? (raw !== undefined ? [] : [])).filter((k) => !moved.some((m) => Math.abs(m.t - k.t) < half));
    ops.push({ op: 'add', path: propPath(compId, p.layer, p.prop), value: { $k: sorted([...kept, ...moved]) } });
  }
  return ops;
}

/** a layer's whole animation (every animated property) laid on another layer, from the playhead when given, else at the same times */
export function copyAnimationOps(doc: TrammeDoc, compId: string, from: string, to: string, playhead?: number): Op[] {
  const c = doc.compositions[compId], src = c.layers[from], dst = c.layers[to];
  if (!src || !dst) return [];
  const animated: [string, Keyframe[]][] = [
    ...Object.entries(src.transform ?? {}).flatMap(([k, v]) => { const ks = keysOf(v as never); return ks ? [[`transform.${k}`, ks] as [string, Keyframe[]]] : []; }),
    ...(src.type === dst.type ? Object.entries(src.props ?? {}).flatMap(([k, v]) => { const ks = keysOf(v as never); return ks ? [[k, ks] as [string, Keyframe[]]] : []; }) : []),
  ];
  const t0 = playhead === undefined ? 0 : Math.min(...animated.flatMap(([, ks]) => ks.map((k) => k.t)));
  return animated.map(([prop, ks]) => ({ op: 'add', path: propPath(compId, to, prop), value: { $k: ks.map((k) => ({ ...structuredClone(k), t: r5(k.t - t0 + (playhead ?? 0)) })) } }) as Op);
}

/** the previous or next key from a time among some layers' animated properties; null when there is none that way */
export function nextKeyTime(doc: TrammeDoc, compId: string, layers: readonly string[], from: number, way: 1 | -1): number | null {
  const c = doc.compositions[compId], half = 0.5 / c.fps;
  const times = layers.flatMap((id) => { const l = c.layers[id]; if (!l) return []; return [...Object.values(l.transform ?? {}), ...Object.values(l.props ?? {})].flatMap((v) => keysOf(v as never)?.map((k) => k.t) ?? []); });
  const ahead = times.filter((t) => (way > 0 ? t > from + half : t < from - half));
  return ahead.length ? (way > 0 ? Math.min(...ahead) : Math.max(...ahead)) : null;
}
