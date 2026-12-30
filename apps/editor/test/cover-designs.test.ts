// Twelve thumbnail designs (plan S14.2): each lays ordinary layers over the cover's frame, valid in the three
// shapes, its words inside the frame and out of the lower right corner where the platforms print the length;
// the person cut out goes over the title with an outline; before and after greys one half through a hidden matte.

import { describe, expect, it } from 'vitest';
import { applyOps, validate, type TrammeDoc } from '@tramme/core';
import { COVER_SHAPES, coverOps, coverSmallText, smallText } from '../src/cover.ts';
import { COVER_DESIGNS, coverDesignOps, coverVersions, LENGTH_BADGE } from '../src/cover-designs.ts';
import { measure } from '../src/fit.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();
const film = { schema: 'tramme/1', meta: { title: 'Launch' }, tokens: {}, assets: {}, root: 'film', compositions: { film: { name: 'Launch', width: 1920, height: 1080, fps: 30, duration: 8, layers: {}, order: [] } } } as unknown as TrammeDoc;
const coverIn = (shape: (typeof COVER_SHAPES)[number]['id']) => {
  const made = coverOps(film, 'film', shape, { id: 'still', src: 'assets/stills/still.jpg', name: 'Still' });
  return { doc: applyOps(film, made.ops).doc, id: made.id };
};

describe('the thumbnail designs', () => {
  it('are twelve', () => {
    expect(COVER_DESIGNS).toHaveLength(12);
    expect(new Set(COVER_DESIGNS).size).toBe(12);
  });

  for (const shape of COVER_SHAPES) {
    it(`each makes a valid ${shape.id} thumbnail, its words in the frame and clear of the length`, () => {
      const { doc, id } = coverIn(shape.id);
      for (const design of COVER_DESIGNS) {
        const { ops, ids } = coverDesignOps(doc, id, design, { text: 'Three ways to start', subtitle: 'Old way', number: '3' });
        const next = applyOps(doc, ops).doc;
        expect(validate(next, reg), design).toEqual([]);
        // every word reads at the width the thumbnail is seen at (plan S14.3)
        expect(smallText(next, id), design).toEqual([]);
        const c = next.compositions[id];
        expect(ids.length, design).toBeGreaterThan(0);
        // over the frame, the frame left as it was
        expect(c.order[0]).toBe('frame');
        expect(c.layers.frame).toEqual(doc.compositions[id].layers.frame);
        for (const k of ids) {
          const l = c.layers[k];
          if (l.type !== 'text') continue;
          const p = l.props as { text: string; size: number; weight: number; align: string };
          const [x, y] = l.transform!.position as number[];
          const lines = p.text.split('\n'), w = Math.max(...lines.map((s) => measure(next, s, p.size, p.weight, null))), h = p.size * 1.05 * lines.length;
          const x0 = p.align === 'left' ? x : p.align === 'right' ? x - w : x - w / 2;
          expect(x0, `${design} ${k}`).toBeGreaterThanOrEqual(-1);
          expect(x0 + w, `${design} ${k}`).toBeLessThanOrEqual(c.width + 1);
          expect(y + h, `${design} ${k}`).toBeLessThanOrEqual(c.height + 1);
          const inBadge = x0 + w > c.width * (1 - LENGTH_BADGE[0]) && y + h > c.height * (1 - LENGTH_BADGE[1]);
          expect(inBadge, `${design} ${k} over the length`).toBe(false);
        }
      }
    });
  }

  it('puts the person cut out over the title, outlined', () => {
    const { doc: d0, id } = coverIn('16:9');
    const doc = applyOps(d0, [
      { op: 'add', path: '/assets/cut', value: { type: 'image', src: 'assets/stills/cut.png', name: 'Cut' } },
      { op: 'add', path: `/compositions/${id}/layers/person`, value: { type: 'image', name: 'Person', transform: { position: [640, 360] }, props: { image: 'cut', size: [1280, 720], fit: 'cover' } } },
      { op: 'add', path: `/compositions/${id}/order/-`, value: 'person' },
    ]).doc;
    const { ops, ids } = coverDesignOps(doc, id, 'cut-out', { text: 'Big news', subject: 'person' });
    const next = applyOps(doc, ops).doc, c = next.compositions[id];
    expect(validate(next, reg)).toEqual([]);
    expect(c.order.at(-1)).toBe('person');
    expect(c.order.indexOf(ids[0])).toBeLessThan(c.order.indexOf('person'));
    expect(c.layers.person.effects?.map((e) => e.type)).toEqual(['fx.outline']);
  });

  it('greys one half for before and after, through a hidden half', () => {
    const { doc, id } = coverIn('16:9');
    const next = applyOps(doc, coverDesignOps(doc, id, 'before-after', {}).ops).doc, c = next.compositions[id];
    const grey = Object.values(c.layers).find((l) => l.effects?.some((e) => e.type === 'fx.matte'))!;
    const half = (grey.effects!.find((e) => e.type === 'fx.matte')!.props as { source: string }).source;
    expect(c.layers[half].visible).toBe(false);
    expect((grey.effects![0].props as { saturation: number }).saturation).toBe(0);
    expect(Object.values(c.layers).filter((l) => l.type === 'text').map((l) => (l.props as { text: string }).text)).toEqual(['BEFORE', 'AFTER']);
  });

  it('says which words are too small or too many at 168 px wide', () => {
    const { doc, id } = coverIn('16:9');
    const next = applyOps(doc, [
      { op: 'add', path: `/compositions/${id}/layers/tiny`, value: { type: 'text', name: 'Tiny', transform: { position: [100, 100] }, props: { text: 'fine print', size: 40 } } },
      { op: 'add', path: `/compositions/${id}/layers/wordy`, value: { type: 'text', name: 'Wordy', transform: { position: [100, 300] }, props: { text: 'one two three four five six seven eight', size: 120 } } },
      { op: 'add', path: `/compositions/${id}/order/-`, value: 'tiny' },
      { op: 'add', path: `/compositions/${id}/order/-`, value: 'wordy' },
    ]).doc;
    expect(smallText(next, id).map((x) => [x.layer, x.why])).toEqual([['tiny', 'small'], ['wordy', 'long']]);
    // 40 px on 1280 seen at 168: 40 × 168 / 1280 × 0.7
    expect(smallText(next, id)[0].seen).toBeCloseTo(3.7, 1);
    const said = coverSmallText.run({ doc: next, compId: id, comp: next.compositions[id] } as never) as { check: string; layers: string[] }[];
    expect(said.map((x) => x.layers[0])).toEqual(['tiny', 'wordy']);
    // not on a composition that is no cover
    expect(coverSmallText.run({ doc: next, compId: 'film', comp: next.compositions.film } as never)).toEqual([]);
  });

  it('offers three versions to compare: the cover, then designs tried on it', () => {
    const { doc: d0, id } = coverIn('16:9');
    const doc = applyOps(d0, coverDesignOps(d0, id, 'big-title', { text: 'Launch day news' }).ops).doc;
    const v = coverVersions(doc, id);
    expect(v.map((x) => x.design ?? 'this')).toEqual(['this', 'band', 'split']);
    for (const x of v.slice(1)) {
      expect(validate(x.doc, reg)).toEqual([]);
      const c = x.doc.compositions[id];
      expect(c.order[0]).toBe('frame');
      // the title kept from the cover
      expect(Object.values(c.layers).some((l) => l.type === 'text' && String(l.props?.text).replace(/\n/g, ' ') === 'LAUNCH DAY NEWS')).toBe(true);
    }
  });
});
