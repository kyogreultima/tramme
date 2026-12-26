// Layers in time, as pure functions of the document: the tree (parents,
// descendants), a property's address, what moves a layer in time (its in and
// out points, its keyframes, the source it plays), and the cut of a layer in
// two. The editor's timeline, the montage operations and the assistant all
// build their operations from these.

import { getAt, pointer, type Op } from './ops.ts';
import { propKind, staticValue } from './props.ts';
import { isTransition, transitionEdge } from './transition-effects.ts';
import { shiftProp } from './components.ts';
import type { Composition, Effect, Keyframe, KeyframedProp, Layer, Prop, TrammeDoc } from './types.ts';

export const snap = (t: number, fps: number) => Math.round(t * fps) / fps;

/** time written the way the timeline writes it: a millionth of a second */
export const round6 = (x: number) => Math.round(x * 1e6) / 1e6;
const r4 = (x: number) => +x.toFixed(4);

export function parentOf(comp: Composition, id: string): string | null {
  for (const [pid, l] of Object.entries(comp.layers)) if (l.children?.includes(id)) return pid;
  return null;
}

/** ids of a layer and all its descendants */
export function subtree(comp: Composition, id: string): string[] {
  const out = [id];
  for (const c of comp.layers[id]?.children || []) out.push(...subtree(comp, c));
  return out;
}

// ── properties ───────────────────────────────────────────────
/** 'size' -> props.size, 'transform.position' -> transform.position */
export function propPath(compId: string, id: string, name: string): string {
  // one axis of a point whose axes move on their own (plan L13): `position:x`, `position:y`
  const axis = /:(x|y)$/.exec(name);
  if (axis) return `${propPath(compId, id, name.slice(0, -2))}/$xy/${axis[1] === 'x' ? 0 : 1}`;
  return name.startsWith('transform.')
    ? pointer('compositions', compId, 'layers', id, 'transform', name.slice(10))
    : pointer('compositions', compId, 'layers', id, 'props', name);
}

/** the axes of a property that are animated: [name with :x or :y, keys] for a point split in two, else the property's own keys */
function keyedParts(name: string, p: Prop | undefined): [string, Keyframe[]][] {
  if (p !== undefined && propKind(p) === 'split') {
    const xy = (p as { $xy: Prop[] }).$xy;
    return (['x', 'y'] as const).flatMap((a, i): [string, Keyframe[]][] => { const ks = keysOf(xy[i]); return ks ? [[`${name}:${a}`, ks]] : []; });
  }
  const ks = keysOf(p);
  return ks ? [[name, ks]] : [];
}

export function rawProp(doc: TrammeDoc, compId: string, id: string, name: string): Prop | undefined {
  return getAt(doc, propPath(compId, id, name));
}

export function keysOf(p: Prop | undefined): Keyframe[] | null {
  return p !== undefined && propKind(p) === 'keyframes' ? (p as KeyframedProp).$k : null;
}

/** every animated property of a layer: [name, keys] (transform first) */
export function animatedProps(layer: Layer): [string, Keyframe[]][] {
  const out: [string, Keyframe[]][] = [];
  for (const [k, v] of Object.entries(layer.transform || {})) out.push(...keyedParts(`transform.${k}`, v as Prop));
  for (const [k, v] of Object.entries(layer.props || {})) out.push(...keyedParts(k, v as Prop));
  return out;
}

/**
 * The keyframes of a layer moved `dt` later, one operation per animated
 * property: its transform, its props, the props of its effects and of its
 * masks. (Its in and out points are left as they are.)
 */
export function shiftKeysOps(doc: TrammeDoc, compId: string, id: string, dt: number): Op[] {
  const l = doc.compositions[compId].layers[id], moved = shiftLayerValues(l, dt), ops: Op[] = [];
  if (!dt) return ops;
  const some = (from: Record<string, Prop> | undefined, to: Record<string, Prop> | undefined, ...at: (string | number)[]) => {
    for (const k of Object.keys(from ?? {})) if (propKind(from![k]) === 'keyframes' || propKind(from![k]) === 'split') ops.push({ op: 'replace', path: pointer('compositions', compId, 'layers', id, ...at, k), value: to![k] });
  };
  some(l.transform as Record<string, Prop> | undefined, moved.transform as Record<string, Prop> | undefined, 'transform');
  some(l.props, moved.props, 'props');
  l.effects?.forEach((e, i) => some(e.props, moved.effects![i].props, 'effects', i, 'props'));
  l.masks?.forEach((m, i) => some(m.props as Record<string, Prop>, moved.masks![i].props as Record<string, Prop>, 'masks', i, 'props'));
  return ops;
}

/** move a layer and its descendants in time: in/out and every keyframe (effects and masks included) */
export function shiftLayerOps(doc: TrammeDoc, compId: string, id: string, dt: number): Op[] {
  const comp = doc.compositions[compId];
  const ops: Op[] = [];
  for (const lid of subtree(comp, id)) {
    const l = comp.layers[lid];
    if (l.in !== undefined || lid === id) ops.push({ op: 'add', path: pointer('compositions', compId, 'layers', lid, 'in'), value: round6(Math.max(0, (l.in ?? 0) + dt)) });
    if (l.out !== undefined || lid === id) ops.push({ op: 'add', path: pointer('compositions', compId, 'layers', lid, 'out'), value: round6((l.out ?? comp.duration) + dt) });
    ops.push(...shiftKeysOps(doc, compId, lid, dt));
  }
  return ops;
}

/**
 * Where a layer's source starts once its in point moves by `din`, so what
 * plays stays where it was in time: a video goes further in its file, a sound
 * too at its rate, a composition further in its time at its speed. Null when
 * nothing carries (no source, a start animated or written as an expression, a
 * composition remapped).
 */
export function carriedStart(l: Layer, din: number): number | null {
  if (!din || !l.props) return null;
  const p = l.props, raw = staticValue(p.start);
  if (p.start !== undefined && typeof raw !== 'number') return null;
  const s0 = (raw as number | undefined) ?? 0;
  const factor = (v: unknown) => Number(staticValue(v) ?? 1) || 1;
  if (l.type === 'video') return Math.max(0, s0 + din * factor(p.rate));
  if (l.type === 'audio') return Math.max(0, s0 + din * factor(p.rate));
  if (l.type === 'comp' && (p.remap ?? null) === null) return s0 + din * factor(p.speed);
  return null;
}

const shiftRecord = <T extends Record<string, Prop> | undefined>(o: T, dt: number): T => (o && Object.fromEntries(Object.entries(o).map(([k, v]) => [k, shiftProp(v, dt)])) as T);

/** a copy of a layer with every keyframe it holds moved `dt` seconds later (its transform, props, effects and masks); its in and out points are left as they are */
export function shiftLayerValues(layer: Layer, dt: number): Layer {
  const out: Layer = structuredClone(layer);
  if (!dt) return out;
  if (out.transform) out.transform = shiftRecord(out.transform as Record<string, Prop>, dt) as Layer['transform'];
  if (out.props) out.props = shiftRecord(out.props, dt);
  if (out.effects) out.effects = out.effects.map((e) => ({ ...e, props: shiftRecord(e.props, dt) }));
  if (out.masks) out.masks = out.masks.map((m) => ({ ...m, props: shiftRecord(m.props as Record<string, Prop>, dt) as typeof m.props }));
  return out;
}

/** the in point of a layer moved to `at`, what it plays staying in place (the head cut off, or brought back) */
export function trimInOps(doc: TrammeDoc, compId: string, id: string, at: number): Op[] {
  const l = doc.compositions[compId].layers[id], lp = pointer('compositions', compId, 'layers', id);
  const ops: Op[] = [{ op: 'add', path: `${lp}/in`, value: r4(at) }];
  const s = carriedStart(l, at - (l.in ?? 0));
  if (s !== null) ops.push({ op: 'add', path: `${lp}/props/start`, value: r4(s) });
  return ops;
}

/**
 * A layer cut in two at `at`: it ends there, and a copy of it plays on from
 * there to its old end (its source carried, its keyframes the same, just
 * above it in the stack). Null when `at` is not inside it, or for a group.
 */
export function splitLayerOps(doc: TrammeDoc, compId: string, id: string, at: number): { ops: Op[]; id: string } | null {
  const c = doc.compositions[compId], l = c.layers[id];
  if (!l || l.children) return null;
  const tin = l.in ?? 0, tout = l.out ?? c.duration;
  if (at <= tin || at >= tout) return null;
  const stem = id.replace(/-\d+$/, '');
  let n = 2;
  while (c.layers[`${stem}-${n}`]) n++;
  const nid = `${stem}-${n}`;
  const rest: Layer = { ...structuredClone(l), in: r4(at) };
  // the transition it comes in by stays with its first part: the rest starts on no cut (plan G1); an exit alone
  // goes with the rest, which ends where the layer ended (plan G6)
  const exit = (e: Effect) => isTransition(e) && transitionEdge(e) === 'out';
  if (rest.effects?.some(isTransition)) rest.effects = rest.effects.filter((e) => !isTransition(e) || exit(e));
  const s = carriedStart(l, at - tin);
  if (s !== null) rest.props = { ...rest.props, start: r4(s) };
  const parent = parentOf(c, id), list = parent ? c.layers[parent].children! : c.order, i = list.indexOf(id);
  const ops: Op[] = [
    { op: 'add', path: pointer('compositions', compId, 'layers', id, 'out'), value: r4(at) },
    ...(l.effects?.some(exit) ? [{ op: 'replace' as const, path: pointer('compositions', compId, 'layers', id, 'effects'), value: l.effects.filter((e) => !exit(e)) }] : []),
    { op: 'add', path: pointer('compositions', compId, 'layers', nid), value: rest },
    { op: 'replace', path: parent ? pointer('compositions', compId, 'layers', parent, 'children') : pointer('compositions', compId, 'order'), value: [...list.slice(0, i + 1), nid, ...list.slice(i + 1)] },
  ];
  // a shot that came in from this one after the cut now comes from its second part
  for (const [oid, o] of Object.entries(c.layers)) (o.effects ?? []).forEach((e, k) => {
    if (oid !== id && isTransition(e) && staticValue(e.props?.from) === id && (o.in ?? 0) >= at) ops.push({ op: 'replace', path: pointer('compositions', compId, 'layers', oid, 'effects', String(k), 'props', 'from'), value: nid });
  });
  return { ops, id: nid };
}
