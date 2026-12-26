import { describe, expect, it } from 'vitest';
import { applyOps, Evaluator, linkEnds, pointBox } from '../src/index.ts';
import { builtinRegistry } from '@tramme/nodes';
// the diagrams' pack lays its free links by the same rule
import { routeEdge } from '../../../plugins/diagram.js';

describe('the ends of a link between two boxes (plan J1.3)', () => {
  it('leaves and arrives by the sides facing each other, as the diagrams do', () => {
    const a = { x: 0, y: 0, w: 100, h: 60 }, b = { x: 300, y: 20, w: 100, h: 60 }, c = { x: 10, y: 300, w: 80, h: 40 };
    expect(linkEnds(a, b)).toEqual([[100, 30], [300, 50]]);
    expect(linkEnds(a, c)).toEqual([[50, 60], [50, 300]]);
    expect(linkEnds(b, a)).toEqual([[300, 50], [100, 30]]);
    for (const [p, q] of [[a, b], [a, c], [c, b], [b, c]]) {
      const r = routeEdge({ id: 'p', ...p }, { id: 'q', ...q }, 'free', 'line');
      expect(linkEnds(p, q)).toEqual([[r.pts[0].x, r.pts[0].y], [r.pts[r.pts.length - 1].x, r.pts[r.pts.length - 1].y]]);
    }
  });
  it('keeps a gap at each end, and takes a point as a box of no size', () => {
    const [p, q] = linkEnds({ x: 0, y: 0, w: 100, h: 60 }, pointBox([400, 30]), 10);
    expect(p).toEqual([110, 30]);
    expect(q).toEqual([390, 30]);
  });
});

describe('an arrow held to two layers (plan J1.3)', () => {
  const reg = builtinRegistry();
  const doc = () => ({
    schema: 'tramme/1', meta: { title: 'd' }, tokens: {}, assets: {}, root: 'main',
    compositions: { main: { name: 'main', width: 1280, height: 720, fps: 30, duration: 2, order: ['a', 'b', 'arrow'], layers: {
      a: { type: 'shape.rect', transform: { position: [200, 360] }, props: { size: [200, 100] } },
      b: { type: 'shape.rect', transform: { position: { $k: [{ t: 0, v: [1000, 360] }, { t: 2, v: [1000, 100] }] } }, props: { size: [200, 100] } },
      arrow: { type: 'shape.arrow', transform: { position: [640, 360] }, props: { startLayer: 'a', endLayer: 'b', gap: 0 } },
    } } },
  }) as any;
  it('follows them as they move, in its own space', () => {
    const ev = new Evaluator(doc(), reg);
    const at0 = ev.layerAt('arrow', 0).props;
    expect(at0.start).toEqual([300 - 640, 0]);
    expect(at0.end).toEqual([900 - 640, 0]);
    const at2 = ev.layerAt('arrow', 2).props;
    // b went up: the link stays across, b reached by its left side
    expect(at2.end).toEqual([900 - 640, 100 - 360]);
  });
  it('keeps its own ends when the layers are gone or not set', () => {
    const d = doc();
    const { doc: gone } = applyOps(d, [{ op: 'remove', path: '/compositions/main/layers/b' }, { op: 'remove', path: '/compositions/main/order/1' }]);
    const p = new Evaluator(gone, reg).layerAt('arrow', 0).props;
    expect(p.end).toEqual([150, 0]);
    expect((p.start as number[])[0]).toBeCloseTo(300 - 640, 3);
  });
});
