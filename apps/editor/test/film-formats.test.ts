import { describe, expect, it } from 'vitest';
import { applyOps, Evaluator, safeArea, sampleAt, validate, type TrammeDoc } from '@tramme/core';
import { buildFilm, FILMS } from '../src/films.ts';
import { FILM_SHAPES, formatComposition, formatIssues, formatOps } from '../src/film-formats.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();
const film = (layers: Record<string, unknown>, order = Object.keys(layers)): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'Film' }, root: 'main', assets: {}, tokens: {},
  compositions: { main: { name: 'Film', width: 1920, height: 1080, fps: 30, duration: 4, background: '#101418', layers: layers as never, order } },
} as TrammeDoc);

describe('a film declined in other formats (plan S5.1)', () => {
  for (const f of FILMS) {
    it(`${f.id}: from 16:9 to 9:16 and 1:1, no text cut and none out of the safe area`, async () => {
      const doc = await buildFilm(f, '16:9', reg);
      for (const [W, H] of [[1080, 1920], [1080, 1080]]) {
        const r = formatOps(doc, reg, doc.root, W, H);
        const d = applyOps(doc, r.ops).doc;
        expect(validate(d, reg), `${f.id} ${W}×${H}`).toEqual([]);
        expect([d.compositions[r.compId].width, d.compositions[r.compId].height]).toEqual([W, H]);
        expect(formatIssues(d, reg, r.compId).filter((x) => x.kind !== 'text-small'), `${f.id} ${W}×${H}`).toEqual([]);
        // the film itself is left as it was
        expect(d.compositions[doc.root]).toEqual(doc.compositions[doc.root]);
      }
    });
  }

  it('keeps corners and edges, scales what sits in the safe area the same, covers the frame with what fills it', () => {
    const d = film({
      ground: { type: 'shape.rect', transform: { position: [960, 540] }, props: { size: [1920, 1080], fill: '#203040' } },
      corner: { type: 'shape.rect', transform: { position: [300, 200] }, props: { size: [120, 60], fill: '#ffffff' } },
      middle: { type: 'text', transform: { position: [960, 540] }, props: { text: 'Hello', size: 80, align: 'center' } },
      edge: { type: 'shape.rect', transform: { position: [1700, 880] }, props: { size: [100, 100], fill: '#ffffff' } },
    });
    const c = formatComposition(d, reg, 'main', 1080, 1920);
    // the ground covers the tall frame
    const g = c.layers.ground.transform!;
    expect((g.scale as number[])[0]).toBeCloseTo(1920 / 1080, 4);
    expect(g.position).toEqual([540, 960]);
    // the corner one keeps the top left of the safe area, the one at the bottom right its own corner, the text the middle
    const [cx, cy] = c.layers.corner.transform!.position as number[], [ex, ey] = c.layers.edge.transform!.position as number[];
    const placed = { ...d, compositions: { ...d.compositions, main: c } };
    const box = sampleAt(new Evaluator(placed, reg), 'main', 1).layers.find((p) => p.id === 'middle')!.box!;
    const mx = box.x + box.w / 2;
    expect(cx).toBeLessThan(540);
    expect(cy).toBeLessThan(960);
    expect(ex).toBeGreaterThan(540);
    expect(ey).toBeGreaterThan(cy);
    // the middle of the tall frame's safe area (clear of the platforms' buttons on the right)
    const safe = safeArea(1080, 1920);
    expect(Math.abs(mx - (safe.x + safe.w / 2))).toBeLessThan(2);
    expect(formatIssues(placed, reg, 'main')).toEqual([]);
  });

  it('moves keys, their curves and each axis apart, and leaves an expression as it is', () => {
    const d = film({
      keyed: { type: 'shape.rect', transform: { position: { $k: [{ t: 0, v: [760, 540], bend: { out: [100, 0] } }, { t: 1, v: [1160, 540] }] }, scale: { $k: [{ t: 0, v: [1, 1] }, { t: 1, v: [2, 2] }] } }, props: { size: [80, 80], fill: '#fff' } },
      split: { type: 'shape.rect', transform: { position: { $xy: [{ $k: [{ t: 0, v: 860 }, { t: 1, v: 1060 }] }, 540] } }, props: { size: [80, 80], fill: '#fff' } },
      expr: { type: 'shape.rect', transform: { position: { $expr: '[time * 10, 540]' } }, props: { size: [80, 80], fill: '#fff' } },
    });
    const c = formatComposition(d, reg, 'main', 1080, 1080);
    const k = (c.layers.keyed.transform!.position as { $k: { v: number[]; bend?: { out: number[] } }[] }).$k;
    const s = (c.layers.keyed.transform!.scale as { $k: { v: number[] }[] }).$k;
    const ratio = s[0].v[0];
    expect(ratio).toBeGreaterThan(0.4);
    expect(ratio).toBeLessThanOrEqual(1);
    expect(s[1].v[0]).toBeCloseTo(2 * ratio, 6);
    // the travel and its handle scaled alike
    expect(k[1].v[0] - k[0].v[0]).toBeCloseTo(400 * ratio, 4);
    expect(k[0].bend!.out[0]).toBeCloseTo(100 * ratio, 4);
    const xy = (c.layers.split.transform!.position as { $xy: [{ $k: { v: number }[] }, number] }).$xy;
    expect(xy[0].$k[1].v - xy[0].$k[0].v).toBeGreaterThan(0);
    expect(typeof xy[1]).toBe('number');
    expect(c.layers.expr.transform!.position).toEqual({ $expr: '[time * 10, 540]' });
  });

  it('keeps the person a picture shows in the frame when the project knows where they are', () => {
    const d = film({ pic: { type: 'image', transform: { position: [960, 540] }, props: { image: 'shot', size: [1920, 1080], fit: 'cover' } } });
    d.assets = { shot: { type: 'image', src: 'shot.jpg' }, 'subjects-shot': { type: 'json', src: 'shot-subjects.json' } } as never;
    // someone near the right edge of a landscape picture
    const subjects = { version: 1, kind: 'subjects', width: 1920, height: 1080, frames: [{ t: 0, boxes: [{ x: 0.82, y: 0.2, w: 0.12, h: 0.7, label: 'person', score: 0.9 }] }] };
    const data = (id: string) => (id === 'subjects-shot' ? subjects : undefined);
    const centred = applyOps(d, formatOps(d, reg, 'main', 1080, 1920).ops).doc;
    expect(formatIssues(centred, reg, 'main-9x16', data).map((x) => x.kind)).toEqual(['face-out']);
    const followed = applyOps(d, formatOps(d, reg, 'main', 1080, 1920, data).ops).doc;
    expect(formatIssues(followed, reg, 'main-9x16', data)).toEqual([]);
    // still covering the frame
    const p = followed.compositions['main-9x16'].layers.pic.transform!;
    const k = (p.scale as number[])[0], x = (p.position as number[])[0];
    expect(x - (1920 * k) / 2).toBeLessThanOrEqual(0);
    expect(x + (1920 * k) / 2).toBeGreaterThanOrEqual(1080);
  });

  it('names the new composition after the film and its proportions, beside it', () => {
    const d = film({ t: { type: 'text', transform: { position: [960, 540] }, props: { text: 'Hi', size: 80 } } });
    for (const s of FILM_SHAPES.filter((x) => x.id !== '16:9')) {
      const r = formatOps(d, reg, 'main', s.width, s.height);
      const one = applyOps(d, r.ops).doc;
      expect(one.compositions[r.compId].name).toBe(`Film · ${s.id}`);
      expect(validate(one, reg)).toEqual([]);
      expect(formatIssues(one, reg, r.compId)).toEqual([]);
    }
  });
});
