// The transitions shown on the chosen cut (plan G3): the cut as a film of its own (its two shots, without the
// transition it carries, the cut's time), and the thumbnail's key that follows it.

import { describe, expect, it } from 'vitest';
import { applyOps, type TrammeDoc } from '@tramme/core';
import { editorRegistry } from '../src/vocabulary.ts';
import { cutSubject, thumbFilm, thumbId } from '../src/shelf-thumbs.ts';
import { shelfEntries } from '../src/shelf.ts';
import { transitionPlan } from '../src/transitions.ts';

const reg = editorRegistry();
/** a title, two pictures cut at 2 s, and a third alone later */
function film(): TrammeDoc {
  const pic = (fill: string) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="36"><rect width="64" height="36" fill="${fill}"/></svg>`)}`;
  return {
    schema: 'tramme/1', meta: { title: 'cut' }, tokens: {}, root: 'main',
    assets: { a: { type: 'image', src: pic('#f00') }, b: { type: 'image', src: pic('#00f') }, other: { type: 'image', src: pic('#0f0') } },
    compositions: { main: { name: 'Main', width: 640, height: 360, fps: 25, duration: 6, background: '#101010', order: ['title', 'one', 'two'], layers: {
      title: { type: 'text', in: 0, out: 6, props: { text: 'Hello' } },
      one: { type: 'image', in: 0, out: 2, props: { image: 'a', size: [640, 360] } },
      two: { type: 'image', in: 2, out: 6, props: { image: 'b', size: [640, 360] } },
    } } },
  } as unknown as TrammeDoc;
}

describe('the chosen cut, as the transitions are shown on it', () => {
  it('holds its two shots and the files they read, around the cut', () => {
    const on = cutSubject(film(), 'main', ['two'])!;
    expect(on.kind).toBe('cut');
    expect(on.layer).toBe('two');
    expect(on.time).toBe(2);
    const c = on.doc.compositions.main;
    expect(c.order).toEqual(['one', 'two']);
    expect(Object.keys(on.doc.assets).sort()).toEqual(['a', 'b']);
    expect([c.width, c.height, c.background]).toEqual([640, 360, '#101010']);
  });

  it('is none without a cut before the chosen clip, or for more than one clip', () => {
    expect(cutSubject(film(), 'main', ['one'])).toBeNull();
    expect(cutSubject(film(), 'main', ['title'])).toBeNull();
    expect(cutSubject(film(), 'main', ['one', 'two'])).toBeNull();
  });

  it('leaves out the transition the cut carries, and keeps its key while only that changes', () => {
    const plain = cutSubject(film(), 'main', ['two'])!;
    const plan = transitionPlan(film(), 'main', 'two', 'push', 0.5, undefined, reg);
    if ('error' in plan) throw new Error(plan.error);
    const withIt = applyOps(film(), plan.ops).doc;
    const on = cutSubject(withIt, 'main', ['two'])!;
    expect(on.doc.compositions.main.layers.two.effects).toEqual([]);
    // the middle of the transition's window, which whole frames may move off the cut by a frame
    expect(Math.abs(on.time - 2)).toBeLessThanOrEqual(1 / 25 + 1e-9);
    // the overlap the transition made stays: the key follows the shots' timing, not the transition chosen
    const other = transitionPlan(withIt, 'main', 'two', 'zoom', 0.5, undefined, reg);
    if ('error' in other) throw new Error(other.error);
    expect(cutSubject(applyOps(withIt, other.ops).doc, 'main', ['two'])!.key).toBe(on.key);
    expect(plain.key).not.toBe(on.key);
  });

  it('gives each transition its own picture on the cut, drawn around it; any other entry keeps its own', async () => {
    const on = cutSubject(film(), 'main', ['two'])!;
    const entries = shelfEntries(reg), push = entries.find((e) => e.id === 'transition:push')!, fx = entries.find((e) => e.category === 'effects')!;
    expect(thumbId(push, on)).toBe(`transition:push@${on.key}`);
    expect(thumbId(fx, on)).toBe(fx.id);
    const f = (await thumbFilm(push, reg, on))!;
    expect(f.times[0]).toBeCloseTo(1.75, 5);
    expect(f.times[5]).toBeCloseTo(2.25, 5);
    expect(f.doc.compositions.main.layers.two.effects?.[0]).toMatchObject({ type: 'fx.transition', props: { from: 'one', kind: 'push' } });
  });

  it('shows the morph on two sample scenes, whatever the chosen cut (plan G9)', async () => {
    const e = shelfEntries(reg).find((x) => x.id === 'transition:fx.morph')!;
    const film = await thumbFilm(e, reg);
    expect(film).not.toBeNull();
    expect(film!.doc.compositions.main.layers.b.effects?.[0]?.type).toBe('fx.morph');
  });
});
