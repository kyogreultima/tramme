import { describe, expect, it } from 'vitest';
import { applyOps, splitLayerOps, validate, type TrammeDoc } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { choiceName, choiceOf, choiceOfWord, choiceWord, cutNear, cutsAmong, cutTime, linkSfxOps, sfxTime, loneTransitionOf, lonePlan, nearestCut, transitionOf, withoutLoneOps, onEveryCut, outgoingOf, TRANSITION_KINDS, transitionChoices, transitionFamilies, transitionPlan, varied, withoutTransitionOps } from '../src/transitions.ts';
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
    // the engine's morph between scenes (plan G9) too
    expect(transitionChoices(reg)).toEqual([...TRANSITION_KINDS, { effect: 'fx.morph' }, { effect: 'demo.iris' }]);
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

describe('transitions on every cut at once (plan G4)', () => {
  /** three shots of one take cut at 4 s and 8 s, with handles */
  const three = (): TrammeDoc => {
    const d = cut();
    d.compositions.main.duration = 12;
    d.compositions.main.layers.three = { type: 'video', in: 8, out: 12, props: { video: 'take', start: 20 } };
    d.compositions.main.order.push('three');
    return d;
  };
  const reg = builtinRegistry();

  it('finds the cuts of the composition, between chosen clips, or at one clip\'s ends', () => {
    expect(cutsAmong(three(), 'main')).toEqual(['two', 'three']);
    expect(cutsAmong(three(), 'main', ['one', 'two'])).toEqual(['two']);
    expect(cutsAmong(three(), 'main', ['two'])).toEqual(['two', 'three']);
    expect(cutsAmong(three(), 'main', ['one', 'three'])).toEqual([]);
  });

  it('puts one on each cut in one commit, and the cut nearest a moment is found', () => {
    const r = onEveryCut(three(), 'main', cutsAmong(three(), 'main'), () => 'push', 0.5, undefined, reg);
    expect(r.done).toEqual(['two', 'three']);
    const doc = applyOps(three(), r.ops).doc;
    expect(doc.compositions.main.layers.two.effects![0]).toMatchObject({ props: { from: 'one', kind: 'push' } });
    expect(doc.compositions.main.layers.three.effects![0]).toMatchObject({ props: { from: 'two', kind: 'push' } });
    expect(validate(doc, reg)).toEqual([]);
    expect(nearestCut(doc, 'main', 4.6)).toBe('two');
    expect(nearestCut(doc, 'main', 9)).toBe('three');
    expect(cutTime(doc, 'main', 'two')).toBeCloseTo(4, 5);
  });

  it('leaves a cut without handle as it was and says so', () => {
    const d = three();
    // the third shot plays its file from its very start: no frame before the cut
    d.compositions.main.layers.three.props!.start = 0;
    const len = (a: string) => (a === 'take' ? 24 : undefined);
    const r = onEveryCut(d, 'main', ['two', 'three'], () => 'crossfade', 1, len, reg);
    expect(r.done).toEqual(['two', 'three']);
    // a file that ends where its shot ends and a shot that starts at its file's start: nothing to overlap
    d.compositions.main.layers.two.props!.start = 0;
    const tight = onEveryCut(d, 'main', ['two'], () => 'crossfade', 1, (a) => (a === 'take' ? 4 : undefined), reg);
    expect(tight.skipped).toEqual(['two']);
    expect(tight.ops).toEqual([]);
  });

  it('varies within a family, never the same twice in a row', () => {
    let i = 0;
    const seq = [0, 0, 0.9, 0.1, 0.5, 0.5];
    const picks = varied(['push', 'slide', 'zoom'], 6, () => seq[i++ % seq.length]);
    expect(picks).toHaveLength(6);
    for (let k = 1; k < picks.length; k++) expect(picks[k]).not.toEqual(picks[k - 1]);
    expect(varied(['dip'], 3)).toEqual(['dip', 'dip', 'dip']);
    // a choice kept as a word and back
    expect(choiceOfWord(choiceWord({ effect: 'glt.Cube' }))).toEqual({ effect: 'glt.Cube' });
    expect(choiceOfWord('dip')).toBe('dip');
  });

  it('the families: the engine\'s own, then each plugin category', () => {
    const fams = transitionFamilies(reg);
    expect(fams[0].choices).toEqual([...TRANSITION_KINDS]);
  });

  it('taken off, a transition leaves a plain cut at its middle', () => {
    const r = onEveryCut(three(), 'main', ['two'], () => 'crossfade', 1, undefined, reg);
    const doc = applyOps(three(), r.ops).doc;
    expect(doc.compositions.main.layers.two.in).toBe(3.5);
    const back = applyOps(doc, withoutTransitionOps(doc, 'main', 'two')).doc;
    const l = back.compositions.main.layers;
    expect(l.two.effects).toEqual([]);
    expect(l.two.in).toBe(4);
    expect(l.two.props!.start).toBe(10);
    expect(l.one.out).toBe(4);
    expect(withoutTransitionOps(back, 'main', 'two')).toEqual([]);
    // a window of an odd number of frames (0.5 s at 30 fps): the cut comes back where it was
    const odd = three();
    odd.compositions.main.fps = 30;
    const o = applyOps(odd, onEveryCut(odd, 'main', ['two'], () => 'crossfade', 0.5, undefined, reg).ops).doc;
    const plain = applyOps(o, withoutTransitionOps(o, 'main', 'two')).doc.compositions.main.layers;
    expect([plain.one.out, plain.two.in]).toEqual([4, 4]);
  });

  it('in a sequence, comes from the shot before on the same track only', () => {
    const d = three();
    d.compositions.main.tracks = [{ id: 'v1', kind: 'video' }, { id: 'v2', kind: 'video' }];
    for (const id of ['one', 'two', 'three']) d.compositions.main.layers[id].track = 'v1';
    d.compositions.main.layers.over = { type: 'video', in: 2, out: 4, track: 'v2', props: { video: 'take', start: 30 } };
    d.compositions.main.order.push('over');
    expect(outgoingOf(d, 'main', 'two')).toBe('one');
    d.compositions.main.layers.one.track = 'v2';
    expect(outgoingOf(d, 'main', 'two')).toBeNull();
  });
});

describe('the band\'s edges and its place (plan G5.2)', () => {
  const reg = builtinRegistry();
  const laid = (cutAt?: number, d = 1) => apply(cut(), transitionPlan(cut(), 'main', 'two', 'crossfade', d, undefined, reg, cutAt === undefined ? {} : { cutAt }));
  it('is laid centred on the cut, before it or after it', () => {
    const centred = laid();
    expect(centred.compositions.main.layers.two.in).toBe(3.5);
    expect(centred.compositions.main.layers.two.effects![0].props!.cutAt).toBeUndefined();
    const before = laid(1), after = laid(0);
    expect([before.compositions.main.layers.two.in, before.compositions.main.layers.one.out]).toEqual([3, 4]);
    expect(before.compositions.main.layers.two.effects![0].props!.cutAt).toBe(1);
    expect([after.compositions.main.layers.two.in, after.compositions.main.layers.one.out]).toEqual([4, 5]);
    expect(after.compositions.main.layers.two.effects![0].props!.cutAt).toBe(0);
    // the cut stays where it was whichever the place, and placed again it moves round it
    for (const d of [before, after, centred]) expect(cutTime(d, 'main', 'two')).toBeCloseTo(4, 6);
    const moved = apply(before, transitionPlan(before, 'main', 'two', 'crossfade', 1, undefined, reg, { cutAt: 0.5 }));
    expect(moved.compositions.main.layers.two.in).toBe(3.5);
  });
  it('stretched by one edge, keeps the other and the cut', () => {
    const doc = laid();
    // the left edge pulled to 3.2 s: the window [3.2, 4.5], the cut at 4
    const left = apply(doc, transitionPlan(doc, 'main', 'two', 'crossfade', 1.3, undefined, reg, { cutAt: (4 - 3.2) / 1.3 }));
    expect(left.compositions.main.layers.two.in).toBeCloseTo(3.2, 6);
    expect(left.compositions.main.layers.one.out).toBeCloseTo(4.5, 6);
    expect(cutTime(left, 'main', 'two')).toBeCloseTo(4, 2);
    // the right edge pulled in to 4.2 s: the window [3.5, 4.2]
    const right = apply(doc, transitionPlan(doc, 'main', 'two', 'crossfade', 0.7, undefined, reg, { cutAt: 0.5 / 0.7 }));
    expect(right.compositions.main.layers.two.in).toBeCloseTo(3.5, 6);
    expect(cutTime(right, 'main', 'two')).toBeCloseTo(4, 2);
  });
  it('a file short of frames on one side moves the window, and says where the cut now falls', () => {
    // the second shot plays its file from 0.2 s: the window can start at most 0.2 s before the cut
    const doc = apply(cut(0.2), transitionPlan(cut(0.2), 'main', 'two', 'crossfade', 1, undefined, reg));
    expect(doc.compositions.main.layers.two.in).toBeCloseTo(3.8, 6);
    expect(doc.compositions.main.layers.two.effects![0].props!.cutAt).toBeCloseTo(0.2, 4);
    expect(cutTime(doc, 'main', 'two')).toBeCloseTo(4, 6);
  });
});

it('a transition shortened by its right edge ends the outgoing shot with it (plan G5.2)', () => {
  const reg = builtinRegistry();
  const doc = apply(cut(), transitionPlan(cut(), 'main', 'two', 'crossfade', 1, undefined, reg));
  expect(doc.compositions.main.layers.one.out).toBe(4.5);
  const short = apply(doc, transitionPlan(doc, 'main', 'two', 'crossfade', 0.7, undefined, reg, { cutAt: 0.5 / 0.7 }));
  expect(short.compositions.main.layers.one.out).toBeCloseTo(4.2, 6);
});

describe('files short of frames for a transition (plan G5.3)', () => {
  const reg = builtinRegistry();
  /** the second shot plays its file from 0, the first ends where its file ends (4 s long): no frame on either side */
  const tight = (): TrammeDoc => cut(0);
  const len = (a: string) => (a === 'take' ? 4 : undefined);
  it('is refused unless asked what to do', () => {
    expect(transitionPlan(tight(), 'main', 'two', 'crossfade', 1, len, reg)).toMatchObject({ error: 'no-handle' });
  });
  it('shortened, fits what the files hold, or is refused when nothing fits', () => {
    const d = tight();
    d.compositions.main.layers.two.props!.start = 0.2;
    const r = transitionPlan(d, 'main', 'two', 'crossfade', 1, len, reg, { short: 'shorten' });
    if ('error' in r) throw new Error(r.error);
    expect(r.duration).toBeCloseTo(0.2, 6);
    const doc = applyOps(d, r.ops).doc;
    expect(doc.compositions.main.layers.two.in).toBeCloseTo(3.8, 6);
    expect(transitionPlan(tight(), 'main', 'two', 'crossfade', 1, len, reg, { short: 'shorten' })).toMatchObject({ error: 'no-handle' });
  });
  it('frozen, holds the incoming shot\'s first frame (a start before its file) and the outgoing one\'s last', () => {
    const r = transitionPlan(tight(), 'main', 'two', 'crossfade', 1, len, reg, { short: 'freeze' });
    if ('error' in r) throw new Error(r.error);
    const doc = applyOps(tight(), r.ops).doc, l = doc.compositions.main.layers;
    expect([l.two.in, l.two.props!.start, l.one.out]).toEqual([3.5, -0.5, 4.5]);
    expect(validate(doc, reg)).toEqual([]);
  });
  it('laid anyway, where asked: the incoming shot plays from its file\'s start', () => {
    const r = transitionPlan(tight(), 'main', 'two', 'crossfade', 1, len, reg, { short: 'anyway' });
    if ('error' in r) throw new Error(r.error);
    const l = applyOps(tight(), r.ops).doc.compositions.main.layers;
    expect([l.two.in, l.two.props!.start, l.one.out]).toEqual([3.5, 0, 4.5]);
  });
});

describe('a layer\'s entrance and exit alone (plan G6)', () => {
  const reg = builtinRegistry();
  /** a picture all along, a title over it from 1 s to 3 s, and a clip alone later */
  const doc = (): TrammeDoc => ({
    schema: 'tramme/1', meta: { title: 'lone' }, tokens: {}, root: 'main', assets: {},
    compositions: { main: { name: 'Main', width: 640, height: 360, fps: 25, duration: 8, background: null, order: ['bg', 'title', 'late'], layers: {
      bg: { type: 'shape.rect', in: 0, out: 4, props: { size: [640, 360] } },
      title: { type: 'text', in: 1, out: 3, props: { text: 'Hello' } },
      late: { type: 'shape.rect', in: 5, out: 8, props: { size: [100, 100] } },
    } } },
  } as unknown as TrammeDoc);

  it('comes in over the layer under it when there is one, from nothing otherwise', () => {
    const over = applyOps(doc(), lonePlan(doc(), 'main', 'title', 'push', 'in', 0.5, reg)).doc;
    expect(loneTransitionOf(over.compositions.main.layers.title, 'in')!.props).toMatchObject({ from: 'bg', other: 'over', edge: 'start', kind: 'push', duration: 0.52 });
    const alone = applyOps(doc(), lonePlan(doc(), 'main', 'late', 'crossfade', 'out', 0.6, reg)).doc;
    expect(loneTransitionOf(alone.compositions.main.layers.late, 'out')!.props).toMatchObject({ from: null, other: 'empty', edge: 'end', duration: 0.6 });
    expect(validate(alone, reg)).toEqual([]);
    // no cut there: the cut's own functions do not see them
    expect(transitionOf(over.compositions.main.layers.title)).toBeUndefined();
    expect(cutsAmong(over, 'main')).toEqual([]);
  });

  it('changed for another keeps what it runs with and its settings; taken off, nothing is left', () => {
    let d = applyOps(doc(), lonePlan(doc(), 'main', 'late', 'push', 'in', 0.5, reg)).doc;
    d = applyOps(d, [{ op: 'add', path: '/compositions/main/layers/late/effects/0/props/other', value: 'colour' }, { op: 'add', path: '/compositions/main/layers/late/effects/0/props/colour', value: '#FFFFFF' }]).doc;
    d = applyOps(d, lonePlan(d, 'main', 'late', 'dip', 'in', 0.8, reg)).doc;
    const fx = d.compositions.main.layers.late.effects!;
    expect(fx).toHaveLength(1);
    expect(fx[0].props).toMatchObject({ kind: 'dip', other: 'colour', colour: '#FFFFFF', duration: 0.8 });
    // an exit beside it
    d = applyOps(d, lonePlan(d, 'main', 'late', 'zoom', 'out', 0.5, reg)).doc;
    expect(d.compositions.main.layers.late.effects).toHaveLength(2);
    d = applyOps(d, withoutLoneOps(d, 'main', 'late', 'in')).doc;
    expect(d.compositions.main.layers.late.effects!.map((e) => e.props?.edge)).toEqual(['end']);
  });

  it('is never longer than the layer', () => {
    const short = applyOps(doc(), lonePlan(doc(), 'main', 'title', 'push', 'in', 9, reg)).doc;
    expect(loneTransitionOf(short.compositions.main.layers.title, 'in')!.props?.duration).toBe(2);
  });
});

describe('a transition\'s sound effect (plan G7)', () => {
  const reg = builtinRegistry();
  const withSound = () => {
    const d = apply(cut(), transitionPlan(cut(), 'main', 'two', 'push', 1, undefined, reg));
    d.assets.whoosh = { type: 'audio', src: 'w.wav' } as never;
    d.compositions.main.layers.w = { type: 'audio', in: 3.6, out: 4.6, props: { audio: 'whoosh' } };
    d.compositions.main.order.push('w');
    return applyOps(d, linkSfxOps(d, 'main', 'two', 'w')).doc;
  };
  it('is laid at the cut, or the middle of an entrance, and linked to the transition', () => {
    const d = withSound();
    expect(transitionOf(d.compositions.main.layers.two)!.props!.sfx).toBe('w');
    expect(sfxTime(d, 'main', 'two')).toBeCloseTo(4, 6);
    expect(validate(d, reg)).toEqual([]);
  });
  it('goes when the transition is taken off', () => {
    const d = withSound(), back = applyOps(d, withoutTransitionOps(d, 'main', 'two')).doc.compositions.main;
    expect(back.layers.w).toBeUndefined();
    expect(back.order).not.toContain('w');
  });
});

describe('transitions between whole scenes (plan G8)', () => {
  const reg = builtinRegistry();
  /** a film of three scenes, each a composition of 3 s played whole, end to end, a marker in the third */
  const film = (firstLength = 3): TrammeDoc => {
    const scene = (n: string, duration: number) => ({ name: n, width: 640, height: 360, fps: 25, duration, background: '#000000', order: [], layers: {} });
    return {
      schema: 'tramme/1', meta: { title: 'scenes' }, tokens: {}, root: 'main', assets: {},
      compositions: {
        main: { name: 'Main', width: 640, height: 360, fps: 25, duration: 9, background: null, order: ['a', 'b', 'c'], markers: [{ id: 'm', t: 6.5, label: 'Here' }], layers: {
          a: { type: 'comp', in: 0, out: 3, props: { comp: 'sa' } },
          b: { type: 'comp', in: 3, out: 6, props: { comp: 'sb' } },
          c: { type: 'comp', in: 6, out: 9, props: { comp: 'sc' } },
        } },
        sa: scene('A', firstLength), sb: scene('B', 3), sc: scene('C', 3),
      },
    } as unknown as TrammeDoc;
  };

  it('uses what a scene holds past its end, as a video\'s file', () => {
    const r = transitionPlan(film(4), 'main', 'b', 'crossfade', 1, undefined, reg);
    if ('error' in r) throw new Error(r.error);
    const l = applyOps(film(4), r.ops).doc.compositions.main.layers;
    expect([l.b.in, l.a.out]).toEqual([3, 4]);
  });

  it('played whole, the next scene starts during the one before: it, what follows and the markers come earlier', () => {
    expect(transitionPlan(film(), 'main', 'b', 'crossfade', 1, undefined, reg)).toMatchObject({ error: 'no-handle' });
    const r = transitionPlan(film(), 'main', 'b', 'crossfade', 1, undefined, reg, { short: 'overlap' });
    if ('error' in r) throw new Error(r.error);
    const doc = applyOps(film(), r.ops).doc, c = doc.compositions.main;
    expect([c.layers.a.out, c.layers.b.in, c.layers.b.out, c.layers.c.in, c.layers.c.out]).toEqual([3, 2, 5, 5, 8]);
    expect(c.markers![0].t).toBe(5.5);
    expect(c.duration).toBe(8);
    expect(transitionOf(c.layers.b)!.props).toMatchObject({ from: 'a', duration: 1 });
    // the scene plays its own time as before: from its start at its new in point
    expect(c.layers.b.props!.start ?? 0).toBe(0);
    expect(validate(doc, reg)).toEqual([]);
  });
});
