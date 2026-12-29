// Path modifiers (plan J6): effects that change a shape's outline, not its pixels. A shape's modifiers apply in the
// order of its effect list, before it is drawn; each setting animates like any other. On a layer that is not a shape
// they do nothing.

import { cutPath, inflatePath, offsetPath, roughenPath, roundPath, simplifyPath, twistPath, zigzagPath, type EffectType, type PathValue } from '@tramme/core';

const PATH = 'Path';
const mod = <P,>(e: Omit<EffectType<P>, 'stage' | 'category'> & { outline(pv: PathValue, p: P): PathValue }): EffectType<P> => ({ ...e, category: PATH, stage: 'layer' });

export const pathOffset = mod<{ amount: number }>({
  type: 'path.offset', title: 'Offset path', description: 'Grows or shrinks the outline',
  props: { amount: { type: 'number', default: 10, step: 0.5, unit: 'px', label: 'Amount' } },
  outline: (pv, p) => offsetPath(pv, p.amount),
});
export const pathZigzag = mod<{ size: number; ridges: number; phase: number }>({
  type: 'path.zigzag', title: 'Zigzag', description: 'Sharp points along the outline',
  props: {
    size: { type: 'number', default: 8, step: 0.5, unit: 'px', label: 'Size' },
    ridges: { type: 'number', default: 5, min: 0, step: 0.5, label: 'Ridges per 100 px' },
    phase: { type: 'number', default: 0, step: 1, unit: 'deg', label: 'Phase' },
  },
  outline: (pv, p) => zigzagPath(pv, p.size, p.ridges, false, p.phase),
});
export const pathWave = mod<{ size: number; ridges: number; phase: number }>({
  type: 'path.wave', title: 'Waves', description: 'Smooth waves along the outline',
  props: { ...pathZigzag.props, ridges: { ...pathZigzag.props.ridges, default: 3 } },
  outline: (pv, p) => zigzagPath(pv, p.size, p.ridges, true, p.phase),
});
export const pathTwist = mod<{ angle: number; center: [number, number] }>({
  type: 'path.twist', title: 'Twist', description: 'Turns the edge more than the middle',
  props: {
    angle: { type: 'number', default: 45, step: 1, unit: 'deg', label: 'Angle' },
    center: { type: 'vec2', default: [0, 0], label: 'Center' },
  },
  outline: (pv, p) => twistPath(pv, p.angle, p.center),
});
export const pathInflate = mod<{ amount: number }>({
  type: 'path.inflate', title: 'Bloat and pucker', description: 'Bows each side out (positive) or in (negative)',
  props: { amount: { type: 'number', default: 0.3, min: -1, max: 1, step: 0.05, label: 'Amount' } },
  outline: (pv, p) => inflatePath(pv, p.amount),
});
export const pathSimplify = mod<{ tolerance: number }>({
  type: 'path.simplify', title: 'Simplify', description: 'Fewer points, smoothed',
  props: { tolerance: { type: 'number', default: 2, min: 0, step: 0.5, unit: 'px', label: 'Tolerance' } },
  outline: (pv, p) => simplifyPath(pv, p.tolerance),
});
export const pathRound = mod<{ radius: number }>({
  type: 'path.round', title: 'Round corners', description: 'Rounds the sharp corners',
  props: { radius: { type: 'number', default: 12, min: 0, step: 0.5, unit: 'px', label: 'Radius' } },
  outline: (pv, p) => roundPath(pv, p.radius),
});
export const pathRoughen = mod<{ size: number; detail: number; seed: number }>({
  type: 'path.roughen', title: 'Roughen', description: 'A rough, uneven edge',
  props: {
    size: { type: 'number', default: 4, min: 0, step: 0.5, unit: 'px', label: 'Size' },
    detail: { type: 'number', default: 10, min: 0.5, step: 0.5, label: 'Points per 100 px' },
    seed: { type: 'number', default: 1, step: 1, label: 'Seed' },
  },
  outline: (pv, p) => roughenPath(pv, p.size, p.detail, p.seed),
});
export const pathCut = mod<{ angle: number; position: number }>({
  type: 'path.cut', title: 'Cut', description: 'Cuts the shape by a line, one side kept',
  props: {
    angle: { type: 'number', default: 0, step: 1, unit: 'deg', label: 'Angle' },
    position: { type: 'number', default: 0, step: 1, unit: 'px', label: 'Position' },
  },
  outline: (pv, p) => cutPath(pv, p.angle, p.position),
});

export const PATH_MODS: EffectType[] = [pathOffset, pathZigzag, pathWave, pathTwist, pathInflate, pathSimplify, pathRound, pathRoughen, pathCut] as EffectType[];
