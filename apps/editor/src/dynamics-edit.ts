// The ops of the dynamics panel (plan M4): the stages written in the layer's
// `dynamics`, the older Compress amount (folded into the compressor) taken away.

import { dynamicsOf, pointer, staticValue, type Dynamics, type Layer, type Op } from '@tramme/core';

/** the layer's dynamics as the panel shows them */
export const layerDynamics = (layer: Layer | undefined): Dynamics => {
  const c = Number(staticValue(layer?.props?.compress) ?? 0);
  return dynamicsOf(staticValue(layer?.props?.dynamics), Number.isFinite(c) ? Math.min(1, Math.max(0, c)) : 0);
};

/** the stages written over the layer's dynamics */
export function setDynamicsOps(compId: string, id: string, layer: Layer, d: Dynamics): Op[] {
  const base = pointer('compositions', compId, 'layers', id, 'props');
  return [
    { op: 'add', path: `${base}/dynamics`, value: dynamicsOf(d) },
    ...(layer.props && 'compress' in layer.props ? [{ op: 'remove', path: `${base}/compress` } as Op] : []),
  ];
}

/** one setting of one stage changed */
export function stageChanged<K extends keyof Dynamics>(d: Dynamics, stage: K, change: Partial<Dynamics[K]>): Dynamics {
  return dynamicsOf({ ...d, [stage]: { ...d[stage], ...change } });
}
