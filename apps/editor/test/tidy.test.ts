// Keeping a project tidy (plan L9.1): colour labels, notes and discreet layers in the format, set on several layers at
// once, and the discreet layers (with what they hold) left out of the lists while hidden.

import { describe, expect, it } from 'vitest';
import { applyOps, validate, type TrammeDoc } from '@tramme/core';
import { editorRegistry } from '../src/vocabulary.ts';
import { flatTree } from '../src/model.ts';
import { hasShy, layersFieldOps, passes, renameSeriesOps, seriesNames, sortByStartOps, withoutShy } from '../src/tidy.ts';
import { laneOrder, laneRows, renameFolderOps, trackChangeOps } from '../src/ui/timeline/tracks.ts';

const doc = (): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 't' }, root: 'm', tokens: {}, assets: {},
  compositions: { m: { name: 'M', width: 100, height: 100, fps: 10, duration: 10, order: ['g', 'a', 'b'], tracks: [{ id: 'v1', kind: 'video' }], layers: {
    g: { type: 'group', children: ['inner'] }, inner: { type: 'shape.rect', props: {} }, a: { type: 'shape.rect', props: {} }, b: { type: 'text', props: { text: 'Hi' } },
  } } },
} as unknown as TrammeDoc);
const C = (d: TrammeDoc) => d.compositions.m;

describe('tidy (plan L9.1)', () => {
  it('labels, notes and marks layers discreet, in the format', () => {
    let d = applyOps(doc(), [...layersFieldOps(C(doc()), 'm', ['a', 'b'], 'color', '#22C55E'), ...layersFieldOps(C(doc()), 'm', ['a'], 'note', ' check the timing '), ...layersFieldOps(C(doc()), 'm', ['g'], 'shy', true)]).doc;
    d = applyOps(d, trackChangeOps(C(d), 'm', 'v1', { color: '#3B82F6' })).doc;
    expect([C(d).layers.a.color, C(d).layers.b.color, C(d).layers.a.note, C(d).layers.g.shy, C(d).tracks![0].color]).toEqual(['#22C55E', '#22C55E', 'check the timing', true, '#3B82F6']);
    expect(validate(d, editorRegistry())).toEqual([]);
    expect(layersFieldOps(C(d), 'm', ['a'], 'color', '#22C55E')).toEqual([]);
    d = applyOps(d, [...layersFieldOps(C(d), 'm', ['a', 'b'], 'color', undefined), ...layersFieldOps(C(d), 'm', ['a'], 'note', ''), ...layersFieldOps(C(d), 'm', ['g'], 'shy', false)]).doc;
    expect([C(d).layers.a.color, C(d).layers.a.note, C(d).layers.g.shy]).toEqual([undefined, undefined, undefined]);
    expect(hasShy(C(d))).toBe(false);
  });
  it('leaves the discreet layers and what they hold out of the lists while hidden', () => {
    const d = applyOps(doc(), layersFieldOps(C(doc()), 'm', ['g'], 'shy', true)).doc;
    expect(withoutShy(flatTree(C(d)), true).map((i) => i.id)).toEqual(['b', 'a']);
    expect(withoutShy(flatTree(C(d)), false).map((i) => i.id)).toEqual(['b', 'a', 'g', 'inner']);
  });
});

describe('filters, names in series, order by start (plan L9.2)', () => {
  it('narrows the list to animated, text, hidden or troubled layers', () => {
    const layers = {
      moving: { type: 'shape.rect', transform: { opacity: { $k: [{ t: 0, v: 0 }, { t: 1, v: 1 }] } } },
      title: { type: 'text', props: { text: 'Hi' } },
      off: { type: 'shape.rect', visible: false }, quiet: { type: 'shape.rect', shy: true }, plain: { type: 'shape.rect' },
    } as const;
    const pick = (f: Parameters<typeof passes>[2], problems = new Set<string>()) => Object.entries(layers).filter(([id, l]) => passes(id, l as never, f, problems)).map(([id]) => id);
    expect(pick('animated')).toEqual(['moving']);
    expect(pick('text')).toEqual(['title']);
    expect(pick('hidden')).toEqual(['off', 'quiet']);
    expect(pick('problem', new Set(['plain']))).toEqual(['plain']);
  });
  it('names a series from a template', () => {
    expect(seriesNames('Title {n}', 3)).toEqual(['Title 1', 'Title 2', 'Title 3']);
    expect(seriesNames('Shot {nn}', 2, 9)).toEqual(['Shot 09', 'Shot 10']);
    expect(seriesNames('Card', 2)).toEqual(['Card 1', 'Card 2']);
    const d = applyOps(doc(), renameSeriesOps(C(doc()), 'm', ['b', 'a'], 'Item {n}')).doc;
    expect([C(d).layers.b.name, C(d).layers.a.name]).toEqual(['Item 1', 'Item 2']);
  });
  it('puts the chosen layers in the order they start, the earliest at the top', () => {
    const d0 = applyOps(doc(), [{ op: 'add', path: '/compositions/m/layers/a/in', value: 3 }, { op: 'add', path: '/compositions/m/layers/b/in', value: 1 }, { op: 'add', path: '/compositions/m/layers/g/in', value: 2 }]).doc;
    const d = applyOps(d0, sortByStartOps(C(d0), 'm', ['g', 'a', 'b'])).doc;
    // the order is drawn bottom to top: the top of the list (the end of the array) starts first
    expect(C(d).order).toEqual(['a', 'g', 'b']);
    expect(withoutShy(flatTree(C(d)), false).map((i) => i.id).filter((id) => id !== 'inner')).toEqual(['b', 'g', 'a']);
    expect(sortByStartOps(C(d), 'm', ['a'])).toEqual([]);
  });
});

describe('folders of tracks (plan L9.3)', () => {
  const seq = (): TrammeDoc => ({
    schema: 'tramme/1', meta: { title: 's' }, root: 'm', tokens: {}, assets: {},
    compositions: { m: { name: 'M', width: 100, height: 100, fps: 10, duration: 10, order: [], layers: {}, tracks: [
      { id: 'v1', kind: 'video', folder: 'Titles' }, { id: 'v2', kind: 'video', folder: 'Titles' }, { id: 'v3', kind: 'video' }, { id: 'a1', kind: 'audio', folder: 'Music' }, { id: 'a2', kind: 'audio' },
    ] } },
  } as unknown as TrammeDoc);
  it('groups side by side tracks of one folder under a header, left out while folded', () => {
    const lanes = laneOrder(C(seq()));
    const shape = (folded: Set<string>) => laneRows(lanes, folded).map((r) => (r.kind === 'folder' ? `[${r.name} ${r.tracks.length}${r.folded ? ' folded' : ''}]` : r.track.id));
    expect(shape(new Set())).toEqual(['v3', '[Titles 2]', 'v2', 'v1', '[Music 1]', 'a1', 'a2']);
    expect(shape(new Set(['Titles']))).toEqual(['v3', '[Titles 2 folded]', '[Music 1]', 'a1', 'a2']);
    expect(validate(seq(), editorRegistry())).toEqual([]);
  });
  it('renames a folder on every track it holds, and takes a track out', () => {
    let d = applyOps(seq(), renameFolderOps(C(seq()), 'm', 'Titles', 'Lower thirds')).doc;
    expect(C(d).tracks!.map((x) => x.folder)).toEqual(['Lower thirds', 'Lower thirds', undefined, 'Music', undefined]);
    d = applyOps(d, trackChangeOps(C(d), 'm', 'a1', { folder: '' })).doc;
    expect(C(d).tracks![3].folder).toBeUndefined();
  });
});
