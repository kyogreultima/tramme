// Plan G1.1: an effect a plugin declares as a transition is treated as the built-in one wherever Tramme treats
// a transition apart: the sounds cross over it, a shot taken away takes it away, a track allows its overlap.

import { describe, expect, it } from 'vitest';
import { sequenceCheck } from '../src/montage-checks.ts';
import { applyOps, audioClips, gainAt, isTransition, isTransitionType, Registry, rippleDeleteOps, removeLayersOps, splitLayerOps, isCutTransition, loneTransitionsOf, transitionEdge, transitionOther, TRANSITION_SETTINGS, transitionEffectOf, transitionProgress, transitionTypeProblem, type Composition, type EffectType, type TrammeDoc } from '../src/index.ts';

const iris: EffectType = {
  type: 'demo.iris', title: 'Iris', category: 'Transitions', stage: 'layer', transition: true,
  props: { from: { type: 'layer', default: null, nullable: true }, duration: { type: 'number', default: 0.6, min: 0.04 } },
  gl: { code: 'vec4 effect(vec2 uv) { return texture(uImage, uv); }' },
};

/** a sequence: a (0-5) and b (4-9), b coming in by the plugin's iris over a */
function seq(): Composition {
  return {
    name: 'Seq', kind: 'sequence', width: 640, height: 360, fps: 30, duration: 10, background: null,
    tracks: [{ id: 'V1', kind: 'video' }], order: ['a', 'b'],
    layers: {
      a: { type: 'video', track: 'V1', in: 0, out: 5, props: { video: 'one' } },
      b: { type: 'video', track: 'V1', in: 4, out: 9, props: { video: 'two' }, effects: [{ id: 'iris', type: 'demo.iris', props: { from: 'a', duration: 1 } }] },
    },
  };
}
const docOf = (c: Composition): TrammeDoc => ({ schema: 'tramme/1', meta: { title: 't' }, tokens: {}, assets: { one: { type: 'video', src: 'one.mp4' }, two: { type: 'video', src: 'two.mp4' } }, root: 'main', compositions: { main: c } }) as TrammeDoc;

describe('a transition of a plugin', () => {
  it('is learnt as one when the plugin loads, and refused without its from and duration', () => {
    expect(isTransitionType('fx.transition')).toBe(true);
    const reg = new Registry().use({ meta: { name: 'demo' }, effects: [iris] }, 'demo.js');
    expect(reg.hasEffect('demo.iris')).toBe(true);
    expect(isTransitionType('demo.iris')).toBe(true);
    expect(isTransition({ type: 'demo.iris' })).toBe(true);
    expect(transitionEffectOf(seq().layers.b)?.id).toBe('iris');
    expect(() => new Registry().use({ effects: [{ ...iris, type: 'demo.bad', props: { duration: iris.props.duration } }] }, 'bad.js')).toThrow(/"from" setting of type layer/);
    expect(() => new Registry().registerEffect({ ...iris, type: 'demo.bad2', props: { from: iris.props.from } })).toThrow(/"duration" setting/);
    expect(isTransitionType('demo.bad')).toBe(false);
  });

  it('crosses the two shots\' sounds over its window', () => {
    new Registry().use({ effects: [iris] }, 'demo.js');
    const clips = audioClips(docOf(seq()), 'main'), a = clips.find((c) => c.layerId === 'a')!, b = clips.find((c) => c.layerId === 'b')!;
    expect(gainAt(a, 4.5) ** 2 + gainAt(b, 4.5) ** 2).toBeCloseTo(1);
    expect(gainAt(a, 5.5)).toBe(0);
  });

  it('goes with the shot it comes from, and allows its overlap on the track', () => {
    new Registry().use({ effects: [iris] }, 'demo.js');
    const d = docOf(seq());
    const c = applyOps(d, rippleDeleteOps(d, 'main', ['a'])).doc.compositions.main;
    expect(c.layers.b.effects).toEqual([]);
    const run = (comp: Composition) => sequenceCheck.run({ comp } as never) as { message: string }[];
    expect(run(seq()).filter((x) => /overlap/.test(x.message))).toEqual([]);
    const without = seq(); without.layers.b.effects = [];
    expect(run(without).some((x) => /overlap/.test(x.message))).toBe(true);
  });
});

describe('the settings every transition has (plan G5.1)', () => {
  const tr = { type: 'demo.wipe', title: 'Wipe', category: 'Transitions', stage: 'layer' as const, transition: true, props: { from: { type: 'layer' as const, default: null, nullable: true }, duration: { type: 'number' as const, default: 1 } }, gl: { code: 'vec4 effect(vec2 uv) { return texture(uImage, uv); }' } };

  it('are added by the registry to a transition, not to another effect', () => {
    const reg = new Registry().registerEffect(tr, { type: 'demo.tint', title: 'Tint', category: 'Colour', stage: 'layer', props: {} });
    expect(Object.keys(reg.effect('demo.wipe').props)).toEqual(['from', 'duration', ...Object.keys(TRANSITION_SETTINGS)]);
    expect(Object.keys(reg.effect('demo.tint').props)).toEqual([]);
  });

  it('are the engine\'s: a transition that names one of its own is refused', () => {
    expect(transitionTypeProblem({ ...tr, props: { ...tr.props, reversed: { type: 'bool', default: false } } })).toMatch(/reversed/);
  });

  it('run its progress through the curve, backwards when reversed, exact at both ends', () => {
    for (const curve of ['linear', 'easeIn', 'easeOut', 'easeInOut']) {
      expect(transitionProgress(0, 2, { curve })).toBe(0);
      expect(transitionProgress(2, 2, { curve })).toBe(1);
      expect(transitionProgress(0, 2, { curve, reversed: true })).toBe(1);
      expect(transitionProgress(2, 2, { curve, reversed: true })).toBe(0);
    }
    expect(transitionProgress(1, 2, {})).toBe(0.5);
    expect(transitionProgress(0.5, 2, { curve: 'easeIn' })).toBeCloseTo(1 / 64, 9);
    expect(transitionProgress(0.5, 2, { curve: 'easeOut' })).toBeCloseTo(1 - 27 / 64, 9);
    expect(transitionProgress(-1, 2, {})).toBe(0);
    expect(transitionProgress(9, 2, {})).toBe(1);
  });
});

describe('a layer\'s entrance and exit alone (plan G6)', () => {
  it('are not cut transitions: no overlap allowed for them, no sound crossed', () => {
    const at = (props: Record<string, unknown>) => ({ id: 't', type: 'fx.transition', props: { from: null, duration: 0.5, ...props } });
    expect(isCutTransition(at({ from: 'a' }))).toBe(true);
    expect(isCutTransition(at({ edge: 'end', other: 'empty' }))).toBe(false);
    expect(isCutTransition(at({ other: 'over', from: 'a' }))).toBe(false);
    expect(transitionEdge(at({ edge: 'end' }))).toBe('out');
    expect(transitionOther(at({ other: 'colour' }))).toBe('colour');
    const l = { effects: [at({ edge: 'end', other: 'empty' }), at({ from: 'a' })] };
    expect(transitionEffectOf(l)?.props?.from).toBe('a');
    expect(loneTransitionsOf(l)).toHaveLength(1);
  });

  it('an exit goes with the second part of a split, the cut transition with the first', () => {
    const doc = {
      schema: 'tramme/1', meta: { title: 'split' }, tokens: {}, root: 'main', assets: {},
      compositions: { main: { name: 'Main', width: 64, height: 36, fps: 25, duration: 4, background: null, order: ['a'], layers: {
        a: { type: 'shape.rect', in: 0, out: 4, props: {}, effects: [{ id: 'exit', type: 'fx.transition', props: { from: null, duration: 0.5, edge: 'end', other: 'empty' } }, { id: 'tint', type: 'fx.tint', props: {} }] },
      } } },
    } as unknown as TrammeDoc;
    const r = splitLayerOps(doc, 'main', 'a', 2)!;
    const l = applyOps(doc, r.ops).doc.compositions.main.layers;
    expect(l.a.effects!.map((e) => e.id)).toEqual(['tint']);
    expect(l[r.id].effects!.map((e) => e.id)).toEqual(['exit', 'tint']);
  });
});

it('a transition\'s sound effect goes with it, and alone leaves the transition (plan G7)', () => {
  const doc = {
    schema: 'tramme/1', meta: { title: 'sfx' }, tokens: {}, root: 'main', assets: { whoosh: { type: 'audio', src: 'w.wav' } },
    compositions: { main: { name: 'Main', width: 64, height: 36, fps: 25, duration: 4, background: null, order: ['a', 'b', 'w'], layers: {
      a: { type: 'shape.rect', in: 0, out: 2.25, props: {} },
      b: { type: 'shape.rect', in: 1.75, out: 4, props: {}, effects: [{ id: 't', type: 'fx.transition', props: { from: 'a', duration: 0.5, sfx: 'w' } }] },
      w: { type: 'audio', in: 1.5, out: 2.5, props: { audio: 'whoosh' } },
    } } },
  } as unknown as TrammeDoc;
  const gone = applyOps(doc, removeLayersOps(doc, 'main', ['b'])).doc.compositions.main;
  expect(Object.keys(gone.layers).sort()).toEqual(['a']);
  const fromGone = applyOps(doc, removeLayersOps(doc, 'main', ['a'])).doc.compositions.main;
  expect(Object.keys(fromGone.layers).sort()).toEqual(['b']);
  const alone = applyOps(doc, removeLayersOps(doc, 'main', ['w'])).doc.compositions.main;
  expect(alone.layers.b.effects![0].props).toEqual({ from: 'a', duration: 0.5 });
});
