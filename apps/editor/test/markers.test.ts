// Markers in the timeline (plan L8): colour, length, name and note; the clip's markers following it; the list searched,
// sent out as text and CSV, and markers taken from a CSV.

import { describe, expect, it } from 'vitest';
import { applyOps, shiftLayerOps, validate, type TrammeDoc } from '@tramme/core';
import { editorRegistry } from '../src/vocabulary.ts';
import { addClipMarkerOps, findMarkers, markerRows, markersCsv, markersFromCsv, markersText, readTime, removeMarkerOps, setMarkerOps } from '../src/markers.ts';

const doc = (): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'm' }, root: 'm', tokens: {}, assets: {},
  compositions: { m: { name: 'M', width: 100, height: 100, fps: 10, duration: 10, order: ['a'], markers: [{ id: 'intro', t: 1, label: 'Intro' }], layers: { a: { type: 'shape.rect', in: 2, out: 6, props: {} } } } },
} as unknown as TrammeDoc);
const C = (d: TrammeDoc) => d.compositions.m;

describe('markers (plan L8)', () => {
  it('colours, lengthens, names and notes a marker, all in the format', () => {
    let d = applyOps(doc(), setMarkerOps(C(doc()), 'm', 'intro', { color: '#22C55E', duration: 1.5, label: 'Opening', note: 'louder here' })).doc;
    expect(C(d).markers![0]).toEqual({ id: 'intro', t: 1, label: 'Opening', color: '#22C55E', duration: 1.5, note: 'louder here' });
    expect(validate(d, editorRegistry())).toEqual([]);
    d = applyOps(d, setMarkerOps(C(d), 'm', 'intro', { note: '', duration: 0 })).doc;
    expect(C(d).markers![0]).toEqual({ id: 'intro', t: 1, label: 'Opening', color: '#22C55E' });
    d = applyOps(d, removeMarkerOps(C(d), 'm', 'intro')).doc;
    expect(C(d).markers).toBeUndefined();
  });
  it('puts a marker on the clip, and it follows the clip', () => {
    let d = applyOps(doc(), addClipMarkerOps(C(doc()), 'm', 'a', 3, 'Hit')).doc;
    expect(C(d).layers.a.markers).toEqual([{ id: 'marker', t: 1, label: 'Hit' }]);
    expect(addClipMarkerOps(C(d), 'm', 'a', 8, 'Out')).toEqual([]);
    expect(validate(d, editorRegistry())).toEqual([]);
    d = applyOps(d, shiftLayerOps(d, 'm', 'a', 2)).doc;
    expect(markerRows(C(d)).map((m) => [m.label, m.at, m.layer])).toEqual([['Intro', 1, undefined], ['Hit', 5, 'a']]);
    d = applyOps(d, setMarkerOps(C(d), 'm', 'marker', { label: 'Impact' }, 'a')).doc;
    expect(C(d).layers.a.markers![0].label).toBe('Impact');
  });
  it('finds markers and sends them out as text and CSV', () => {
    const d = applyOps(doc(), [...setMarkerOps(C(doc()), 'm', 'intro', { note: 'Title, bigger' }), ...addClipMarkerOps(C(doc()), 'm', 'a', 2.5, 'Drop')]).doc;
    const rows = markerRows(C(d));
    expect(findMarkers(rows, 'BIGGER').map((m) => m.id)).toEqual(['intro']);
    expect(markersText(rows, 10)).toBe('00:01:00 Intro · Title, bigger\n00:02:05 Drop\n');
    expect(markersCsv(rows)).toBe('time,duration,label,kind,color,note,layer\n1.000,,Intro,,,"Title, bigger",\n2.500,,Drop,,,,a\n');
  });
  it('reads markers from a CSV, with a header or without', () => {
    expect(readTime('00:00:02:05', 10)).toBeCloseTo(2.5, 6);
    expect(readTime('1:30', 10)).toBe(90);
    expect(readTime('2,5', 10)).toBe(2.5);
    const r = markersFromCsv(C(doc()), 'm', 'time,label,color,note\n3,Verse,#3b82f6,start\n00:00:05:00,Chorus,,\nnope,Bad,,\n');
    expect([r.added, r.skipped]).toEqual([2, 1]);
    const d = applyOps(doc(), r.ops).doc;
    expect(C(d).markers!.map((m) => [m.t, m.label, m.color, m.note])).toEqual([[1, 'Intro', undefined, undefined], [3, 'Verse', '#3B82F6', 'start'], [5, 'Chorus', undefined, undefined]]);
    expect(markersFromCsv(C(doc()), 'm', '4;Bridge\n').added).toBe(1);
  });
});
