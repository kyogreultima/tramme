// One-click animations (plan F2.1): each entrance ends, and each exit starts, exactly on the layer's
// own values (still, keyframed, turned or scaled), each moves in between, a loop leaves the entrance
// in place, applying again replaces, and taking it away gives back the document byte for byte.

import { describe, expect, it } from 'vitest';
import { builtinRegistry } from '@tramme/nodes';
import { applyOps, Evaluator, MOTION_ENTRANCES, MOTION_LOOPS, MOTIONS, motionEase, motionOf, motionOps, motionSettings, motionTarget, validate, type MotionRole, type TrammeDoc } from '../src/index.ts';

const registry = builtinRegistry();
const FPS = 30;

/** a film of 4 s with one layer from 0.5 s to 3.5 s, its transform as given */
function film(transform: Record<string, unknown> | undefined, type = 'shape.rect', props: Record<string, unknown> = { size: [200, 120], fill: '#5B8CFF' }): TrammeDoc {
  return {
    schema: 'tramme/1', meta: { title: 'motion' }, root: 'main', assets: {}, tokens: {},
    compositions: { main: { name: 'Main', width: 1280, height: 720, fps: FPS, duration: 4, background: '#000000', order: ['a'], layers: { a: { type, in: 0.5, out: 3.5, ...(transform ? { transform } : {}), props } } } },
  } as unknown as TrammeDoc;
}

const LAYERS: Record<string, () => TrammeDoc> = {
  bare: () => film(undefined),
  placed: () => film({ position: [400, 300], scale: [1.5, 0.8], rotation: 30, opacity: 0.7 }),
  keyframed: () => film({
    position: { $k: [{ t: 0.5, v: [200, 200] }, { t: 3, v: [900, 500] }] },
    rotation: { $k: [{ t: 0.5, v: -20 }, { t: 3.5, v: 45 }] },
    scale: { $k: [{ t: 1, v: [0.5, 0.5] }, { t: 2, v: [2, 2] }] },
    rotationY: 15,
  }),
};

const at = (doc: TrammeDoc, t: number) => {
  const f = new Evaluator(doc, registry).frame(t);
  const L = f.layers.find((l) => l.id === 'a')!;
  return { transform: L.transform, props: L.props, effects: L.effects.map((e) => e.type), fx: L.effects.map((e) => e.props) };
};
const roleOf = (kind: string): MotionRole => ((MOTION_LOOPS as readonly string[]).includes(kind) ? 'loop' : 'in');
const give = (doc: TrammeDoc, role: MotionRole, kind: string, settings = {}) => applyOps(doc, motionOps(doc, 'main', 'a', role, { kind: kind as never, settings }, motionTarget(registry, doc.compositions.main.layers.a), FPS)).doc;

describe('one-click animations', () => {
  it('names 21 entrances and 14 loops, each with its settings', () => {
    expect(MOTION_ENTRANCES.length).toBe(21);
    expect(MOTION_LOOPS.length).toBe(14);
    expect(MOTIONS.length).toBe(35);
    for (const m of MOTIONS) expect(motionSettings(m.kind).duration).toBeGreaterThan(0);
  });

  it('curves start at 0 and end exactly at 1', () => {
    for (const e of ['linear', 'in', 'out', 'inOut', 'back', 'elastic', 'bounce'] as const) {
      expect(motionEase(e, 0)).toBe(0);
      expect(motionEase(e, 1)).toBe(1);
      expect(motionEase(e, 0.999)).toBeCloseTo(1, 1);
    }
  });

  for (const [name, make] of Object.entries(LAYERS)) {
    it(`each entrance ends and each exit starts on the ${name} layer's own values`, () => {
      const plain = make();
      for (const kind of MOTION_ENTRANCES) {
        const s = motionSettings(kind), d = kind === 'slam' ? 4 / FPS : s.duration;
        // the entrance: moved at the start, its own from the end on
        const entered = give(plain, 'in', kind);
        expect(validate(entered, registry), kind).toEqual([]);
        for (const t of [0.5 + d, 0.5 + d + 0.01, 1.9, 3.2]) expect(at(entered, t).transform, `${kind} in at ${t}`).toEqual(at(plain, t).transform);
        const moves = MOTIONS.find((m) => m.kind === kind)!;
        if (moves.channels.some((c) => c !== 'trim' && c !== 'letters' && c !== 'amount')) expect(at(entered, 0.5 + d / 3).transform, `${kind} moves`).not.toEqual(at(plain, 0.5 + d / 3).transform);
        if (moves.reveal) {
          expect(at(entered, 0.5 + d / 3).effects, `${kind} reveals`).toContain('fx.reveal');
          expect(at(entered, 0.5 + d).effects, `${kind} set aside`).not.toContain('fx.reveal');
        }
        // the exit: its own until it starts, moved at the end
        const left = give(plain, 'out', kind);
        for (const t of [0.6, 1.9, 3.5 - d - 0.01, 3.5 - d]) expect(at(left, t).transform, `${kind} out at ${t}`).toEqual(at(plain, t).transform);
        if (moves.channels.some((c) => c !== 'trim' && c !== 'letters' && c !== 'amount')) expect(at(left, 3.5 - d / 3).transform, `${kind} leaves`).not.toEqual(at(plain, 3.5 - d / 3).transform);
      }
    });
  }

  it('draws a stroke on with its trim, and ends on it', () => {
    const plain = film({ position: [300, 300] }, 'shape.path', { path: { v: [[0, 0], [200, 0], [200, 100]], closed: false }, fill: null, stroke: '#FFFFFF', strokeWidth: 6, trimEnd: 0.9 });
    const drawn = give(plain, 'in', 'draw');
    expect(validate(drawn, registry)).toEqual([]);
    expect(at(drawn, 0.5 + 0.8).props.trimEnd).toBe(0.9);
    expect(at(drawn, 0.7).props.trimEnd as number).toBeLessThan(0.9);
    // a filled shape is wiped on
    expect(at(give(film(undefined), 'in', 'draw'), 0.7).effects).toContain('fx.reveal');
  });

  it('types a text letter by letter, each in its place, and ends on all of it', () => {
    const plain = film({ position: [300, 300] }, 'text', { text: 'Été 2026', size: 64, reveal: 0.95 });
    expect(motionTarget(registry, plain.compositions.main.layers.a)).toEqual({ trim: false, letters: true });
    const typed = give(plain, 'in', 'typewriter');
    expect(validate(typed, registry)).toEqual([]);
    expect(at(typed, 0.5 + 1).props.reveal).toBe(0.95);
    expect(at(typed, 0.75).props.reveal as number).toBeLessThan(0.5);
    expect(at(typed, 0.75).effects).not.toContain('fx.reveal');
    // a shape types in steps
    expect(at(give(film(undefined), 'in', 'typewriter'), 0.75).effects).toContain('fx.reveal');
  });

  it('every loop moves and keeps the entrance and the exit', () => {
    const plain = LAYERS.placed();
    for (const kind of MOTION_LOOPS) {
      const doc = give(give(give(plain, 'in', 'rise'), 'out', 'fade'), 'loop', kind);
      expect(validate(doc, registry), kind).toEqual([]);
      const read = motionOf(doc.compositions.main.layers.a);
      expect(read.in?.kind).toBe('rise');
      expect(read.out?.kind).toBe('fade');
      expect(read.loop?.kind).toBe(kind);
      const frames = Array.from({ length: 20 }, (_, i) => 1.1 + i * 0.1).map((t) => JSON.stringify(at(doc, t)));
      expect(new Set(frames).size, kind).toBeGreaterThan(1);
    }
  });

  it('replaces the animation of the same role, and taking it away gives the document back', () => {
    for (const [name, make] of Object.entries(LAYERS)) {
      const plain = make();
      const twice = give(give(plain, 'in', 'rise'), 'in', 'zoomIn', { duration: 0.8 });
      const read = motionOf(twice.compositions.main.layers.a);
      expect(read.in?.kind, name).toBe('zoomIn');
      expect(read.in?.settings.duration).toBe(0.8);
      expect(JSON.stringify(twice)).not.toContain('"rise"');
      // all three roles given, then each taken away: the very same bytes
      let doc = give(give(give(plain, 'in', 'blur'), 'out', 'glitch'), 'loop', 'glow');
      for (const role of ['loop', 'in', 'out'] as const) doc = applyOps(doc, motionOps(doc, 'main', 'a', role, null, { trim: false }, FPS)).doc;
      expect(JSON.stringify(doc), name).toBe(JSON.stringify(plain));
    }
  });

  it('times the slam to four frames and refuses a loop given as an entrance', () => {
    const doc = give(LAYERS.bare(), 'in', 'slam');
    expect(motionOf(doc.compositions.main.layers.a).in?.settings.duration).toBeCloseTo(4 / FPS, 6);
    expect(() => motionOps(doc, 'main', 'a', 'in', { kind: 'float' }, { trim: false }, FPS)).toThrow(/not an entrance/);
    expect(() => motionOps(doc, 'main', 'a', 'loop', { kind: 'fade' }, { trim: false }, FPS)).toThrow(/not a loop/);
    expect(roleOf('float')).toBe('loop');
  });
});
