import { describe, expect, it } from 'vitest';
import { applyOps, splitLayerOps, validate, type TrammeDoc } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { choiceName, choiceOf, cutNear, outgoingOf, TRANSITION_KINDS, transitionChoices, transitionPlan } from '../src/transitions.ts';
import { duplicateOps } from '../src/model.ts';

/** two shots of one take cut at 4 s: the first plays the file from 0, the second from 10 s */
function cut(secondStart = 10): TrammeDoc {
  return {
    schema: 'tramme/1', meta: { title: 'cut' }, tokens: {}, root: 'main', assets: { take: { type: 'video', src: 'take.mp4' } },
    compositions: { main: { name: 'Main', width: 640, height: 360, fps: 20, duration: 8, background: null, order: ['two', 'one'], layers: {
      one: { type: 'video', in: 0, out: 4, props: { video: 'take', start: 0 } },
      two: { type: 'video', in: 4, out: 8, props: { video: 'take', start: secondStart } },
    } } },
  } as TrammeDoc;
}

const apply = (doc: TrammeDoc, plan: ReturnType<typeof transitionPlan>) => {
  if ('error' in plan) throw new Error(plan.error);
  return applyOps(doc, plan.ops).doc;
};

describe('a transition put on a cut', () => {
  it('finds the shot that ends where this one starts', () => {
    expect(outgoingOf(cut(), 'main', 'two')).toBe('one');
    expect(outgoingOf(cut(), 'main', 'one')).toBeNull();
  });

  it('overlaps the two shots by its length, centred on the cut, from the handles of the file', () => {
    const doc = apply(cut(), transitionPlan(cut(), 'main', 'two', 'crossfade', 1, () => 30));
    const c = doc.compositions.main;
    expect(c.layers.two.in).toBe(3.5);
    expect(c.layers.two.props!.start).toBe(9.5);
    expect(c.layers.one.out).toBe(4.5);
    expect(c.layers.two.effects).toEqual([{ id: 'transition', type: 'fx.transition', props: { from: 'one', kind: 'crossfade', duration: 1 } }]);
    // the incoming shot drawn above the outgoing one (the order runs from the bottom up)
    expect(c.order).toEqual(['one', 'two']);
    expect(validate(doc, builtinRegistry())).toEqual([]);
  });

  it('takes from the other side what one file lacks', () => {
    // the second shot starts 0.2 s into the file: it can start only 0.2 s earlier
    const doc = apply(cut(0.2), transitionPlan(cut(0.2), 'main', 'two', 'push', 1, () => 30));
    expect(doc.compositions.main.layers.two.in).toBe(3.8);
    expect(doc.compositions.main.layers.one.out).toBe(4.8);
  });

  it('says so when the files have no handle left', () => {
    // nothing before the second shot's start, and the first shot already at the end of a 4 s file
    expect(transitionPlan(cut(0), 'main', 'two', 'crossfade', 1, () => 4)).toEqual({ error: 'no-handle', missing: 1 });
  });

  it('changes its length around the same cut when it is put again', () => {
    const once = apply(cut(), transitionPlan(cut(), 'main', 'two', 'crossfade', 1, () => 30));
    const twice = apply(once, transitionPlan(once, 'main', 'two', 'dip', 0.4, () => 30));
    const c = twice.compositions.main;
    expect(c.layers.two.in).toBe(3.8);
    expect(c.layers.two.props!.start).toBe(9.8);
    expect(c.layers.two.effects).toHaveLength(1);
    expect(c.layers.two.effects![0].props).toMatchObject({ kind: 'dip', duration: 0.4, from: 'one' });
  });

  it('keeps to whole frames', () => {
    const doc = apply(cut(), transitionPlan(cut(), 'main', 'two', 'push', 0.5, () => 30));
    const c = doc.compositions.main, fps = c.fps;
    for (const x of [c.layers.two.in!, c.layers.one.out!, c.layers.two.effects![0].props!.duration as number]) expect(Math.abs(x * fps - Math.round(x * fps))).toBeLessThan(1e-6);
  });
});

// plan G1.2: a transition of a plugin is put, changed and stretched like the built-in one
describe('a transition of a plugin', () => {
  const iris = {
    type: 'demo.iris', title: 'Iris', category: 'Transitions', stage: 'layer' as const, transition: true,
    props: { from: { type: 'layer' as const, default: null, nullable: true }, duration: { type: 'number' as const, default: 0.6, min: 0.04 }, sound: { type: 'bool' as const, default: true }, softness: { type: 'number' as const, default: 0.2 } },
    gl: { code: 'vec4 effect(vec2 uv) { return texture(uImage, uv); }' },
  };
  const reg = builtinRegistry().use({ meta: { name: 'demo' }, effects: [iris] }, 'demo.js');

  it('is offered beside the built-in kinds', () => {
    expect(transitionChoices(reg)).toEqual([...TRANSITION_KINDS, { effect: 'demo.iris' }]);
    expect(choiceName({ effect: 'demo.iris' }, reg)).toBe('Iris');
  });

  it('is put on a cut with its overlap, and the document stays valid', () => {
    const doc = apply(cut(), transitionPlan(cut(), 'main', 'two', { effect: 'demo.iris' }, 1, undefined, reg));
    const fx = doc.compositions.main.layers.two.effects![0];
    expect(fx).toMatchObject({ type: 'demo.iris', props: { from: 'one', duration: 1 } });
    expect(doc.compositions.main.layers.two.in).toBe(3.5);
    expect(validate(doc, reg)).toEqual([]);
  });

  it('changed for another keeps its length, its sound and the settings both have; changed back, the kind comes again', () => {
    let doc = apply(cut(), transitionPlan(cut(), 'main', 'two', 'push', 1, undefined, reg));
    doc = applyOps(doc, [{ op: 'add', path: '/compositions/main/layers/two/effects/0/props/sound', value: false }]).doc;
    doc = apply(doc, transitionPlan(doc, 'main', 'two', { effect: 'demo.iris' }, 1, undefined, reg));
    const fx = doc.compositions.main.layers.two.effects!;
    expect(fx).toHaveLength(1);
    expect(fx[0].type).toBe('demo.iris');
    expect(fx[0].props).toEqual({ from: 'one', duration: 1, sound: false });
    expect(doc.compositions.main.layers.two.in).toBe(3.5);
    doc = apply(doc, transitionPlan(doc, 'main', 'two', 'slide', 1, undefined, reg));
    expect(doc.compositions.main.layers.two.effects![0]).toMatchObject({ type: 'fx.transition', props: { from: 'one', duration: 1, kind: 'slide', sound: false } });
    expect(choiceOf(doc.compositions.main.layers.two.effects![0])).toBe('slide');
  });

  it('stretched, keeps its type and settings around the same cut', () => {
    let doc = apply(cut(), transitionPlan(cut(), 'main', 'two', { effect: 'demo.iris' }, 1, undefined, reg));
    doc = applyOps(doc, [{ op: 'add', path: '/compositions/main/layers/two/effects/0/props/softness', value: 0.5 }]).doc;
    doc = apply(doc, transitionPlan(doc, 'main', 'two', choiceOf(doc.compositions.main.layers.two.effects![0]), 2, undefined, reg));
    expect(doc.compositions.main.layers.two.effects![0]).toMatchObject({ type: 'demo.iris', props: { duration: 2, softness: 0.5 } });
    expect(doc.compositions.main.layers.two.in).toBe(3);
  });

  it('cut in two: the transition stays with the first part, and a shot that came from the clip comes from its second part', () => {
    let doc = apply(cut(), transitionPlan(cut(), 'main', 'two', { effect: 'demo.iris' }, 1, undefined, reg));
    const split = splitLayerOps(doc, 'main', 'two', 6)!;
    doc = applyOps(doc, split.ops).doc;
    expect(doc.compositions.main.layers.two.effects).toHaveLength(1);
    expect(doc.compositions.main.layers[split.id].effects ?? []).toEqual([]);
    // the first shot cut in two: the clip coming in after the cut now comes from its second part
    let back = apply(cut(), transitionPlan(cut(), 'main', 'two', { effect: 'demo.iris' }, 1, undefined, reg));
    const s2 = splitLayerOps(back, 'main', 'one', 2)!;
    back = applyOps(back, s2.ops).doc;
    expect(back.compositions.main.layers.two.effects![0].props!.from).toBe(s2.id);
    expect(validate(back, reg)).toEqual([]);
  });

  it('copied with the shot it comes from, follows the copy', () => {
    const doc = apply(cut(), transitionPlan(cut(), 'main', 'two', { effect: 'demo.iris' }, 1, undefined, reg));
    const { ops, copies } = duplicateOps(doc, 'main', ['one', 'two'], reg, (n) => `${n} copy`);
    const after = applyOps(doc, ops).doc;
    expect(after.compositions.main.layers[copies[1]].effects![0].props!.from).toBe(copies[0]);
  });
});

describe('the cut a transition is dropped nearest (plan G3)', () => {
  /** three shots cut at 4 s and 8 s */
  const three = (): TrammeDoc => {
    const d = cut();
    d.compositions.main.duration = 12;
    d.compositions.main.layers.three = { type: 'video', in: 8, out: 12, props: { video: 'take', start: 20 } };
    d.compositions.main.order.push('three');
    return d;
  };
  it('is the cut into the clip near its start, the cut out of it near its end', () => {
    expect(cutNear(three(), 'main', 'two', 4.6)).toBe('two');
    expect(cutNear(three(), 'main', 'two', 7.2)).toBe('three');
    // the first clip has only the cut out of it, the last only the cut into it
    expect(cutNear(three(), 'main', 'one', 0.5)).toBe('two');
    expect(cutNear(three(), 'main', 'three', 11)).toBe('three');
  });
  it('is none for a clip alone', () => {
    const d = cut();
    d.compositions.main.order = ['one'];
    delete (d.compositions.main.layers as Record<string, unknown>).two;
    expect(cutNear(d, 'main', 'one', 3)).toBeNull();
  });
});
