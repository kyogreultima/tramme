// A composition given a new frame with its content carried along (plan D1): the
// layers at its top level scaled by one factor, the smaller of the two the frame
// changed by, about the old frame's centre placed on the new one's, their
// keyframes too. What the layers hold (a group's children, a shape's size) is
// left as it is: it follows its layer. A position or scale written as an
// expression or a link cannot be carried and is reported.

import { pointer, type Op } from './ops.ts';
import { propKind, staticValue } from './props.ts';
import type { KeyframedProp, Prop, TrammeDoc, Vec2 } from './types.ts';

export interface FitContent {
  ops: Op[];
  /** the factor the content was scaled by */
  factor: number;
  /** layers whose position or scale is an expression or a link: left where they were */
  left: string[];
}

/** a property's values mapped by f, static or keyed; null for an expression or a link */
function mapProp(p: Prop | undefined, fallback: Vec2, f: (v: Vec2) => Vec2): Prop | null {
  const kind = propKind(p);
  if (kind === 'expression' || kind === 'link') return null;
  if (kind === 'keyframes') { const k = p as KeyframedProp<Vec2>; return { ...k, $k: k.$k.map((key) => ({ ...key, v: f(key.v) })) }; }
  const v = (staticValue(p) as Vec2 | undefined) ?? fallback;
  const out = f(v);
  return p !== null && typeof p === 'object' && !Array.isArray(p) && '$v' in p ? { ...p, $v: out } : out;
}

const r4 = (n: number) => Math.round(n * 1e4) / 1e4;

export function fitContentOps(doc: TrammeDoc, compId: string, width: number, height: number): FitContent {
  const c = doc.compositions[compId], k = Math.min(width / c.width, height / c.height);
  const at = (...p: (string | number)[]) => pointer('compositions', compId, ...p);
  const ops: Op[] = [{ op: 'replace', path: at('width'), value: width }, { op: 'replace', path: at('height'), value: height }];
  const left: string[] = [];
  if (Math.abs(k - 1) < 1e-9 && width === c.width && height === c.height) return { ops: [], factor: 1, left };
  const held = new Set(Object.values(c.layers).flatMap((l) => l.children ?? []));
  const place = ([x, y]: Vec2): Vec2 => [r4((x - c.width / 2) * k + width / 2), r4((y - c.height / 2) * k + height / 2)];
  const grow = ([x, y]: Vec2): Vec2 => [r4(x * k), r4(y * k)];
  for (const [id, l] of Object.entries(c.layers)) {
    if (held.has(id)) continue;
    const position = mapProp(l.transform?.position, [0, 0], place), scale = mapProp(l.transform?.scale, [1, 1], grow);
    if (position === null || scale === null) { left.push(id); continue; }
    ops.push({ op: 'add', path: at('layers', id, 'transform'), value: { ...(l.transform ?? {}), position, scale } });
  }
  // the camera's pan is in pixels of the frame
  const pan = c.camera?.pan;
  if (pan !== undefined) { const v = mapProp(pan, [0, 0], grow); if (v !== null) ops.push({ op: 'replace', path: at('camera', 'pan'), value: v }); }
  return { ops, factor: k, left };
}
