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
    // F7.2: aim, magnify, light, number, list, separate
    expect(MARKS.filter((x) => x.family === 'focus').map((x) => x.id)).toEqual(['target-frame', 'magnifier', 'spotlight-dim', 'step-number', 'bullets', 'separator']);
    // F7.3: bubbles, banners, badges, stars, a « new » ribbon
    expect(MARKS.filter((x) => x.family === 'labels').map((x) => x.id)).toEqual(['bubble', 'banner', 'badge', 'stars', 'ribbon-new']);
    // F7.4: a progress bar, five countdowns, a timer, a gauge
    expect(MARKS.filter((x) => x.family === 'time').map((x) => x.id)).toEqual(['progress-bar', 'countdown', 'countdown-roll', 'countdown-mechanical', 'countdown-flap', 'countdown-ring', 'timer', 'gauge']);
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
      for (const k of ids) expect([c.layers[k].in, c.layers[k].out], x.id).toEqual([2, 5]);
      // in the accent, but the spotlight, which only darkens
      if (x.id !== 'spotlight-dim') expect(ids.some((k) => JSON.stringify(c.layers[k].props ?? {}).includes('@accent')), x.id).toBe(true);
      // fully in at its middle: every part inside the frame
      const s = sampleAt(new Evaluator(next, reg), next.root, 3.5);
      for (const p of s.layers.filter((p) => ids.includes(p.id))) {
        // an adjustment has no box of its own: its mask says where it acts
        if (p.layer.type === 'adjust') continue;
        // a running number is measured by its text, not given a box here
        if (p.layer.type === 'text.number') continue;
        expect(p.box, `${x.id} ${p.id}`).not.toBeNull();
        const b = p.box!;
        // the corner ribbon runs off the corner, as such ribbons do: its middle in the frame
        if (x.id === 'ribbon-new') expect(b.x + b.w / 2 < w && b.y + b.h / 2 > 0, x.id).toBe(true);
        else expect(b.x >= 0 && b.y >= 0 && b.x + b.w <= w && b.y + b.h <= h, `${x.id} ${w}x${h} ${JSON.stringify(b)}`).toBe(true);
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

  it('magnify the picture under the glass, light a round and dim the rest, list one line a dot', () => {
    const doc = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 10 }).doc;
    const lens = applyOps(doc, markOps(doc, doc.root, reg, 'magnifier', 0).ops).doc.compositions[doc.root];
    const glass = Object.values(lens.layers).find((l) => l.type === 'adjust')!;
    expect(glass.effects?.map((e) => e.type)).toEqual(['fx.bulge']);
    expect(glass.masks).toHaveLength(1);
    const dim = Object.values(applyOps(doc, markOps(doc, doc.root, reg, 'spotlight-dim', 0).ops).doc.compositions[doc.root].layers)[0];
    expect((dim.masks![0].props as { mode: string }).mode).toBe('subtract');
    const list = applyOps(doc, markOps(doc, doc.root, reg, 'bullets', 0, 3, 'One\nTwo\nThree\nFour').ops).doc.compositions[doc.root];
    expect(Object.values(list.layers).filter((l) => l.type === 'text').map((l) => l.props?.text)).toEqual(['One', 'Two', 'Three', 'Four']);
    const step = applyOps(doc, markOps(doc, doc.root, reg, 'step-number', 0, 3, '2').ops).doc.compositions[doc.root];
    expect(Object.values(step.layers).find((l) => l.type === 'text')?.props?.text).toBe('2');
  });

  it('label with the words given: a bubble, a banner, a badge, three stars of five lit', () => {
    const doc = newProject({ name: 'T', width: 1080, height: 1920, fps: 30, duration: 10 }).doc;
    const texts = (id: string, words?: string) => Object.values(applyOps(doc, markOps(doc, doc.root, reg, id, 0, 3, words).ops).doc.compositions[doc.root].layers).filter((l) => l.type === 'text').map((l) => l.props?.text);
    expect(texts('bubble', 'Hi there')).toEqual(['Hi there']);
    expect(texts('banner', 'Top ten')).toEqual(['TOP TEN']);
    expect(texts('ribbon-new', 'Nouveau')).toEqual(['NOUVEAU']);
    const stars = Object.values(applyOps(doc, markOps(doc, doc.root, reg, 'stars', 0, 3, '3').ops).doc.compositions[doc.root].layers);
    expect(stars.map((l) => (l.props?.fill ? 'lit' : 'out'))).toEqual(['lit', 'lit', 'lit', 'out', 'out']);
  });

  it('follow the length given: the bar fills over it, a countdown starts from its seconds, the gauge stops at its value', () => {
    const doc = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 20 }).doc;
    const made = (id: string, d: number, text?: string) => applyOps(doc, markOps(doc, doc.root, reg, id, 2, d, text).ops).doc;
    const at = (d: typeof doc, t: number, type: string) => sampleAt(new Evaluator(d, reg), d.root, t).layers.filter((p) => p.layer.type === type).at(-1)!;
    const bar = made('progress-bar', 10);
    expect(at(bar, 7, 'shape.line').props.trimEnd).toBeCloseTo(0.5, 2);
    for (const id of ['countdown', 'countdown-roll', 'countdown-mechanical', 'countdown-flap', 'countdown-ring']) {
      const c = made(id, 10), n = Object.values(c.compositions[c.root].layers).find((l) => l.type === 'text.number')!;
      expect([n.props?.from, n.props?.to, n.props?.rate, n.props?.mode], id).toEqual(['10', '0', -1, 'timer']);
    }
    const ring = made('countdown-ring', 10);
    expect(at(ring, 7, 'shape.ellipse').props.trimEnd).toBeCloseTo(0.5, 2);
    const gauge = made('gauge', 6, '40');
    expect(at(gauge, 5.9, 'shape.arc').props.trimEnd).toBeCloseTo(0.4, 2);
    expect(Object.values(gauge.compositions[gauge.root].layers).find((l) => l.type === 'text.number')?.props?.to).toBe('40');
  });
});
