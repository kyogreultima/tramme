import { describe, expect, it } from 'vitest';
import { builtinRegistry } from '@tramme/nodes';
import { toLottie, toSvg } from '../src/index.ts';

const doc = (type: string, props: Record<string, unknown>) => ({
  schema: 'tramme/1', meta: { title: 'd' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: 640, height: 360, fps: 10, duration: 1, order: ['s'], layers: { s: { type, transform: { position: [320, 180] }, props } } } },
}) as any;

describe('those shapes exported (plan J1.1)', () => {
  const reg = builtinRegistry();
  it('writes them as paths in an SVG, with their caps', () => {
    const svg = toSvg(doc('shape.arrow', {}), reg, 0).svg;
    expect(svg).toMatch(/<path d="M[^"]+M[^"]+"/);
    expect(svg).toMatch(/stroke-linecap="round"/);
    expect(toSvg(doc('shape.star', { fill: '#ff0000' }), reg, 0).svg).toMatch(/<path d="M[^"]+Z/);
  });
  it('writes them as native Lottie paths, held on each frame where they move', () => {
    const still = (toLottie(doc('shape.ring', {}), reg).lottie as any).layers[0];
    expect(still.ty).toBe(4);
    const it0 = still.shapes[0].it;
    expect(it0.filter((x: any) => x.ty === 'sh')).toHaveLength(2);
    expect(it0[0].ks.a).toBe(0);
    const moving = toLottie(doc('shape.polygon', { sides: { $k: [{ t: 0, v: 3 }, { t: 1, v: 8 }] } }), reg).lottie as any;
    const ks = moving.layers[0].shapes[0].it[0].ks;
    expect(ks.a).toBe(1);
    expect(ks.k.length).toBeGreaterThan(5);
    expect(ks.k[0].s[0].v).toHaveLength(3);
    expect(ks.k[ks.k.length - 1].s[0].v).toHaveLength(8);
  });
});

describe('corners exported (plan J2)', () => {
  const reg = builtinRegistry();
  it('writes a plain rectangle as before, and one with its own corners as a path', () => {
    expect(toSvg(doc('shape.rect', { size: [200, 100], radius: 20 }), reg, 0).svg).toMatch(/<rect [^>]*rx="20"/);
    const svg = toSvg(doc('shape.rect', { size: [200, 100], radius: 20, cornerStyle: 'smooth' }), reg, 0).svg;
    expect(svg).not.toMatch(/<rect x/);
    expect(svg).toMatch(/<path d="M100 -/);
    const plain = (toLottie(doc('shape.rect', { size: [200, 100], radius: 20 }), reg).lottie as any).layers[0].shapes[0].it[0];
    expect(plain.ty).toBe('rc');
    const cut = (toLottie(doc('shape.rect', { size: [200, 100], radius: 20, radiusTopLeft: 0, cornerStyle: 'bevel' }), reg).lottie as any).layers[0].shapes[0].it[0];
    expect(cut.ty).toBe('sh');
    expect(cut.ks.k.v).toHaveLength(7);
  });
  it('rounds a path\'s points in the SVG and with Lottie\'s own round corners', () => {
    const tri = { path: { v: [[0, -100], [100, 100], [-100, 100]], closed: true }, corner: 20 };
    expect(toSvg(doc('shape.path', tri), reg, 0).svg).toMatch(/<path d="M[^"]*C/);
    const it0 = (toLottie(doc('shape.path', tri), reg).lottie as any).layers[0].shapes[0].it;
    expect(it0.find((x: any) => x.ty === 'rd').r.k).toBe(20);
  });
});

describe('dashes and stroke position exported (plan J3.1)', () => {
  const reg = builtinRegistry();
  it('dashes in the SVG, spelled out when trimmed', () => {
    const svg = toSvg(doc('shape.ellipse', { fill: null, stroke: '#ffffff', strokeWidth: 4, dash: 12, dashGap: 6, dashOffset: 3 }), reg, 0).svg;
    expect(svg).toMatch(/stroke-dasharray="12 6" stroke-dashoffset="-3"/);
    const trimmed = toSvg(doc('shape.path', { path: { v: [[0, 0], [100, 0]], closed: false }, fill: null, stroke: '#ffffff', dash: 10, dashGap: 10, trimEnd: 0.5 }), reg, 0).svg;
    expect(trimmed).toMatch(/pathLength="1" stroke-dasharray="0.1 0.1 0.1 0.1 0.1 1.5"/);
  });
  it('cuts an inside stroke with a clip and an outside one with a mask', () => {
    const inside = toSvg(doc('shape.rect', { size: [200, 100], stroke: '#ff0000', strokeWidth: 10, strokeAlign: 'inside' }), reg, 0).svg;
    expect(inside).toMatch(/<clipPath id="[^"]+"><rect/);
    expect(inside).toMatch(/stroke-width="20"/);
    const outside = toSvg(doc('shape.star', { stroke: '#ff0000', strokeWidth: 10, strokeAlign: 'outside' }), reg, 0).svg;
    expect(outside).toMatch(/<mask id="[^"]+"[^>]*><rect[^>]*fill="#ffffff"\/><path/);
    // an open line has no inside: drawn on its outline
    expect(toSvg(doc('shape.line', { strokeAlign: 'inside' }), reg, 0).svg).not.toMatch(/clipPath/);
  });
  it('dashes in Lottie, and says a stroke inside is drawn on the outline', () => {
    const r = toLottie(doc('shape.rect', { size: [200, 100], stroke: '#ffffff', dash: 8, dashOffset: { $k: [{ t: 0, v: 0 }, { t: 1, v: 40 }] }, strokeAlign: 'inside' }), reg);
    const st = (r.lottie as any).layers[0].shapes[0].it.find((x: any) => x.ty === 'st');
    expect(st.d.map((x: any) => x.n)).toEqual(['d', 'g', 'o']);
    expect(st.d[2].v.a).toBe(1);
    expect(r.warnings.join(' ')).toMatch(/inside or outside/);
  });
});

describe('heads, second strokes and gradients along the stroke exported (plan J3.2)', () => {
  const reg = builtinRegistry();
  const path = { path: { v: [[-100, 0], [100, 0]], closed: false }, fill: null, stroke: '#ffffff', strokeWidth: 4 };
  it('draws a path\'s heads in the SVG and in Lottie', () => {
    expect(toSvg(doc('shape.path', { ...path, endHead: 'triangle' }), reg, 0).svg).toMatch(/<path d="M-100 0L100 0M100 0L76 14.4L76 -14.4L100 0Z"/);
    const it0 = (toLottie(doc('shape.path', { ...path, endHead: 'triangle' }), reg).lottie as any).layers[0].shapes[0].it;
    expect(it0.filter((x: any) => x.ty === 'sh')).toHaveLength(2);
  });
  it('puts a second stroke behind the shape', () => {
    const svg = toSvg(doc('shape.rect', { size: [100, 100], stroke: '#ff0000', strokeWidth: 4, stroke2: '#00ff00', stroke2Width: 6 }), reg, 0).svg;
    const second = svg.indexOf('stroke="#00ff00"'), first = svg.indexOf('stroke="#ff0000"');
    expect(second).toBeGreaterThan(0);
    expect(second).toBeLessThan(first);
    expect(svg).toMatch(/stroke="#00ff00" stroke-width="16"/);
    const it0 = (toLottie(doc('shape.rect', { size: [100, 100], stroke: '#ff0000', strokeWidth: 4, stroke2: '#00ff00', stroke2Width: 6 }), reg).lottie as any).layers[0].shapes[0].it;
    const strokes = it0.filter((x: any) => x.ty === 'st');
    expect(strokes).toHaveLength(2);
    expect(strokes[1].w.k).toBe(16);
  });
  it('writes a gradient along the stroke as pieces in the SVG, and says Lottie draws it across', () => {
    const grad = { ...path, stroke: { type: 'linear', from: [0, 0], to: [1, 0], stops: [[0, '#000000'], [1, '#ffffff']] }, strokeAlong: true };
    const svg = toSvg(doc('shape.path', grad), reg, 0).svg;
    expect((svg.match(/<path d="M[^"]*L[^"]*" stroke="/g) ?? []).length).toBeGreaterThan(20);
    expect(toLottie(doc('shape.path', grad), reg).warnings.join(' ')).toMatch(/along the stroke/);
  });
});

describe('strokes of changing width and kept thickness exported (plan J3.3)', () => {
  const reg = builtinRegistry();
  const path = { path: { v: [[-100, 0], [100, 0]], closed: false }, fill: null, stroke: '#ffffff', strokeWidth: 10, widthProfile: 'end' };
  it('fills the stroke\'s shape in the SVG and in Lottie', () => {
    const svg = toSvg(doc('shape.path', path), reg, 0).svg;
    expect(svg).toMatch(/<path d="M-100 5L[^"]*Z" fill="#ffffff"\/>/);
    const shapes = (toLottie(doc('shape.path', path), reg).lottie as any).layers[0].shapes;
    expect(shapes[0].it.map((x: any) => x.ty)).toEqual(['sh', 'fl', 'tr']);
    expect(shapes[1].it.some((x: any) => x.ty === 'st')).toBe(false);
  });
  it('keeps a stroke\'s thickness in the SVG', () => {
    expect(toSvg(doc('shape.rect', { size: [100, 100], stroke: '#ffffff', strokeFixed: true }), reg, 0).svg).toMatch(/vector-effect="non-scaling-stroke"/);
  });
});

describe('a boolean group exported (plan J4)', () => {
  const reg = builtinRegistry();
  const d = () => {
    const x = doc('shape.boolean', { op: 'union', fill: '#ff0000' });
    x.compositions.main.layers.s.children = ['a', 'b'];
    x.compositions.main.layers.a = { type: 'shape.rect', transform: { position: [0, 0] }, props: { size: [100, 100], fill: '#00ff00' } };
    x.compositions.main.layers.b = { type: 'shape.ellipse', transform: { position: [60, 0] }, props: { size: [100, 100], fill: '#0000ff' } };
    return x;
  };
  it('writes the combined shape alone, not the shapes it combines', () => {
    const svg = toSvg(d(), reg, 0).svg;
    expect(svg).toMatch(/fill="#ff0000"/);
    expect(svg).not.toMatch(/#00ff00|#0000ff/);
    const lot = toLottie(d(), reg).lottie as any;
    expect(lot.layers).toHaveLength(1);
    expect(lot.layers[0].shapes[0].it[0].ty).toBe('sh');
  });
});

describe('path modifiers exported (plan J6)', () => {
  const reg = builtinRegistry();
  const modded = (effects: unknown[]) => { const d = doc('shape.rect', { size: [100, 100], fill: '#ff0000' }); d.compositions.main.layers.s.effects = effects; return d; };
  it('writes the shape as its changed outline in an SVG', () => {
    const svg = toSvg(modded([{ id: 'c', type: 'path.cut', props: { angle: 0, position: 0 } }]), reg, 0).svg;
    expect(svg).not.toMatch(/<rect x/);
    expect(svg).toMatch(/<path d="M[^"]*Z"[^>]*fill="#ff0000"/);
    expect(svg).not.toMatch(/-50 -50/);
  });
  it('writes it as a Lottie path held on each frame, without a warning for the modifier', () => {
    const out = toLottie(modded([{ id: 'w', type: 'path.wave', props: { phase: { $k: [{ t: 0, v: 0 }, { t: 1, v: 360 }] } } }]), reg);
    const ks = (out.lottie as any).layers[0].shapes[0].it[0].ks;
    expect(ks.a).toBe(1);
    expect(ks.k.length).toBeGreaterThan(5);
    expect(out.warnings.join(' ')).not.toMatch(/path\.wave/);
  });
});

describe('one shape into another exported (plan J8)', () => {
  const reg = builtinRegistry();
  it('gives a Lottie key the pair made alike, its end with it', () => {
    const tri = { v: [[0, -50], [50, 40], [-50, 40]], closed: true }, sq = { v: [[50, 50], [-50, 50], [-50, -50], [50, -50]], closed: true };
    const ks = (toLottie(doc('shape.path', { path: { $k: [{ t: 0, v: tri }, { t: 1, v: sq }] }, fill: '#ff0000' }), reg).lottie as any).layers[0].shapes[0].it[0].ks;
    expect(ks.a).toBe(1);
    expect(ks.k[0].s[0].v).toHaveLength(4);
    expect(ks.k[0].e[0].v).toHaveLength(4);
  });
});
