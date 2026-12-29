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

describe('a pattern exported (plan J9.3)', () => {
  const reg = builtinRegistry();
  const withPic = (fill: unknown) => { const d = doc(fill); d.assets = { pic: { type: 'image', src: 'p.png' } }; return d; };
  const readAsset = (id: string) => (id === 'pic' ? { data: new Uint8Array([1, 2, 3]), mime: 'image/png', width: 40, height: 20 } : null);
  it('is a tile of its image in an SVG, at its scale and offset', () => {
    const svg = toSvg(withPic({ type: 'pattern', asset: 'pic', scale: 2, offset: [5, 6] }), reg, 0, { readAsset }).svg;
    expect(svg).toMatch(/<pattern id="[^"]+" patternUnits="userSpaceOnUse" x="5" y="6" width="80" height="40"><image href="data:image\/png;base64,AQID" x="0" y="0" width="80" height="40"/);
    const once = toSvg(withPic({ type: 'pattern', asset: 'pic', scale: 1, offset: [0, 0], repeat: 'none' }), reg, 0, { readAsset }).svg;
    expect(once).toMatch(/width="20040" height="20020"/);
  });
  it('is left out of Lottie, with a warning', () => {
    const out = toLottie(withPic({ type: 'pattern', asset: 'pic', scale: 1, offset: [0, 0] }), reg);
    expect(out.warnings.join(' ')).toMatch(/pattern/);
  });
});

describe('an image fill exported (plan J10)', () => {
  const reg = builtinRegistry();
  it('is the image framed in the layer\'s box in an SVG', () => {
    const d = doc({ type: 'image', asset: 'pic', fit: 'cover', focus: [0.5, 0.5] });
    d.assets = { pic: { type: 'image', src: 'p.png' } };
    const readAsset = (id: string) => (id === 'pic' ? { data: new Uint8Array([1, 2, 3]), mime: 'image/png', width: 100, height: 50 } : null);
    const svg = toSvg(d, reg, 0, { readAsset }).svg;
    // the 200 × 200 box covered by the 100 × 50 image: four times its size, its middle kept
    expect(svg).toMatch(/<image href="data:image\/png;base64,AQID" x="9900" y="10000" width="400" height="200"/);
  });
});

describe('blend modes exported (plan J11)', () => {
  const reg = builtinRegistry();
  const blended = (blend: string) => { const d = doc('#ff0000'); d.compositions.main.layers.s.blend = blend; return d; };
  it('writes the CSS ones in an SVG, warns for the others', () => {
    expect(toSvg(blended('difference'), reg, 0).svg).toMatch(/mix-blend-mode:difference/);
    const sub = toSvg(blended('subtract'), reg, 0);
    expect(sub.svg).not.toMatch(/mix-blend-mode/);
    expect(sub.warnings.join(' ')).toMatch(/subtract/);
  });
  it('writes Lottie\'s own codes, warns for the others', () => {
    expect((toLottie(blended('luminosity'), reg).lottie as any).layers[0].bm).toBe(15);
    const div = toLottie(blended('divide'), reg);
    expect((div.lottie as any).layers[0].bm).toBe(0);
    expect(div.warnings.join(' ')).toMatch(/divide/);
  });
});
