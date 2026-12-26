// How layers drawn by code come into a vector export (plan D16). A node with
// a canvas drawing is recorded (record2d.ts) with a host like the renderer's;
// what the recording cannot carry, and a node drawn with WebGL, comes as the
// layer's picture when the caller can draw one (a page or the plugins'
// sandbox), and is left out otherwise.

import { applyMat, readableProps, fitText, graphemes, invertMat, layerMatrix, matMul, parentOf, textUnits, type CodeDrawing, type Evaluator, type Host, type LayerPicture, type Mat2D, type Registry, type TrammeDoc , animatorStates, mirrorCanvas, layoutDirection } from '@tramme/core';
export type { CodeDrawing, LayerPicture };

type ReadAsset = (id: string) => { data: Uint8Array; mime: string } | null;

/**
 * A host for drawings recorded where nothing is drawn (the command line's
 * process): the document's assets as data (a font's family, a JSON file's
 * content), the other layers, and simulations stepped from the layer's start.
 * A picture asset is not loaded here: the node that needs one fails, and the
 * layer is reported.
 */
export function plainHost(doc: TrammeDoc, reg: Registry, ev: Evaluator, readAsset: ReadAsset | undefined, compId: string, t: number, layerId: string): Host {
  const comp = doc.compositions[compId];
  const fps = comp.fps;
  const json = new Map<string, unknown>();
  const sims = new Map<string, { frame: number; state: unknown }>();
  const hostAt = (time: number, id: string): Host => ({
    layerId: id,
    layerIn: comp.layers[id]?.in ?? 0, layerOut: comp.layers[id]?.out ?? comp.duration, lang: typeof doc.meta?.lang === 'string' ? doc.meta.lang : undefined,
    t: time,
    frame: Math.round(time * fps),
    fps,
    width: comp.width,
    height: comp.height,
    duration: comp.duration,
    fitText, graphemes, textUnits, animatorStates, mirror: mirrorCanvas, layoutDirection,
    asset: (<T>(assetId: string): T => {
      const a = doc.assets[assetId];
      if (!a) throw new Error(`unknown asset: ${assetId}`);
      if (a.type === 'font') return (a.family || assetId) as T;
      if (a.type === 'json') {
        if (!json.has(assetId)) {
          const f = readAsset?.(assetId);
          json.set(assetId, f ? JSON.parse(new TextDecoder().decode(f.data)) : null);
        }
        const v = json.get(assetId);
        if (v === null || v === undefined) throw new Error(`host.asset: the file of "${assetId}" was not found`);
        return v as T;
      }
      throw new Error(`host.asset: the asset "${assetId}" (${a.type}) is not loaded in a vector export`);
    }) as Host['asset'],
    assetInfo: (assetId) => {
      const a = doc.assets[assetId];
      if (!a) throw new Error(`unknown asset: ${assetId}`);
      return a;
    },
    assetUrl: (assetId) => String(doc.assets[assetId]?.src ?? ''),
    compositionSize: (cid) => { const c = doc.compositions[cid]; return c ? { width: c.width, height: c.height, duration: c.duration } : null; },
    layer: (lid) => {
      try {
        if (!comp.layers[lid]) return null;
        const L = ev.layerAt(lid, time, compId);
        return { props: readableProps(L.node, L.props), transform: L.transform, in: L.layer.in ?? 0, out: L.layer.out ?? comp.duration };
      } catch { return null; }
    },
    valueAt: (prop, at) => { try { return ev.value(`${id}.${prop}`, at, compId); } catch { return undefined; } },
    state: (<T>() => stateOf(id, time) as T) as Host['state'],
    defer: () => {},
  });
  // a simulation stepped in order from the layer's in point, as the renderer does it
  const stateOf = (id: string, time: number): unknown => {
    const layer = comp.layers[id];
    const sim = layer && reg.hasNode(layer.type) ? reg.node(layer.type).simulate : undefined;
    if (!sim) return undefined;
    const start = layer.in ?? 0, target = Math.max(0, Math.round((time - start) * fps));
    let s = sims.get(id);
    if (!s || s.frame > target) s = { frame: -1, state: undefined };
    const at = (f: number) => ({ props: ev.layerAt(id, start + f / fps, compId).props, host: hostAt(start + f / fps, id) });
    if (s.frame < 0) { const a = at(0); s = { frame: 0, state: sim.init(a.props, a.host) }; }
    while (s.frame < target) { const a = at(s.frame + 1); s.state = sim.step(s.state, a.props, 1 / fps, a.host); s.frame++; }
    sims.set(id, s);
    return s.state;
  };
  return hostAt(t, layerId);
}

/** a layer's matrix from its local space to its composition's (its own transform, then its parents'); `from` its parent's space when `own` is false */
export function worldMatrix(doc: TrammeDoc, ev: Evaluator, compId: string, layerId: string, t: number, own = true): Mat2D {
  const comp = doc.compositions[compId];
  let m: Mat2D = [1, 0, 0, 1, 0, 0];
  try {
    for (let id: string | null = own ? layerId : parentOf(comp, layerId); id; id = parentOf(comp, id)) m = matMul(layerMatrix(ev.layerAt(id, t, compId).transform), m);
  } catch { m = [1, 0, 0, 1, 0, 0]; }
  return m;
}

/** the composition's frame in a layer's local space (through its parents' transforms), as a rectangle around it */
export function frameInLayer(doc: TrammeDoc, ev: Evaluator, compId: string, layerId: string, t: number): LayerPicture['box'] {
  const comp = doc.compositions[compId];
  const k = invertMat(worldMatrix(doc, ev, compId, layerId, t));
  if (!k) return { x: 0, y: 0, w: comp.width, h: comp.height };
  const pts = [[0, 0], [comp.width, 0], [comp.width, comp.height], [0, comp.height]].map(([x, y]) => applyMat(k, [x, y]));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x = Math.floor(Math.min(...xs)), y = Math.floor(Math.min(...ys));
  return { x, y, w: Math.ceil(Math.max(...xs)) - x, h: Math.ceil(Math.max(...ys)) - y };
}

/** the content of the document's JSON assets for an evaluator: the caller's when it has them loaded, else read from the asset files */
export function jsonData(code: CodeDrawing | undefined, readAsset: ReadAsset | undefined): (assetId: string) => unknown {
  if (code?.data) return code.data;
  const kept = new Map<string, unknown>();
  return (id) => {
    if (!kept.has(id)) {
      let v: unknown;
      try { const f = readAsset?.(id); v = f ? JSON.parse(new TextDecoder().decode(f.data)) : undefined; } catch { v = undefined; }
      kept.set(id, v);
    }
    return kept.get(id);
  };
}
