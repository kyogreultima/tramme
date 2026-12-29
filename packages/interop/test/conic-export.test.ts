import { describe, expect, it } from 'vitest';
import { builtinRegistry } from '@tramme/nodes';
import { toLottie, toSvg } from '../src/index.ts';

const doc = (fill: unknown) => ({
  schema: 'tramme/1', meta: { title: 'd' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: 200, height: 200, fps: 10, duration: 1, order: ['s'], layers: { s: { type: 'shape.rect', transform: { position: [100, 100] }, props: { size: [200, 200], fill } } } } },
}) as any;

describe('a conic gradient exported (plan J9.1)', () => {
  const reg = builtinRegistry(), conic = { type: 'conic', center: [0, 0], angle: 0, stops: [[0, '#ff0000'], [0.5, '#0000ff'], [1, '#ff0000']] };
  it('is a pattern of wedges in an SVG, red straight up, blue straight down', () => {
    const svg = toSvg(doc(conic), reg, 0).svg;
    expect(svg).toMatch(/<pattern id="[^"]+" patternUnits="userSpaceOnUse"/);
    const wedges = [...svg.matchAll(/<path d="M0 0L[^"]+" fill="(#[0-9a-f]{6})"/gi)].map((m) => m[1].toLowerCase());
    expect(wedges).toHaveLength(180);
    expect(wedges[0]).toMatch(/^#f[0-9a-f]00[0-9a-f]{2}$/);
    expect(wedges[90]).toMatch(/^#0[0-9a-f]00f[0-9a-f]$/);
  });
  it('is a radial gradient in Lottie, with a warning', () => {
    const out = toLottie(doc(conic), reg);
    expect(JSON.stringify(out.lottie)).toMatch(/"ty":"gf"/);
    expect(out.warnings.join(' ')).toMatch(/conic/);
  });
});

describe('a mesh gradient exported (plan J9.2)', () => {
  const reg = builtinRegistry(), mesh = { type: 'mesh', box: [-100, -100, 200, 200], columns: 2, rows: 2, colors: ['#ff0000', '#00ff00', '#0000ff', '#ffffff'] };
  it('is a pattern of tiny squares in an SVG, red at the top left', () => {
    const svg = toSvg(doc(mesh), reg, 0).svg;
    const cells = [...svg.matchAll(/<rect x="[^"]+" y="[^"]+" width="[^"]+" height="[^"]+" fill="(#[0-9a-f]{6})"/gi)].map((m) => m[1].toLowerCase());
    expect(cells).toHaveLength(576);
    expect(cells[0]).toMatch(/^#f[0-9a-f]0/);
  });
  it('is a linear gradient in Lottie, with a warning', () => {
    const out = toLottie(doc(mesh), reg);
    expect(JSON.stringify(out.lottie)).toMatch(/"ty":"gf"/);
    expect(out.warnings.join(' ')).toMatch(/mesh/);
  });
});
