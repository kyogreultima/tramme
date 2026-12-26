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
