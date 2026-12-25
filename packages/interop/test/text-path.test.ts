// A text on a path in the SVG and the Lottie (plan I6): an SVG textPath on the same path, Lottie's own text on a
// path along a mask that draws nothing, its offset turned into Lottie's first margin.

import { describe, expect, it } from 'vitest';
import { circlePath, pathLength } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { toLottie, toSvg } from '../src/index.ts';

const reg = builtinRegistry();
const doc = (props: Record<string, unknown>) => ({
  schema: 'tramme/1', meta: { title: 'p' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: 640, height: 640, fps: 30, duration: 2, order: ['t'], layers: {
    t: { type: 'text', name: 'Ring', transform: { position: [320, 320] }, props: { text: 'AROUND', size: 40, color: '#FFFFFF', align: 'center', onPath: 'circle', pathRadius: 200, ...props } },
  } } },
}) as any;

describe('text on a path, exported (plan I6)', () => {
  it('is an SVG textPath on the circle, centred where the preview centres it', () => {
    const { svg } = toSvg(doc({}), reg, 0) as { svg: string };
    expect(svg).toMatch(/<textPath href="#[^"]+" startOffset="([\d.]+)" text-anchor="middle">AROUND<\/textPath>/);
    const at = Number(svg.match(/startOffset="([\d.]+)"/)![1]);
    expect(at).toBeCloseTo(pathLength(circlePath(200)) / 2, 0);
    expect(svg).toMatch(/<path id="[^"]+" d="M0,200C/);
    const fit = toSvg(doc({ pathFit: true }), reg, 0).svg;
    expect(fit).toMatch(/textLength="[\d.]+" lengthAdjust="spacing"/);
  });
  it('is Lottie\'s own text on a path, its offset as the first margin', () => {
    const r = toLottie(doc({ pathOffset: { $k: [{ t: 0, v: 0.5 }, { t: 1, v: 0.75 }] } }), reg);
    const layer = (r.lottie as any).layers.find((l: any) => l.ty === 5);
    expect(layer.hasMask).toBe(true);
    expect(layer.masksProperties[0].mode).toBe('n');
    expect(layer.masksProperties[0].pt.k.c).toBe(true);
    expect(layer.t.p.m).toBe(0);
    expect(layer.t.p.a.k).toBe(1);
    // centred: 0 at the middle, a quarter of the circle further at 0.75
    const keys = layer.t.p.f.k;
    expect(keys[0].s[0]).toBeCloseTo(0, 1);
    expect(keys.at(-1).s[0]).toBeCloseTo(pathLength(circlePath(200)) / 4, 0);
  });
});
