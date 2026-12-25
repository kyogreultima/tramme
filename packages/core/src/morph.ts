// A morph between two scenes (plan G9): the layers at the top of each composition paired by their name (or by
// links written by hand), each pair carried from its state in the first scene to its state in the second, its
// transformation, numbers, colours and paths of as many points interpolated; what does not interpolate (a text,
// another kind of layer) dissolves as it moves; a layer without a pair fades out or in. Pure: the renderer
// draws the layers it returns.

import { mixColor } from './color.ts';
import type { EvaluatedFrame, EvaluatedLayer, EvaluatedTransform } from './evaluate.ts';
import { interpolate } from './props.ts';

/** the pairs written by hand: "logo = mark, title = heading", a layer of the first scene = one of the second, by name or id */
export function morphLinks(text: unknown): [string, string][] {
  if (typeof text !== 'string') return [];
  return text.split(/[,;\n]/).map((x) => x.split('=').map((y) => y.trim())).filter((x): x is [string, string] => x.length === 2 && !!x[0] && !!x[1]);
}

/** a layer's name for the pairing: its name, else its id */
const nameOf = (L: EvaluatedLayer) => (L.layer.name ?? L.id).trim().toLowerCase();

/** the pairs of two scenes' top layers: by hand first, then by the same name, each layer in one pair at most */
export function morphPairs(a: readonly EvaluatedLayer[], b: readonly EvaluatedLayer[], links: [string, string][] = []): [EvaluatedLayer, EvaluatedLayer][] {
  const out: [EvaluatedLayer, EvaluatedLayer][] = [], usedA = new Set<string>(), usedB = new Set<string>();
  const find = (list: readonly EvaluatedLayer[], used: Set<string>, key: string) => list.find((L) => !used.has(L.id) && (L.id === key || nameOf(L) === key.toLowerCase()));
  const take = (x?: EvaluatedLayer, y?: EvaluatedLayer) => { if (!x || !y) return; out.push([x, y]); usedA.add(x.id); usedB.add(y.id); };
  for (const [ka, kb] of links) take(find(a, usedA, ka), find(b, usedB, kb));
  for (const x of a) if (!usedA.has(x.id)) take(x, b.find((y) => !usedB.has(y.id) && nameOf(y) === nameOf(x)));
  return out;
}

const lerp = (x: number, y: number, p: number) => x + (y - x) * p;
const lerp2 = (x: [number, number], y: [number, number], p: number): [number, number] => [lerp(x[0], y[0], p), lerp(x[1], y[1], p)];

function blendTransform(a: EvaluatedTransform, b: EvaluatedTransform, p: number): EvaluatedTransform {
  return {
    anchor: lerp2(a.anchor, b.anchor, p), position: lerp2(a.position, b.position, p), scale: lerp2(a.scale, b.scale, p),
    rotation: lerp(a.rotation, b.rotation, p), opacity: lerp(a.opacity, b.opacity, p), depth: lerp(a.depth, b.depth, p),
    rotationX: lerp(a.rotationX, b.rotationX, p), rotationY: lerp(a.rotationY, b.rotationY, p),
  };
}

/** the kinds of setting that interpolate (the rest is swapped whole: a text, a picture, a choice) */
const SMOOTH = new Set(['number', 'vec2', 'color', 'paint', 'path']);

/**
 * One pair at p: the second scene's layer with the transformation, numbers, colours and paths between the two;
 * when anything else differs (a text, another kind of layer), the two versions, each at that place, the first
 * fading out as the second fades in.
 */
function blendPair(a: EvaluatedLayer, b: EvaluatedLayer, p: number): EvaluatedLayer[] {
  const t = blendTransform(a.transform, b.transform, p);
  if (a.layer.type !== b.layer.type || JSON.stringify(a.effects) !== JSON.stringify(b.effects)) {
    return [{ ...a, transform: { ...t, opacity: t.opacity * (1 - p) } }, { ...b, transform: { ...t, opacity: t.opacity * p } }];
  }
  const props: Record<string, unknown> = { ...b.props }, early: Record<string, unknown> = { ...a.props };
  let same = true;
  for (const [k, def] of Object.entries(b.node.props)) {
    const x = a.props[k], y = b.props[k];
    if (x === undefined || y === undefined) continue;
    if (SMOOTH.has(def.type) && x !== null && y !== null) {
      try { const v = interpolate(def.type, x, y, p); props[k] = v; early[k] = v; continue; } catch { /* not of one shape: swapped */ }
    }
    if (JSON.stringify(x) !== JSON.stringify(y)) same = false;
  }
  // one layer: the first scene's until halfway, the second's after (their ids, so a layer keeps its seed and its caches)
  if (same) return [p < 0.5 ? { ...a, props: early, transform: t } : { ...b, props, transform: t }];
  return [{ ...a, props: early, transform: { ...t, opacity: t.opacity * (1 - p) } }, { ...b, props, transform: { ...t, opacity: t.opacity * p } }];
}

/**
 * The frame between two scenes at p (0: the first, 1: the second): the pairs blended, the layers of the first
 * without a pair fading out under them, those of the second fading in, in the first scene's order until
 * halfway and the second's after; the background mixed.
 */
export function morphFrame(a: EvaluatedFrame, b: EvaluatedFrame, p: number, links: [string, string][] = []): EvaluatedFrame {
  const pairs = morphPairs(a.layers, b.layers, links), byA = new Map(pairs.map(([x, y]) => [x.id, y])), byB = new Map(pairs.map(([x, y]) => [y.id, x]));
  const fade = (L: EvaluatedLayer, k: number): EvaluatedLayer => ({ ...L, transform: { ...L.transform, opacity: L.transform.opacity * k } });
  const layers: EvaluatedLayer[] = [];
  if (p < 0.5) {
    for (const x of a.layers) layers.push(...(byA.has(x.id) ? blendPair(x, byA.get(x.id)!, p) : [fade(x, 1 - p)]));
    for (const y of b.layers) if (!byB.has(y.id)) layers.push(fade(y, p));
  } else {
    for (const x of a.layers) if (!byA.has(x.id)) layers.push(fade(x, 1 - p));
    for (const y of b.layers) layers.push(...(byB.has(y.id) ? blendPair(byB.get(y.id)!, y, p) : [fade(y, p)]));
  }
  const background = a.background && b.background ? mixColor(a.background, b.background, p, 'oklab') : p < 0.5 ? a.background : b.background;
  // two scenes may name layers alike: the one of the scene that leads keeps its id, the other is told apart
  const lead = new Set((p < 0.5 ? a : b).layers.map((L) => L.id)), mine = new Set((p < 0.5 ? a : b).layers);
  const seen = new Set<string>(), out: EvaluatedLayer[] = [];
  for (const L of layers.filter((x) => x.transform.opacity > 0)) {
    const own = [...mine].some((m) => m.id === L.id && m.layer === L.layer);
    const id = seen.has(L.id) || (!own && lead.has(L.id)) ? `${L.id}~${p < 0.5 ? 'b' : 'a'}` : L.id;
    seen.add(id);
    out.push(id === L.id ? L : { ...L, id });
  }
  return { ...b, background, layers: out };
}
