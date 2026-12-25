import { describe, expect, it } from 'vitest';
import { addLayer, applyOps, History, moveLayer, removeLayer, setKeyframe, setProp, validate, type Op } from '../src/index.ts';
import { makeDoc, registry } from './fixtures.ts';

describe('operations', () => {
  it('applying then the inverse gives back the original document, without mutating it', () => {
    const doc = makeDoc();
    const before = JSON.stringify(doc);
    const ops: Op[] = [
      { op: 'replace', path: '/meta/title', value: 'new' },
      { op: 'add', path: '/compositions/main/order/0', value: 'x' },
      { op: 'remove', path: '/compositions/main/markers/0' },
      { op: 'add', path: '/tokens/gold', value: { type: 'color', value: '#E5B965' } },
      { op: 'move', from: '/compositions/main/order/1', path: '/compositions/main/order/-' },
    ];
    const r = applyOps(doc, ops);
    expect(JSON.stringify(doc)).toBe(before);
    expect(r.doc.meta.title).toBe('new');
    expect(r.doc.compositions.main.order).toEqual(['x', 'grp', 'bg']);
    // untouched branches are shared
    expect(r.doc.assets).toBe(doc.assets);
    expect(JSON.stringify(applyOps(r.doc, r.inverse).doc)).toBe(before);
  });

  it('a removed key comes back where it stood, so the saved file is the same byte for byte (plan E12)', () => {
    const doc = { a: 1, b: 2, c: 3 };
    for (const k of ['a', 'b', 'c']) {
      const r = applyOps(doc, [{ op: 'remove', path: `/${k}` }]);
      expect(JSON.stringify(applyOps(r.doc, r.inverse).doc)).toBe(JSON.stringify(doc));
    }
    const moved = applyOps(doc, [{ op: 'move', from: '/a', path: '/z' }]);
    expect(JSON.stringify(applyOps(moved.doc, moved.inverse).doc)).toBe(JSON.stringify(doc));
    // before: a key that is gone puts it last, as JSON Patch says; a key that is not a string is refused
    expect(Object.keys(applyOps({ x: 1 }, [{ op: 'add', path: '/y', value: 2, before: 'gone' }]).doc)).toEqual(['x', 'y']);
    expect(() => applyOps({}, [{ op: 'add', path: '/y', value: 2, before: 3 } as any])).toThrow(/names a key/);
  });

  it('all or nothing: one invalid op applies nothing', () => {
    const doc = makeDoc();
    expect(() => applyOps(doc, [{ op: 'replace', path: '/meta/title', value: 'a' }, { op: 'remove', path: '/nope/x' }])).toThrow();
    expect(() => applyOps(doc, [{ op: 'test', path: '/meta/title', value: 'other' }])).toThrow(/expected/);
  });

  it('history: undo, redo, refusal of an invalid document', () => {
    const reg = registry();
    const h = new History(makeDoc(), (d) => validate(d, reg).map((i) => `${i.path} ${i.message}`));
    h.apply({ label: 'radius', ops: setProp(h.doc, 'main', 'a', 'radius', 42) });
    h.apply({ label: 'title', ops: [{ op: 'replace', path: '/meta/title', value: 'B' }] });
    expect(h.doc.meta.title).toBe('B');
    h.undo();
    expect(h.doc.meta.title).toBe('test');
    expect(h.undoLabel).toBe('radius');
    h.undo();
    expect((h.doc.compositions.main.layers.a.props as any).radius.$k).toBeDefined();
    h.redo(); h.redo();
    expect(h.doc.meta.title).toBe('B');
    expect((h.doc.compositions.main.layers.a.props as any).radius).toBe(42);
    expect(() => h.apply({ label: 'bad', ops: setProp(h.doc, 'main', 'a', 'radius', 'large') })).toThrow(/number expected/);
    expect(h.canRedo).toBe(false);
  });

  it('setKeyframe: static to keyframes, sorted insertion, replacement at the same frame', () => {
    let doc = makeDoc();
    doc = applyOps(doc, setKeyframe(doc, 'main', 'bg', 'radius', 1, 5)).doc;
    doc = applyOps(doc, setKeyframe(doc, 'main', 'bg', 'radius', 3, 15, '@swift')).doc;
    doc = applyOps(doc, setKeyframe(doc, 'main', 'bg', 'radius', 2, 10)).doc;
    doc = applyOps(doc, setKeyframe(doc, 'main', 'bg', 'radius', 2.01, 11)).doc;
    expect((doc.compositions.main.layers.bg.props as any).radius.$k).toEqual([
      { t: 1, v: 5 }, { t: 2, v: 11 }, { t: 3, v: 15, ease: '@swift' },
    ]);
    doc = applyOps(doc, setKeyframe(doc, 'main', 'bg', 'transform.opacity', 0, 0)).doc;
    expect(doc.compositions.main.layers.bg.transform).toEqual({ opacity: { $k: [{ t: 0, v: 0 }] } });
  });

  it('adding, moving, removing layers keeps a valid tree', () => {
    const reg = registry();
    let doc = makeDoc();
    doc = applyOps(doc, addLayer(doc, 'main', 'c', { type: 'box' }, { parent: 'grp', index: 0 })).doc;
    expect(doc.compositions.main.layers.grp.children).toEqual(['c', 'a', 'b']);
    doc = applyOps(doc, addLayer(doc, 'main', 'mask', { type: 'box', visible: false })).doc;
    doc = applyOps(doc, setProp(doc, 'main', 'c', 'radius', 3)).doc;
    doc = applyOps(doc, [{ op: 'add', path: '/compositions/main/layers/c/clip', value: 'mask' }]).doc;
    doc = applyOps(doc, moveLayer(doc, 'main', 'c', { index: 0 })).doc;
    expect(doc.compositions.main.order).toEqual(['c', 'bg', 'grp', 'mask']);
    expect(validate(doc, reg)).toEqual([]);
    doc = applyOps(doc, removeLayer(doc, 'main', 'mask')).doc;
    expect(doc.compositions.main.layers.c.clip).toBeUndefined();
    doc = applyOps(doc, removeLayer(doc, 'main', 'grp')).doc;
    expect(Object.keys(doc.compositions.main.layers).sort()).toEqual(['bg', 'c']);
    expect(validate(doc, reg)).toEqual([]);
  });
});

describe('an operation as it may arrive', () => {
  it('is refused in words when it is not one: an unknown kind, no path, no value, no source', () => {
    const doc = makeDoc();
    const refused = (ops: unknown[]) => { try { applyOps(doc, ops as Op[]); return null; } catch (e) { return (e as Error).message; } };
    expect(refused([{ op: 'set', path: '/meta', value: 1 }])).toBe('unknown operation "set" (add, remove, replace, move or test)');
    expect(refused([null])).toBe('an operation is not an object');
    expect(refused([{ op: 'add' }])).toBe('add: the path is missing');
    expect(refused([{ op: 'replace', path: '/meta' }])).toBe('replace /meta: the value is missing');
    expect(refused([{ op: 'move', path: '/a' }])).toBe('move /a: the source (from) is missing');
  });
});
