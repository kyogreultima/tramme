// Animated marks (plan F7): each makes valid ordinary layers at the playhead, inside the frame in every format,
// in the project's accent; a stroke draws itself in, everything goes out at its end; the gallery offers them.

import { describe, expect, it } from 'vitest';
import { applyOps, Evaluator, sampleAt, validate } from '@tramme/core';
import { newProject } from '@tramme/project';
import { MARK_FAMILIES, MARKS, markOps } from '../src/marks.ts';
import { searchShelf, shelfEntries } from '../src/shelf.ts';
import { editorRegistry } from '../src/vocabulary.ts';
import { FORMATS } from './one-click-inputs.ts';

const reg = editorRegistry();

describe('the marks', () => {
  it('belong to a family each, with distinct names', () => {
    expect(new Set(MARKS.map((x) => x.id)).size).toBe(MARKS.length);
    for (const x of MARKS) expect(MARK_FAMILIES).toContain(x.family);
    // F7.1: six arrows, a circle and an underline by hand, brackets
    expect(MARKS.filter((x) => x.id.startsWith('arrow-'))).toHaveLength(6);
    expect(MARKS.map((x) => x.id)).toEqual(expect.arrayContaining(['circle-hand', 'underline-hand', 'brackets']));
  });

  it('lay valid layers inside the frame, in the accent, from the playhead to their end', () => {
    for (const [w, h] of FORMATS) for (const x of MARKS) {
      const doc = newProject({ name: 'T', width: w, height: h, fps: 30, duration: 10 }).doc;
      doc.tokens.accent = { type: 'color', value: '#FF5A36' };
      const { ops, ids } = markOps(doc, doc.root, reg, x.id, 2, 3);
      const next = applyOps(doc, ops).doc;
      expect(validate(next, reg), `${x.id} ${w}x${h}`).toEqual([]);
      const c = next.compositions[next.root];
      expect(c.order.slice(-ids.length)).toEqual(ids);
      for (const k of ids) {
        const l = c.layers[k];
        expect([l.in, l.out], x.id).toEqual([2, 5]);
        expect(JSON.stringify(l.props), x.id).toContain('@accent');
      }
      // fully in at its middle: every part inside the frame
      const s = sampleAt(new Evaluator(next, reg), next.root, 3.5);
      for (const p of s.layers.filter((p) => ids.includes(p.id))) {
        expect(p.box, `${x.id} ${p.id}`).not.toBeNull();
        const b = p.box!;
        expect(b.x >= 0 && b.y >= 0 && b.x + b.w <= w && b.y + b.h <= h, `${x.id} ${w}x${h} ${JSON.stringify(b)}`).toBe(true);
        expect(p.opacity, x.id).toBeCloseTo(1, 2);
      }
      // gone at its end
      const after = sampleAt(new Evaluator(next, reg), next.root, 4.99);
      for (const p of after.layers.filter((p) => ids.includes(p.id))) expect(p.opacity, x.id).toBeLessThan(0.2);
    }
  });

  it('draw a stroke in, from nothing to whole', () => {
    const doc = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 10 }).doc;
    for (const id of ['arrow-hand', 'circle-hand', 'underline-hand', 'brackets']) {
      const { ops, ids } = markOps(doc, doc.root, reg, id, 1, 3);
      const next = applyOps(doc, ops).doc, k = ids[0];
      const trim = (t: number) => sampleAt(new Evaluator(next, reg), next.root, t).layers.find((p) => p.id === k)!.props.trimEnd as number;
      expect(trim(1), id).toBeLessThan(0.05);
      expect(trim(2.5), id).toBeCloseTo(1, 2);
    }
  });

  it('are in the gallery, in the Layers tab, by family', () => {
    const marks = shelfEntries(reg).filter((e) => e.id.startsWith('mark:'));
    expect(marks).toHaveLength(MARKS.length);
    expect(new Set(marks.map((e) => e.category))).toEqual(new Set(['layers']));
    // found by their names, a hyphen and all
    expect(searchShelf(shelfEntries(reg), 'Hand-drawn arrow')[0].id).toBe('mark:arrow-hand');
  });
});
