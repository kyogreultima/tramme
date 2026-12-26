// Springs, steps and curves by points in the exports (plan L1.2): Lottie has no key for them, so the track is sampled
// frame by frame; the animated SVG samples the film, so they play as the preview plays them.
import { describe, expect, it } from 'vitest';
import { springFn, type TrammeDoc } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { toAnimatedSvg, toLottie } from '../src/index.ts';

const reg = builtinRegistry();
const square = { closed: true, v: [[0, 0], [10, 0], [10, 10], [0, 10]] };
const big = { closed: true, v: [[0, 0], [40, 0], [40, 40], [0, 40]] };
const doc: TrammeDoc = { schema: 'tramme/1', meta: { title: 'curves' }, root: 'm', tokens: { bouncy: { type: 'ease', value: { spring: { bounce: 0.5 } } } }, assets: {}, compositions: { m: { name: 'M', width: 400, height: 300, fps: 30, duration: 2, order: ['a', 'b', 'c'], layers: {
  a: { type: 'shape.rect', transform: { position: { $k: [{ t: 0, v: [0, 150], ease: { spring: { bounce: 0.5 } } }, { t: 1, v: [300, 150] }] } }, props: { size: [40, 20], fill: '#FF0000' } },
  b: { type: 'shape.rect', transform: { opacity: { $k: [{ t: 0, v: 0, ease: '@bouncy' }, { t: 1, v: 1 }] } }, props: { size: [40, 20], fill: '#00FF00' } },
  c: { type: 'shape.path', props: { path: { $k: [{ t: 0, v: square, ease: { steps: 2 } }, { t: 1, v: big }] }, fill: '#0000FF' } },
} } } } as unknown as TrammeDoc;

describe('springs, steps and points in the exports (plan L1.2)', () => {
  it('samples a spring into Lottie keys, frame by frame, at the spring\'s values', () => {
    const out = toLottie(doc, reg).lottie as any;
    const p = out.layers.find((l: any) => l.nm === 'a' || l.nm?.startsWith('a')).ks.p;
    expect(p.a).toBe(1);
    expect(p.k.length).toBeGreaterThan(5);
    // the overshoot is kept: some key goes past the end
    const xs = p.k.map((k: any) => k.s[0]);
    expect(Math.max(...xs)).toBeGreaterThan(300 + 1);
    // a key at frame 9: the spring's value there
    const at9 = p.k.find((k: any) => Math.abs(k.t - 9) < 0.01);
    if (at9) expect(at9.s[0]).toBeCloseTo(300 * springFn(0.5)(9 / 30), 0);
  });
  it('samples a curve named by a token the same way', () => {
    const out = toLottie(doc, reg).lottie as any;
    const o = out.layers.find((l: any) => l.nm?.startsWith('b')).ks.o;
    expect(o.a).toBe(1);
    expect(Math.max(...o.k.map((k: any) => k.s[0]))).toBeGreaterThan(100);
  });
  it('writes a key on every frame of a shape whose curve steps', () => {
    const out = toLottie(doc, reg).lottie as any;
    const shapes = JSON.stringify(out.layers.find((l: any) => l.nm?.startsWith('c')));
    const ks = JSON.parse(shapes).shapes.flatMap(function find(x: any): any[] { return x?.ty === 'sh' ? [x.ks] : (x?.it ?? []).flatMap(find); });
    expect(ks[0].a).toBe(1);
    expect(ks[0].k).toHaveLength(31);
  });
  it('plays them in the animated SVG as the preview does: the spring overshoots there too', () => {
    const moving = structuredClone(doc);
    const m = moving.compositions.m;
    m.order = ['a', 'b'];
    delete m.layers.c;
    const { svg } = toAnimatedSvg(moving, reg);
    const xs = [...svg.matchAll(/matrix\(([^)]+)\)/g)].map((x) => Number(x[1].split(/[ ,]+/)[4])).filter(Number.isFinite);
    expect(Math.max(...xs)).toBeGreaterThan(301);
  });
});
