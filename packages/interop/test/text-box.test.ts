// A text in a column cuts at the same places in the preview, the SVG and the Lottie (plan I1).

import { describe, expect, it } from 'vitest';
import { builtinRegistry, textLayout } from '@tramme/nodes';
import type { CodeDrawing } from '../src/code-drawing.ts';
import { toLottie, toSvg } from '../src/index.ts';

const reg = builtinRegistry();
// a measure every side shares: half an em per letter, the tracking after each letter
const px = (font: string) => Number(/([\d.]+)px/.exec(font)![1]);
const widthOf = (font: string, s: string, spacing = '0px') => [...s].length * (px(font) * 0.5 + parseFloat(spacing));
const code = { measure: (font: string, s: string, spacing?: string) => ({ width: widthOf(font, s, spacing) }) } as unknown as CodeDrawing;
const ctx = { font: '', letterSpacing: '0px', measureText(this: { font: string; letterSpacing: string }, s: string) { return { width: widthOf(this.font, s, this.letterSpacing) }; } } as unknown as CanvasRenderingContext2D;

const TEXT = 'Les mots de ce titre se coupent toujours aux mêmes endroits, quoi qu’il arrive !';
const doc = (props: Record<string, unknown>) => ({
  schema: 'tramme/1', meta: { title: 'box' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: 1000, height: 800, fps: 30, duration: 1, order: ['t'], layers: {
    t: { type: 'text', transform: { position: [100, 100] }, props: { text: TEXT, size: 40, tracking: 0.02, ...props } },
  } } },
}) as never;
const preview = (props: Record<string, unknown>) => {
  const p = { ...Object.fromEntries(Object.entries(reg.node('text').props).map(([k, d]) => [k, d.default])), text: TEXT, size: 40, tracking: 0.02, ...props } as never;
  ctx.font = `400 40.00px "sans-serif", sans-serif`; ctx.letterSpacing = `${0.02 * 40}px`;
  return textLayout(ctx, p);
};

describe('a column text in the exports', () => {
  for (const props of [{ width: 360 }, { width: 500, wrap: 'balance' }, { width: 300, fit: 'shrink', maxLines: 2, minSize: 10 }, { width: 400, justify: true, box: '#203040', padding: 12 }]) {
    it(`cuts where the preview does: ${JSON.stringify(props)}`, () => {
      const want = preview(props);
      expect(want.lines.length).toBeGreaterThan(1);
      const { svg } = toSvg(doc(props), reg, 0, { code });
      const lines = [...svg.matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map((m) => m[1]);
      // justified, the SVG sets each word of a spread line on its own: joined again, they are the lines
      if (props.justify) expect(lines.join(' ').replace(/\s+/g, ' ')).toBe(want.lines.map((l) => l.text).join(' ').replace(/&/g, '&amp;'));
      else expect(lines).toEqual(want.lines.map((l) => l.text));
      expect(svg).toContain(`font-size="${Math.round(want.size * 100) / 100}"`);
      if (props.box) expect(svg).toMatch(/<rect [^>]*fill="#203040"/);
      const lottie = toLottie(doc(props), reg, { code }).lottie as any;
      const t = lottie.layers.find((l: any) => l.ty === 5).t.d.k[0].s;
      expect(t.t.split('\r')).toEqual(want.lines.map((l) => l.text));
      expect(t.s).toBeCloseTo(want.size, 5);
    });
  }

  it('leaves a text without a width as it was', () => {
    const { svg } = toSvg(doc({}), reg, 0, { code });
    expect(svg).toContain(`>${TEXT.replace('’', '’')}</text>`);
  });
});

describe('outlines and lines in the exports (plan I2)', () => {
  it('draws an outline behind the letters, a second around it, and the lines as rectangles in the SVG', () => {
    const { svg } = toSvg(doc({ stroke: '#FF0000', strokeWidth: 5, stroke2: '#0000FF', stroke2Width: 3, underline: true, strike: true, highlight: '#FFFF00' }), reg, 0, { code });
    expect(svg).toMatch(/stroke="#ff0000" stroke-width="10" stroke-linejoin="round" paint-order="stroke"/i);
    expect(svg).toMatch(/stroke="#0000ff" stroke-width="16"/i);
    expect(svg.match(/<rect /g)!.length).toBe(3);
    expect(svg.toLowerCase()).toContain('fill="#ffff00"');
    // over the letters: at its own width, its paint after the fill
    const front = toSvg(doc({ stroke: '#FF0000', strokeWidth: 5, strokePosition: 'front' }), reg, 0, { code }).svg;
    expect(front).toMatch(/stroke-width="5" stroke-linejoin="round"/);
    expect(front).not.toContain('paint-order');
  });

  it('strokes the Lottie text and says what it leaves out', () => {
    const r = toLottie(doc({ stroke: '#FF0000', strokeWidth: 5, underline: true }), reg, { code });
    const t = (r.lottie as any).layers.find((l: any) => l.ty === 5).t.d.k[0].s;
    expect(t.sc).toEqual([1, 0, 0]);
    expect(t.sw).toBe(10);
    expect(t.of).toBe(false);
    expect(r.warnings.join(' ')).toMatch(/underline/);
  });
});

describe('runs in the exports (plan I3)', () => {
  const RUNS = [{ text: 'Les mots ' }, { text: 'en gras', style: { weight: 800, color: '#E5402A' } }, { text: ' et ' }, { text: '2', style: { size: 0.6, shift: 0.4 } }, { text: ' le reste du titre qui se coupe' }];
  it('sets each run in a tspan of its style, at the preview\'s places', () => {
    const props = { text: RUNS, width: 360 };
    const want = preview(props);
    const { svg } = toSvg(doc(props), reg, 0, { code });
    // the bold run's tspan: its weight and colour
    expect(svg).toMatch(/<tspan [^>]*font-weight="800"[^>]*fill="#e5402a"[^>]*>en<\/tspan>/i);
    // the raised one: smaller, above its line
    const two = /<tspan x="[\d.-]+" y="([\d.-]+)" font-size="24"[^>]*>2<\/tspan>/.exec(svg);
    expect(two).not.toBeNull();
    expect(Number(two![1])).toBeLessThan(want.lines.find((l) => /\b2\b/.test(l.text))!.y);
    // the words, in the preview's order and lines
    const words = [...svg.matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map((m) => m[1]).join(' ');
    expect(words).toBe(want.lines.map((l) => l.text).join(' ').split(/\s+/).join(' '));
    const r = toLottie(doc(props), reg, { code });
    expect(r.warnings.join(' ')).toMatch(/styles of its runs/);
    expect((r.lottie as any).layers.find((l: any) => l.ty === 5).t.d.k[0].s.t.split('\r')).toEqual(want.lines.map((l) => l.text));
  });
});
