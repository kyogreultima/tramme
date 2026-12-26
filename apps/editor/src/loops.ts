// A property's keys in a loop (plan L6): the loop modifier read and set from the property's row in the timeline, and
// the turns drawn there after (and before) the keys.

import { getAt, type Keyframe, type Op, type TrammeDoc } from '@tramme/core';
import { addModifierOps } from './model.ts';

export type LoopMode = 'cycle' | 'pingpong' | 'offset' | 'continue';
export type LoopWhere = 'after' | 'before' | 'both';
export const LOOP_MODES: LoopMode[] = ['cycle', 'pingpong', 'offset', 'continue'];
export const LOOP_WHERES: LoopWhere[] = ['after', 'before', 'both'];
export interface Loop { mode: LoopMode; where: LoopWhere }

type Mod = { type: string; mode?: LoopMode; where?: LoopWhere; [k: string]: unknown };
const modsAt = (doc: TrammeDoc, path: string): Mod[] => ((getAt(doc, path) as { $mod?: Mod[] } | undefined)?.$mod ?? []);

/** the property's loop, if it has one */
export function loopOf(doc: TrammeDoc, path: string): (Loop & { index: number }) | null {
  const mods = modsAt(doc, path), index = mods.findIndex((m) => m.type === 'loop');
  return index < 0 ? null : { index, mode: mods[index].mode ?? 'cycle', where: mods[index].where ?? 'after' };
}

/** the property's loop set (added, changed in place) or taken away (null), its other modifiers kept */
export function setLoopOps(doc: TrammeDoc, path: string, loop: Loop | null): Op[] {
  const cur = loopOf(doc, path), mods = modsAt(doc, path);
  if (!loop) {
    if (!cur) return [];
    return mods.length === 1 ? [{ op: 'remove', path: `${path}/$mod` }] : [{ op: 'remove', path: `${path}/$mod/${cur.index}` }];
  }
  const value = { ...(cur ? mods[cur.index] : {}), type: 'loop', mode: loop.mode, where: loop.where };
  if (loop.where === 'after') delete (value as Partial<Mod>).where;
  return cur ? [{ op: 'replace', path: `${path}/$mod/${cur.index}`, value }] : addModifierOps(doc, path, value, undefined);
}

/** the times of the keys' turns, to draw them in the timeline: after the last key up to `until`, before the first down to 0; none for 'continue' */
export function loopGhosts(keys: readonly Keyframe[], loop: Loop, until: number, most = 200): number[] {
  if (keys.length < 2 || loop.mode === 'continue') return [];
  const a = keys[0].t, b = keys[keys.length - 1].t, d = b - a, out: number[] = [];
  if (d <= 1e-6) return [];
  const inner = keys.map((k) => k.t - a);
  const turn = (n: number) => inner.map((x) => a + n * d + (loop.mode === 'pingpong' && n % 2 ? d - x : x));
  if (loop.where !== 'before') for (let n = 1; a + n * d <= until && out.length < most; n++) for (const t of turn(n)) if (t > b + 1e-6 && t <= until) out.push(t);
  if (loop.where !== 'after') for (let n = -1; a + (n + 1) * d > 0 && out.length < most; n--) for (const t of turn(n)) if (t < a - 1e-6 && t >= 0) out.push(t);
  return [...new Set(out.map((t) => Math.round(t * 1e5) / 1e5))].sort((x, y) => x - y);
}
