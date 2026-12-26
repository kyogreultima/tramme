// Three-point editing (plan L17.2): of the four marks (the source's in and out, the timeline's in and out), three
// are enough, the fourth follows; and a clip of the timeline replaced by the source, its length and its effects kept.

import { linkedIds, pointer, staticValue, type Composition, type Op, type TrammeDoc } from '@tramme/core';
import { mediaPropOf } from './layer-ops.ts';

export interface Marks {
  /** the source's in and out (s of its file) */
  srcIn: number | null; srcOut: number | null;
  /** the file's length, when known */
  length?: number;
  /** the timeline's in and out marks (s of the composition), and its playhead */
  tlIn?: number; tlOut?: number; playhead: number;
}

const r = (x: number) => Math.round(x * 1e4) / 1e4;

/**
 * What a three-point edit puts on the timeline: the part of the file (from..to) and where it starts (at). The
 * timeline's in is its in mark, or the playhead when it has no out mark either. With the four marks, the source's
 * part is cut to the timeline's length. Null when the marks cannot say (no part of the file at all).
 */
export function threePoint(m: Marks): { from: number; to: number; at: number } | null {
  const len = m.length ?? Infinity;
  const tlIn = m.tlIn ?? (m.tlOut === undefined ? m.playhead : undefined), tlOut = m.tlOut;
  const span = tlIn !== undefined && tlOut !== undefined && tlOut > tlIn ? tlOut - tlIn : null;
  let from = m.srcIn, to = m.srcOut;
  if (from !== null && to !== null) {
    if (to <= from) return null;
    if (span !== null && to - from > span) to = from + span;
  } else if (from !== null) to = span !== null ? from + span : len;
  else if (to !== null) from = span !== null ? Math.max(0, to - span) : 0;
  else if (span !== null) { from = 0; to = span; }
  else return null;
  to = Math.min(to!, len);
  if (!Number.isFinite(to) || to <= from!) return null;
  // no timeline in: the part ends on the timeline's out (backtimed)
  const at = tlIn !== undefined ? tlIn : tlOut! - (to - from!);
  return at < 0 ? null : { from: r(from!), to: r(to), at: r(at) };
}

/** the timeline's in and out marks of a composition, each when it is set */
export function timelineMarks(c: Composition): { tlIn?: number; tlOut?: number } {
  const a = c.markers?.find((x) => x.kind === 'in')?.t, b = c.markers?.find((x) => x.kind === 'out')?.t;
  return { ...(a !== undefined ? { tlIn: a } : {}), ...(b !== undefined ? { tlOut: b } : {}) };
}

/**
 * A clip replaced by another media from its in mark (or so that it ends on its out mark): its place, its length, its
 * transform and its effects kept; the clips linked to it that played the same file (its sound) follow.
 */
export function replaceClipOps(doc: TrammeDoc, compId: string, id: string, media: string, srcIn: number | null, srcOut: number | null): Op[] {
  const c = doc.compositions[compId], l = c?.layers[id], kind = l && mediaPropOf(l), a = doc.assets[media];
  if (!l || !kind || !a || a.type !== kind.type) return [];
  const rate = Math.abs(Number(staticValue(l.props?.rate)) || 1), long = ((l.out ?? c.duration) - (l.in ?? 0)) * rate;
  const start = srcIn ?? (srcOut !== null ? Math.max(0, srcOut - long) : 0);
  const old = l.props?.[kind.prop];
  const ops: Op[] = [];
  for (const x of linkedIds(c, id)) {
    const lx = c.layers[x], kx = mediaPropOf(lx);
    if (!kx || (x !== id && lx.props?.[kx.prop] !== old)) continue;
    // a sound clip linked to a video plays the video's file: it takes the new one when the new one is a video too
    if (x !== id && kx.type !== kind.type && !(kx.type === 'audio' && a.type === 'video')) continue;
    ops.push({ op: 'add', path: pointer('compositions', compId, 'layers', x, 'props', kx.prop), value: media });
    ops.push({ op: 'add', path: pointer('compositions', compId, 'layers', x, 'props', 'start'), value: r(start) });
  }
  return ops;
}
