// A layer that fails stays the layer's failure (plan B18): the preview evaluates the rest of the
// frame and keeps the faulty layer in place, marked; an export stops with a LayerError naming the
// layer, the instant and the cause.

import { describe, expect, it } from 'vitest';
import { Evaluator, LayerError, type TrammeDoc } from '../src/index.ts';
import { makeDoc, registry } from './fixtures.ts';

/** the test document, its layer "a" broken at 2.5 s: an expression that reads a name that does not exist */
function broken(): TrammeDoc {
  const d = makeDoc();
  d.compositions.main.layers.a.name = 'Title';
  d.compositions.main.layers.a.props!.radius = { $expr: 'nowhere.radius' } as never;
  return d;
}

describe('a layer that fails', () => {
  it('stops an export, named with its instant and its cause', () => {
    const ev = new Evaluator(broken(), registry());
    let caught: unknown;
    try { ev.frame(2.5); } catch (e) { caught = e; }
    expect(caught).toBeInstanceOf(LayerError);
    const err = caught as LayerError;
    expect(err.layerId).toBe('a');
    expect(err.compId).toBe('main');
    expect(err.t).toBe(2.5);
    expect(err.message).toMatch(/^layer "Title" at 2\.50 s: .*nowhere/);
    // outside the layer's time the frame is fine
    expect(() => ev.frame(1)).not.toThrow();
  });

  it('stays in the preview\'s frame as failed, the rest evaluated', () => {
    const seen: LayerError[] = [];
    const frame = new Evaluator(broken(), registry(), { onLayerError: (e) => seen.push(e) }).frame(2.5);
    // "b" reads a's radius: it fails with it; the background does not
    expect(seen.map((e) => e.layerId)).toEqual(['a', 'b']);
    expect(frame.layers.find((L) => L.id === 'bg')!.node.type).toBe('box');
    const grp = frame.layers.find((L) => L.id === 'grp')!;
    expect(grp.children.map((c) => c.id)).toEqual(['a', 'b']);
    const a = grp.children[0];
    expect(a.node.type).toBe('$failed');
    // where it would be: its transform evaluated
    expect(a.transform.position).toEqual(new Evaluator(makeDoc(), registry()).frame(2.5).layers.find((L) => L.id === 'grp')!.children[0].transform.position);
    expect(() => a.node.render.canvas2d!({} as never, {}, {} as never)).toThrow(/nowhere/);
  });
});
