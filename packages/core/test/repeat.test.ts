import { describe, expect, it } from 'vitest';
import { applyOps, decomposePlan, Evaluator, layoutPlacements, repeatPlan } from '../src/index.ts';
import { builtinRegistry } from '@tramme/nodes';

const reg = builtinRegistry();
const doc = () => ({
  schema: 'tramme/1', meta: { title: 'd' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: 1280, height: 720, fps: 30, duration: 2, order: ['dot'], layers: {
    dot: { type: 'shape.ellipse', name: 'Dot', transform: { position: [640, 360], scale: { $k: [{ t: 0, v: [0, 0] }, { t: 0.5, v: [1, 1] }] } }, props: { size: [40, 40], fill: '#ff0000' } },
  } } },
}) as any;

describe('new layouts (plan J5)', () => {
  it('lays a spiral out from the middle', () => {
    const s = layoutPlacements({ type: 'spiral', radius: 100, turns: 1, start: 0 }, 5);
    expect(s[0].at).toEqual([0, 0]);
    expect(s[4].at[0]).toBeCloseTo(100, 6);
    expect(Math.hypot(...s[2].at)).toBeCloseTo(50, 6);
  });
  it('scatters at random inside a box or an ellipse, the same from the same seed', () => {
    const a = layoutPlacements({ type: 'scatter', size: [200, 100], seed: 3 }, 50);
    expect(a.every((p) => Math.abs(p.at[0]) <= 100 && Math.abs(p.at[1]) <= 50)).toBe(true);
    expect(layoutPlacements({ type: 'scatter', size: [200, 100], seed: 3 }, 50)).toEqual(a);
    expect(layoutPlacements({ type: 'scatter', size: [200, 100], seed: 4 }, 50)).not.toEqual(a);
    const e = layoutPlacements({ type: 'scatter', size: [200, 200], shape: 'ellipse', seed: 1 }, 50);
    expect(e.every((p) => Math.hypot(...p.at) <= 100.001)).toBe(true);
  });
});

describe('a layer repeated (plan J5)', () => {
  it('becomes a component distributed where the layer was, its colour offered', () => {
    const plan = repeatPlan(doc(), reg, 'main', 'dot', { count: 5, layout: { type: 'list', spacing: 60 } });
    if ('error' in plan) throw new Error(plan.error);
    const d = applyOps(doc(), plan.ops).doc;
    const inst = d.compositions.main.layers[plan.instance];
    expect(inst.transform.position).toEqual([640, 360]);
    expect(inst.distribute).toEqual({ count: 5, layout: { type: 'list', spacing: 60 } });
    expect(d.compositions[plan.component].params.color).toMatchObject({ targets: ['dot.fill'], default: '#ff0000' });
    const placed = new Evaluator(d, reg).layerAt(plan.instance, 1).props.$instances as any[];
    expect(placed.map((p) => p.at[0])).toEqual([-120, -60, 0, 60, 120]);
  });
  it('steps each copy in place, size, turn, see-through and colour; a keyframed count', () => {
    const plan = repeatPlan(doc(), reg, 'main', 'dot', { count: 3, layout: { type: 'list', spacing: 0 } }) as any;
    const d = applyOps(doc(), plan.ops).doc;
    const inst = d.compositions.main.layers[plan.instance];
    inst.distribute.step = { offset: [10, 0], scale: -0.25, rotation: 15, opacity: -0.3, color: '#0000ff' };
    inst.distribute.count = { $k: [{ t: 0, v: 1 }, { t: 1, v: 3 }] };
    const ev = new Evaluator(d, reg);
    expect((ev.layerAt(plan.instance, 0).props.$instances as any[]).length).toBe(1);
    const placed = ev.layerAt(plan.instance, 1).props.$instances as any[];
    expect(placed.map((p) => p.at[0])).toEqual([0, 10, 20]);
    expect(placed.map((p) => p.rotation)).toEqual([0, 15, 30]);
    expect(placed.map((p) => p.scale)).toEqual([1, 0.75, 0.5]);
    expect(placed[2].opacity).toBeCloseTo(0.4, 9);
    expect(placed[0].instance.params?.color ?? placed[0].instance).toBeDefined();
  });
  it('is made layers again: one group per copy, placed and timed as the copy was', () => {
    const plan = repeatPlan(doc(), reg, 'main', 'dot', { count: 3, layout: { type: 'list', spacing: 100 } }) as any;
    const d = applyOps(doc(), plan.ops).doc;
    const inst = d.compositions.main.layers[plan.instance];
    inst.distribute.step = { scale: -0.5, color: '#0000ff' };
    inst.distribute.time = { mode: 'rank', amount: 0.2 };
    const out = decomposePlan(d, reg, 'main', plan.instance, 0);
    if ('error' in out) throw new Error(out.error);
    const after = applyOps(d, out.ops).doc, L = after.compositions.main.layers;
    expect(after.compositions.main.order).toEqual(out.groups);
    expect(out.groups.map((g) => L[g].transform.position)).toEqual([[540, 360], [640, 360], [740, 360]]);
    expect(L[out.groups[2]].transform.scale).toEqual([0, 0]);
    // the last copy's dot: its scale keys 0.4 s later (0.2 s a copy), its colour blue, as the evaluator delays it
    const frame = L[L[out.groups[2]].children[0]], content = L[frame.children[0]], dot = L[content.children[0]];
    expect(dot.transform.scale.$k[1].t).toBeCloseTo(0.9, 6);
    expect(dot.props.fill).toBe('#0000ff');
    expect((new Evaluator(d, reg).layerAt(plan.instance, 0).props.$instances as any[])[2].delay).toBeCloseTo(0.4, 9);
  });
});
