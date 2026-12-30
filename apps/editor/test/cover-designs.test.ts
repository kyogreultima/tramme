// Twelve thumbnail designs (plan S14.2): each lays ordinary layers over the cover's frame, valid in the three
// shapes, its words inside the frame and out of the lower right corner where the platforms print the length;
// the person cut out goes over the title with an outline; before and after greys one half through a hidden matte.

import { describe, expect, it } from 'vitest';
import { applyOps, validate, type TrammeDoc } from '@tramme/core';
import { COVER_SHAPES, coverOps } from '../src/cover.ts';
import { COVER_DESIGNS, coverDesignOps, LENGTH_BADGE } from '../src/cover-designs.ts';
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
});
