// A clip frozen, reversed or played at another speed (plan L14): what the format already knows (a speed of 0 holds the
// frame, under 0 plays backwards, a speed curve ramps), now one gesture each. The clip keeps showing the same part of its
// file: its length follows its speed.

import { applyOps, pointer, shiftLayerOps, splitLayerOps, staticValue, type Op, type TrammeDoc } from '@tramme/core';
import { freshId } from './model.ts';

const r4 = (x: number) => +x.toFixed(4);
/** the clips that play their file at a speed: videos and sounds */
export const hasSpeed = (type: string) => type === 'video' || type === 'audio';

/** the clip's speed when it holds one (null when it ramps) */
export function speedOf(doc: TrammeDoc, compId: string, id: string): number | null {
  const v = doc.compositions[compId]?.layers[id]?.props?.rate;
  if (v === undefined) return 1;
  const s = staticValue(v);
  return typeof s === 'number' ? s : null;
}

const propOp = (doc: TrammeDoc, compId: string, id: string, key: string, value: unknown): Op => {
  const l = doc.compositions[compId].layers[id];
  return l.props ? { op: 'add', path: pointer('compositions', compId, 'layers', id, 'props', key), value } : { op: 'add', path: pointer('compositions', compId, 'layers', id, 'props'), value: { [key]: value } };
};

/** the clip at another speed (its sign kept: a reversed clip stays reversed), its length following so it shows the same part of its file; the pitch kept or not */
export function speedOps(doc: TrammeDoc, compId: string, id: string, speed: number, keepPitch?: boolean): Op[] {
  const c = doc.compositions[compId], l = c?.layers[id], was = speedOf(doc, compId, id);
  if (!l || !hasSpeed(l.type) || was === null || speed <= 0 || was === 0) return [];
  // forwards up to a time-lapse of ×100, backwards up to ×4 (the node's range, plan N5)
  speed = Math.min(speed, was < 0 ? 4 : 100);
  const next = r4(Math.sign(was) * speed), from = l.in ?? 0, to = l.out ?? c.duration;
  const ops: Op[] = [propOp(doc, compId, id, 'rate', next)];
  ops.push({ op: 'add', path: pointer('compositions', compId, 'layers', id, 'out'), value: r4(from + ((to - from) * Math.abs(was)) / speed) });
  if (keepPitch !== undefined) ops.push(...(keepPitch ? [{ op: 'add' as const, path: pointer('compositions', compId, 'layers', id, 'props', 'keepPitch'), value: true }] : l.props?.keepPitch !== undefined ? [{ op: 'remove' as const, path: pointer('compositions', compId, 'layers', id, 'props', 'keepPitch') }] : []));
  // the first operation makes `props` when the clip had none: the others go into it
  return ops;
}

/** the clip played backwards: the same part of its file, from its end to its start */
export function reverseOps(doc: TrammeDoc, compId: string, id: string): Op[] {
  const c = doc.compositions[compId], l = c?.layers[id], rate = speedOf(doc, compId, id);
  if (!l || !hasSpeed(l.type) || rate === null || rate === 0) return [];
  const start = Number(staticValue(l.props?.start) ?? 0) || 0, span = (l.out ?? c.duration) - (l.in ?? 0);
  const d1 = applyOps(doc, [propOp(doc, compId, id, 'rate', -rate)]).doc;
  return [propOp(doc, compId, id, 'rate', -rate), propOp(d1, compId, id, 'start', r4(Math.max(0, start + span * rate)))];
}

/** the clip frozen at `at` for `hold` seconds: cut there, the picture held, the rest played on after it (plan L14) */
export function freezeOps(doc: TrammeDoc, compId: string, id: string, at: number, hold = 2): { ops: Op[]; frozen: string } | null {
  const l = doc.compositions[compId]?.layers[id];
  if (!l || l.type !== 'video' || speedOf(doc, compId, id) === null) return null;
  const cut = splitLayerOps(doc, compId, id, at);
  if (!cut) return null;
  let d = applyOps(doc, cut.ops).doc;
  const c = d.compositions[compId], rest = c.layers[cut.id];
  // the held picture: the rest's first frame, `hold` seconds long, just under the rest in the stack
  const frozen = freshId(c.layers, `${id}-hold`);
  const still = { ...structuredClone(rest), in: r4(at), out: r4(at + hold), props: { ...rest.props, rate: 0 } };
  delete (still as { markers?: unknown }).markers;
  const list = c.order.includes(cut.id) ? c.order : null;
  const ops: Op[] = [...cut.ops, ...shiftLayerOps(d, compId, cut.id, hold), { op: 'add', path: pointer('compositions', compId, 'layers', frozen), value: still }];
  d = applyOps(doc, ops).doc;
  const order = d.compositions[compId].order;
  if (list) { const i = order.indexOf(cut.id); ops.push({ op: 'replace', path: pointer('compositions', compId, 'order'), value: [...order.slice(0, i), frozen, ...order.slice(i)] }); }
  return { ops, frozen };
}

/** the clip's speed ramping from its speed at `from` to `speed` at `to` (a speed curve); the clip keeps its length */
export function rampOps(doc: TrammeDoc, compId: string, id: string, from: number, to: number, speed: number): Op[] {
  const c = doc.compositions[compId], l = c?.layers[id], was = speedOf(doc, compId, id);
  if (!l || !hasSpeed(l.type) || was === null || speed <= 0) return [];
  const a = Math.max(l.in ?? 0, from), b = Math.min(l.out ?? c.duration, to);
  if (b - a < 1 / c.fps) return [];
  return [propOp(doc, compId, id, 'rate', { $k: [{ t: r4(a), v: was }, { t: r4(b), v: r4(Math.sign(was || 1) * speed) }] })];
}

/** a speed typed as a percentage (« 150 % »), a factor (« 2x ») or a length wanted (« 3.5 s »); null when it reads as none */
export function readSpeed(text: string, length: number, current: number): number | null {
  const v = text.trim().replace(',', '.').toLowerCase();
  const n = parseFloat(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (/s$/.test(v) && !/x$/.test(v)) return length > 0 ? r4((length * Math.abs(current)) / n) : null;
  if (/x$|×$/.test(v)) return r4(n);
  return r4(n / 100);
}
