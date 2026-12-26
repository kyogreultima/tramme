// The repeater (plan J5): any layer repeated, on a line, a grid, a circle, a spiral, along a path or at random in a
// shape, each copy a step further in place, size, turn, see-through, colour and time. It rides on the components'
// distribution: the layer becomes a component, its instance distributed; decomposing makes the copies layers again.

import { defineComponentPlan, layoutPlacements, distributionCount } from './components.ts';
import { mixColor } from './color.ts';
import { pointer, type Op } from './ops.ts';
import { asKeyframed, propKind, resolveTokens, sampleKeyframes, staticValue } from './props.ts';
import type { Registry } from './registry.ts';
import { shiftLayerValues } from './timing.ts';
import type { Composition, Distribution, Layer, Layout, Prop, TrammeDoc, Vec2 } from './types.ts';

/** the colour setting a layer can be repeated through: its fill, or a text's colour */
export function repeatColorProp(layer: Layer, reg: Registry): string | null {
  if (!reg.hasNode(layer.type)) return null;
  const props = reg.node(layer.type).props;
  for (const name of ['fill', 'color']) if (props[name] && (props[name].type === 'paint' || props[name].type === 'color')) return name;
  return null;
}

/**
 * A layer made a repeated component: the component holds the layer (and its children) where it was, its instance
 * sits on the layer's place, distributed by `layout`, `count` copies. The component offers its colour as the
 * parameter `color`, for the colour step.
 */
export function repeatPlan(doc: TrammeDoc, reg: Registry, compId: string, layerId: string, opts: { count: number; layout: Layout; id?: string; name?: string }): { ops: Op[]; component: string; instance: string } | { error: string } {
  const host = doc.compositions[compId], layer = host?.layers[layerId];
  if (!layer) return { error: `no such layer: ${layerId}` };
  const pos = staticValue(layer.transform?.position);
  const [px, py] = Array.isArray(pos) ? pos as Vec2 : [host.width / 2, host.height / 2];
  // a frame the size of the composition, centred on the layer: the instance lands where the layer was
  const box = { x: px - host.width / 2, y: py - host.height / 2, w: host.width, h: host.height };
  let id = opts.id ?? `${layerId}-repeat`, k = 2;
  while (doc.compositions[id]) id = `${opts.id ?? `${layerId}-repeat`}${k++}`;
  const color = repeatColorProp(layer, reg), base = color ? staticValue(layer.props?.[color]) : undefined;
  const params = color && typeof base === 'string' ? { color: { targets: [`${layerId}.${color}`], type: 'color', default: base } } : undefined;
  const plan = defineComponentPlan(doc, reg, compId, [layerId], { id, name: opts.name ?? layer.name ?? layerId, box, ...(params ? { params } : {}) });
  if ('error' in plan) return plan;
  const distribute: Distribution = { count: opts.count, layout: opts.layout };
  const ops = plan.ops.map((o) => (o.op === 'add' && o.path === pointer('compositions', compId, 'layers', plan.instance) ? { ...o, value: { ...(o.value as Layer), distribute } } : o));
  return { ops, component: plan.component, instance: plan.instance };
}

/**
 * A repeated layer made layers again, as they stand at time `t` for what moves with time (the count, the steps):
 * one group per copy, placed, turned, scaled and faded as the copy was, holding a copy of the component's layers,
 * their keyframes moved by the copy's delay and coloured as it was. The component stays in the project.
 */
export function decomposePlan(doc: TrammeDoc, reg: Registry, compId: string, instanceId: string, t: number): { ops: Op[]; groups: string[] } | { error: string } {
  const host = doc.compositions[compId], inst = host?.layers[instanceId];
  const d = inst?.distribute, innerId = inst ? String(staticValue(inst.props?.comp)) : '';
  const inner: Composition | undefined = doc.compositions[innerId];
  if (!inst || !d || !inner) return { error: 'not a repeated layer' };
  if (d.layout.type === 'points' || (d.layout.type === 'scatter' && d.layout.layer) || d.rows || d.time && d.time.mode !== 'rank') return { error: 'this repetition follows another layer or data: it cannot be made layers' };
  // a step or a count read at `t`: as it is, or between its keyframes
  const num = (p: Prop<number> | undefined) => (p === undefined ? 0 : Number(propKind(p) === 'keyframes' ? sampleKeyframes('number', asKeyframed(p).$k, t, doc.tokens) : staticValue(p)) || 0);
  const n = distributionCount(d, null, null, d.count !== undefined && typeof d.count !== 'number' ? Math.round(num(d.count)) : undefined);
  const places = layoutPlacements(d.layout, n);
  const st = d.step ?? {}, offset = st.offset ?? [0, 0], dScale = num(st.scale), dRot = num(st.rotation), dOpacity = num(st.opacity);
  // the rank time field: each copy later than the one before by the amount
  const amount = d.time ? num(d.time.amount) : 0, last = d.time?.from === 'last';
  const pos = staticValue(inst.transform?.position), [ix, iy] = Array.isArray(pos) ? pos as Vec2 : [0, 0];
  const color = inner.params?.color, colorTarget = color?.targets[0];
  const parent = Object.entries(host.layers).find(([, l]) => l.children?.includes(instanceId))?.[0];
  const stack = parent ? host.layers[parent].children ?? [] : host.order, at = stack.indexOf(instanceId);
  const taken = new Set(Object.keys(host.layers));
  const fresh = (base: string) => { let v = base, k = 2; while (taken.has(v)) v = `${base}-${k++}`; taken.add(v); return v; };
  const groups: string[] = [], made: Record<string, Layer> = {};
  for (let i = 0; i < n; i++) {
    // the component's time laid on the composition's: from the instance's in point and start, later by the copy's delay
    const delay = amount * (last ? n - 1 - i : i) + (inst.in ?? 0) - (Number(staticValue(inst.props?.start)) || 0);
    const rename = new Map<string, string>();
    const copy = (id: string): string => {
      const src = inner.layers[id], nid = fresh(id);
      rename.set(id, nid);
      const l = shiftLayerValues(src, delay);
      if (delay && l.in !== undefined) l.in = Math.round((l.in + delay) * 1e6) / 1e6;
      if (delay && l.out !== undefined) l.out = Math.round((l.out + delay) * 1e6) / 1e6;
      if (l.children) l.children = l.children.map(copy);
      made[nid] = l;
      return nid;
    };
    const content = inner.order.map(copy);
    // the copy's colour, as the colour step gave it
    if (st.color && colorTarget) {
      const [lid, prop] = colorTarget.split('.'), target = rename.get(lid);
      const base = String(resolveTokens('color', color!.default ?? '#ffffff', doc.tokens));
      if (target && made[target] && propKind(made[target].props?.[prop]) === 'static') made[target] = { ...made[target], props: { ...made[target].props, [prop]: mixColor(base, String(resolveTokens('color', st.color, doc.tokens)), n > 1 ? i / (n - 1) : 0) } };
    }
    // the component's frame drawn round the instance's place: its top left at minus half its size
    const frame = fresh(`${instanceId}-frame-${i + 1}`);
    made[frame] = { type: 'group', name: `Frame ${i + 1}`, transform: { position: [-inner.width / 2, -inner.height / 2] }, children: content };
    const g = fresh(`${instanceId}-${i + 1}`), p = places[i], s = Math.max(0, 1 + dScale * i);
    made[g] = {
      type: 'group', name: `${inst.name ?? instanceId} ${i + 1}`,
      ...(inst.in !== undefined ? { in: inst.in } : {}), ...(inst.out !== undefined ? { out: inst.out } : {}),
      transform: { position: [ix + p.at[0] + offset[0] * i, iy + p.at[1] + offset[1] * i], rotation: p.rotation + dRot * i, scale: [s, s], opacity: Math.min(1, Math.max(0, 1 + dOpacity * i)) },
      children: [frame],
    };
    groups.push(g);
  }
  const ops: Op[] = [
    { op: 'remove', path: `${parent ? pointer('compositions', compId, 'layers', parent, 'children') : pointer('compositions', compId, 'order')}/${at}` },
    { op: 'remove', path: pointer('compositions', compId, 'layers', instanceId) },
    ...Object.entries(made).map(([lid, l]): Op => ({ op: 'add', path: pointer('compositions', compId, 'layers', lid), value: l })),
    ...groups.map((g, k): Op => ({ op: 'add', path: `${parent ? pointer('compositions', compId, 'layers', parent, 'children') : pointer('compositions', compId, 'order')}/${at + k}`, value: g })),
  ];
  return { ops, groups };
}
