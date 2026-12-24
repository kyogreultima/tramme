// What to look at before an export (plan D13): the checks a delivery needs, a layer with nothing to
// show, a frozen end, a missing file; the others left to the work.
import { describe, expect, it } from 'vitest';
import { runChecks, type QualityIssue } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { newProject } from '@tramme/project';
import { emptyLayers, exportPoints, missingFiles, pointsOf } from '../src/export-checks.ts';

const project = () => {
  const { doc } = newProject({ name: 'p', width: 1080, height: 1920, fps: 30, duration: 6 });
  const c = doc.compositions[doc.root];
  c.layers = {
    pic: { type: 'image', name: 'Photo', in: 1, props: { image: null } },
    blank: { type: 'text', name: 'Caption', props: { text: '  ' } },
    title: { type: 'text', name: 'Title', props: { text: 'Big sale', size: 140 }, transform: { position: [1000, 1800] } },
  } as never;
  c.order = ['pic', 'blank', 'title'];
  return doc;
};

describe('the points before an export', () => {
  it('finds the layers with nothing to show', () => {
    const doc = project();
    expect(emptyLayers(doc, builtinRegistry(), doc.root).map((p) => [p.text, p.t])).toEqual([
      ['The layer “Photo” has nothing to show (no file chosen, or no words)', 1],
      ['The layer “Caption” has nothing to show (no file chosen, or no words)', 0],
    ]);
  });

  it('keeps the checks a delivery needs, reads a still stretch to the end as a frozen end, leaves pacing out', () => {
    const issues: QualityIssue[] = [
      { check: 'safe-zone', severity: 'warning', message: '', say: { text: '"{name}" goes past the safe zone at {t} s', params: { name: 'Title', t: 0 } }, t: 0, layers: ['title'] },
      { check: 'linear-travel', severity: 'warning', message: 'linear' },
      { check: 'stillness', severity: 'info', message: '', say: { text: 'nothing moves from {from} to {to} s', params: { from: 3.5, to: 6 } } },
      { check: 'stillness', severity: 'info', message: '', say: { text: 'nothing moves from {from} to {to} s', params: { from: 0, to: 2.5 } } },
      { check: 'sound', severity: 'warning', message: '', say: { text: 'The master peaks at {db} dBTP, over -1: lower the loudest layers', params: { db: 0.4 } } },
      { check: 'sound', severity: 'warning', message: '', say: { text: 'Two sounds start together at {t} s: keep one, or move one', params: { t: 2 } } },
    ];
    expect(pointsOf(issues, 6).map((p) => p.text)).toEqual([
      '"Title" goes past the safe zone at 0 s',
      'The film ends on a frozen picture from 3.50 s',
      'The master peaks at 0.4 dBTP, over -1: lower the loudest layers',
    ]);
  });

  it('says a file the project names that is not there', async () => {
    const doc = project();
    doc.assets = { a: { type: 'image', src: 'assets/here.png' }, b: { type: 'video', src: 'assets/gone.mp4' } } as never;
    const fake = (async (url: string) => new Response(null, { status: url.endsWith('gone.mp4') ? 404 : 200 })) as unknown as typeof fetch;
    expect(await missingFiles(doc, (src) => `http://x/${src}`, fake)).toEqual([{ text: 'The file gone.mp4 is missing from the project' }]);
  });

  it('gathers them, the real checks of a vertical film included, a failing reader left out', async () => {
    const doc = project(), registry = builtinRegistry();
    const points = await exportPoints(doc, registry, doc.root, { url: (s) => s, picture: () => runChecks(doc, registry, doc.root), sound: () => Promise.reject(new Error('no mix')) });
    expect(points.some((p) => /Title.*safe zone/.test(p.text))).toBe(true);
    expect(points.filter((p) => /nothing to show/.test(p.text))).toHaveLength(2);
  });
});
