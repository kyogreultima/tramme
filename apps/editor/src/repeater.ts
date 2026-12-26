// The repeater in the editor (plan J5): any layer repeated from its menu, its layout changed from the inspector,
// and made layers again. The work is core's (repeatPlan, decomposePlan, the distribution).

import { decomposePlan, repeatPlan, type Layout, type Op, type Registry, type TrammeDoc } from '@tramme/core';

export type RepeatLayout = 'list' | 'grid' | 'circle' | 'spiral' | 'scatter';
export const REPEAT_LAYOUTS: readonly RepeatLayout[] = ['list', 'grid', 'circle', 'spiral', 'scatter'];

/** a layout of this kind with settings that show it at once, sized to the composition */
export function defaultLayout(type: RepeatLayout, size: [number, number]): Layout {
  const s = Math.min(size[0], size[1]);
  switch (type) {
    case 'grid': return { type: 'grid', columns: 3, spacing: [Math.round(s / 5), Math.round(s / 5)] };
    case 'circle': return { type: 'circle', radius: Math.round(s / 3) };
    case 'spiral': return { type: 'spiral', radius: Math.round(s / 2.5), turns: 2 };
    case 'scatter': return { type: 'scatter', size: [Math.round(size[0] * 0.8), Math.round(size[1] * 0.8)], shape: 'box', seed: 1 };
    default: return { type: 'list', spacing: Math.round(s / 6) };
  }
}

/** whether a layer can be repeated: any layer but one that already repeats */
export function canRepeat(doc: TrammeDoc, compId: string, id: string): boolean {
  const l = doc.compositions[compId]?.layers[id];
  return !!l && !l.distribute;
}

/** a layer repeated: five copies in a row, the instance to select */
export function repeatOps(doc: TrammeDoc, reg: Registry, compId: string, id: string): { ops: Op[]; instance: string } | null {
  const c = doc.compositions[compId];
  const plan = repeatPlan(doc, reg, compId, id, { count: 5, layout: defaultLayout('list', [c.width, c.height]) });
  return 'error' in plan ? null : { ops: plan.ops, instance: plan.instance };
}

/** the repeated layer made layers again, as it stands at `t` */
export function decomposeOps(doc: TrammeDoc, reg: Registry, compId: string, id: string, t: number): { ops: Op[]; groups: string[] } | null {
  const plan = decomposePlan(doc, reg, compId, id, t);
  return 'error' in plan ? null : plan;
}
