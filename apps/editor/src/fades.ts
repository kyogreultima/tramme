// A sound clip's fades in the timeline (plan M2): the names of their shapes,
// the curve drawn over the waveform, and the ops a double-click or a shape
// chosen with the mouse commits.

import { fadeShape, pointer, staticValue, type Composition, type FadeCurve, type Layer, type Op } from '@tramme/core';
import { m, t } from './i18n/index.ts';

const NAMES: Record<FadeCurve, string> = {
  linear: m('motion.ease.linear'), equalPower: m('inspector.equalPower'), log: m('inspector.fadeLog'), sCurve: m('inspector.sCurve'),
};
export const fadeCurveName = (c: FadeCurve): string => t(NAMES[c]);

/** the clip's fade shape: its own, or straight */
export function fadeCurveOf(layer: Layer): FadeCurve {
  const v = staticValue(layer.props?.fadeCurve);
  return v === 'equalPower' || v === 'log' || v === 'sCurve' ? v : 'linear';
}

/**
 * The gain of a fade drawn in a box of 100 × 100 (the top is full, the
 * bottom silent): rising from the left for a fade in, falling to the right
 * for a fade out; closed along the top, so it fills the part the fade takes away.
 */
export function fadePath(curve: FadeCurve, side: 'in' | 'out', steps = 24): { area: string; line: string } {
  const pts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps, g = fadeShape(side === 'in' ? u : 1 - u, curve);
    pts.push(`${(u * 100).toFixed(2)} ${(100 - g * 100).toFixed(2)}`);
  }
  return { area: `M0 0 L${pts.join(' L')} L100 0 Z`, line: `M${pts.join(' L')}` };
}

/** how long a clip on a sequence's track shares with the one before it on the same track, where the two sounds cross (plan M2) */
export function overlapIn(c: Composition, id: string): number {
  const l = c.layers[id];
  if (c.kind !== 'sequence' || !l?.track) return 0;
  const a = l.in ?? 0, b = l.out ?? c.duration;
  let lap = 0;
  for (const [oid, o] of Object.entries(c.layers)) {
    if (oid === id || o.track !== l.track || (o.type !== 'audio' && o.type !== 'video')) continue;
    const oa = o.in ?? 0, ob = o.out ?? c.duration;
    if (oa < a && ob > a) lap = Math.max(lap, Math.min(ob, b) - a);
  }
  return lap;
}

/** sets the clip's fade at one end: none when it has one, else `seconds` (at most half the clip) */
export function toggleFadeOps(compId: string, id: string, layer: Layer, side: 'in' | 'out', seconds: number, clipSeconds: number): Op[] {
  const name = side === 'in' ? 'fadeIn' : 'fadeOut';
  const now = Number(staticValue(layer.props?.[name]) ?? 0) || 0;
  const v = now > 0.001 ? 0 : +Math.min(seconds, Math.max(0.05, clipSeconds / 2)).toFixed(3);
  return [{ op: 'add', path: pointer('compositions', compId, 'layers', id, 'props', name), value: v }];
}

/** sets the shape of the clip's fades (straight takes the prop away) */
export function fadeCurveOps(compId: string, id: string, layer: Layer, curve: FadeCurve): Op[] {
  const path = pointer('compositions', compId, 'layers', id, 'props', 'fadeCurve');
  if (curve === 'linear') return layer.props && 'fadeCurve' in layer.props ? [{ op: 'remove', path }] : [];
  return fadeCurveOf(layer) === curve ? [] : [{ op: 'add', path, value: curve }];
}
