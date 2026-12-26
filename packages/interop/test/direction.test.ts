import { describe, expect, it } from 'vitest';
import { builtinRegistry } from '@tramme/nodes';
import { toLottie, toSvg } from '../src/index.ts';

const reg = builtinRegistry();
const doc = (props: Record<string, unknown>, lang?: string) => ({
  schema: 'tramme/1', meta: { title: 'd', ...(lang ? { lang } : {}) }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: 640, height: 360, fps: 30, duration: 1, order: ['t'], layers: { t: { type: 'text', transform: { position: [320, 180] }, props: { size: 40, ...props } } } } },
}) as any;

describe('a text written from the right, exported (plan I11)', () => {
  it('aligns its start to the right, its direction said', () => {
    const svg = toSvg(doc({ text: 'مرحبا بكم', align: 'start' }), reg, 0).svg;
    expect(svg).toMatch(/text-anchor="end"/);
    expect(svg).toMatch(/direction="rtl"/);
    expect(toSvg(doc({ text: 'Hello', align: 'start' }), reg, 0).svg).toMatch(/text-anchor="start"/);
    // a project in Hebrew: a text of figures runs from the right too
    expect(toSvg(doc({ text: '2024', align: 'end' }, 'he'), reg, 0).svg).toMatch(/text-anchor="start"/);
    const j = (toLottie(doc({ text: 'مرحبا', align: 'start' }), reg).lottie as any).layers[0].t.d.k[0].s.j;
    expect(j).toBe(1);
  });
});

describe('the number layer exported (plan I12)', () => {
  it('is drawn by its code in an SVG, as the counter is', () => {
    const d = doc({});
    d.compositions.main.layers.t = { type: 'text.number', transform: { position: [320, 180] }, props: { from: '0', to: '42', style: 'flap' } };
    const r = toSvg(d, reg, 0);
    expect(r.svg).not.toMatch(/<text[^>]*>42</);
    expect(r.svg).toMatch(/<image|<path|<g/);
  });
});

describe('a list exported (plan I14)', () => {
  it('writes its marks in the margin of the SVG, and in the lines of the Lottie', () => {
    const d = doc({ text: 'One\nTwo', list: 'numbered', align: 'left' });
    const svg = toSvg(d, reg, 0).svg;
    expect(svg).toMatch(/text-anchor="end"><tspan[^>]*>1\.<\/tspan><tspan[^>]*>2\.<\/tspan>/);
    const r = toLottie(d, reg);
    expect((r.lottie as any).layers[0].t.d.k[0].s.t).toBe('1.\u2002One\r2.\u2002Two');
    expect(r.warnings.join(' ')).toMatch(/list's marks/);
  });
});

describe('columns and tab stops exported (plan I14)', () => {
  it('places each cell and each column where the preview does', () => {
    const svg = toSvg(doc({ text: 'Tea\t2,50', tabSize: 8 }), reg, 0).svg;
    expect(svg).toMatch(/<tspan x="0"[^>]*>Tea<\/tspan><tspan x="320"[^>]*>2,50<\/tspan>/);
    const r = toLottie(doc({ text: 'a\nb\nc\nd', width: 400, columns: 2 }), reg);
    expect(r.warnings.join(' ')).toMatch(/columns one under the other/);
  });
});

describe('a drop cap exported (plan I14)', () => {
  it('sets its letter at its size in the SVG, and back in its line in the Lottie', () => {
    const d = doc({ text: 'Once upon a time there was a town', width: 300, dropCap: 3 });
    expect(toSvg(d, reg, 0).svg).toMatch(/font-size="[0-9.]+"[^>]*><tspan x="0" y="[0-9.]+">O<\/tspan>/);
    const r = toLottie(d, reg);
    expect((r.lottie as any).layers[0].t.d.k[0].s.t.startsWith('Once')).toBe(true);
    expect(r.warnings.join(' ')).toMatch(/drop cap/);
  });
});
