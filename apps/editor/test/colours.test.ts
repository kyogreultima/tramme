import { describe, expect, it } from 'vitest';
import type { TrammeDoc } from '@tramme/core';
import { colourUnder, contrastLevel, contrastOver, cssOf, fromOklch, hsvToRgb, rgbToHsv, toOklch } from '../src/colours.ts';

describe('colours as people choose them (plan J14.1)', () => {
  it('goes to hue, saturation and brightness and back', () => {
    expect(rgbToHsv(255, 0, 0)).toEqual([0, 1, 1]);
    expect(rgbToHsv(0, 128, 255).map((v) => +v.toFixed(3))).toEqual([209.882, 1, 1]);
    for (const c of [[12, 200, 99], [255, 255, 255], [0, 0, 0], [130, 20, 240]]) {
      const back = hsvToRgb(...rgbToHsv(c[0], c[1], c[2]));
      expect(back.map(Math.round)).toEqual(c);
    }
  });
  it('goes to OKLCH and back', () => {
    for (const c of ['#3366CC', '#FFAA00', '#808080']) expect(fromOklch(...toOklch(c))).toBe(c);
    expect(toOklch('#FFFFFF')[0]).toBeCloseTo(1, 3);
    expect(cssOf(255, 0, 0, 0.5)).toBe('rgba(255,0,0,0.5)');
  });
  it('grades a contrast, a see-through colour laid over what is under it', () => {
    expect(contrastLevel(contrastOver('#FFFFFF', '#000000'))).toBe('AAA');
    expect(contrastLevel(contrastOver('#777777', '#FFFFFF'))).toBe('large');
    expect(contrastOver('rgba(0,0,0,0)', '#FFFFFF')).toBeCloseTo(1, 5);
  });
  it('finds the colour under a layer: the nearest solid fill drawn before it that covers it, else the background', () => {
    const doc = { schema: 'tramme/1', meta: {}, tokens: { ink: { type: 'color', value: '#112233' } }, assets: {}, root: 'm', compositions: { m: { name: 'm', width: 100, height: 100, fps: 25, duration: 1, background: '#FAFAFA',
      order: ['bg', 'far', 'g'], layers: {
        bg: { type: 'shape.rect', props: { fill: '@ink' } },
        far: { type: 'shape.rect', props: { fill: '#FF0000' } },
        g: { type: 'group', children: ['card', 'title'] },
        card: { type: 'shape.rect', props: { fill: 'rgba(0,0,0,0.2)' } },
        title: { type: 'text', props: { color: '#FFFFFF' } },
      } } } } as unknown as TrammeDoc;
    const boxes: Record<string, { x: number; y: number; w: number; h: number }> = { bg: { x: 0, y: 0, w: 100, h: 100 }, far: { x: 80, y: 80, w: 10, h: 10 }, card: { x: 10, y: 10, w: 50, h: 50 }, title: { x: 20, y: 20, w: 20, h: 10 } };
    const resolve = (v: string) => (v === '@ink' ? '#112233' : v);
    expect(colourUnder(doc, 'm', 'title', (id) => boxes[id] ?? null, resolve)).toBe('#112233'); // the card lets it through, the red is elsewhere
    expect(colourUnder(doc, 'm', 'bg', (id) => boxes[id] ?? null, resolve)).toBe('#FAFAFA');
  });
});

describe('palettes (plan J14.2)', () => {
  it('lists the colours a project uses, the most used first', async () => {
    const { projectColours } = await import('../src/colours.ts');
    const doc = { compositions: { m: { background: '#000000', layers: {
      a: { type: 'shape.rect', props: { fill: '#ff0000', stroke: '#00FF00' } },
      b: { type: 'shape.rect', props: { fill: { type: 'linear', from: [0, 0], to: [1, 0], stops: [[0, '#FF0000'], [1, 'rgba(0,0,255,0.5)']] } } },
      c: { type: 'text', props: { color: { $k: [{ t: 0, v: '#ff0000' }, { t: 1, v: '#ffffff' }] }, text: 'red' } },
    } } }, tokens: { ink: { type: 'color', value: '#FFFFFF' }, gap: { type: 'number', value: 4 } } } as unknown as TrammeDoc;
    expect(projectColours(doc)).toEqual(['#FF0000', '#FFFFFF', '#000000', '#00FF00', 'rgba(0,0,255,0.5)']);
  });
  it('offers colours that go together, turning the hue in OKLCH', async () => {
    const { harmony, toOklch: lch } = await import('../src/colours.ts');
    const h = harmony('#3366CC', 'triadic');
    expect(h[0]).toBe('#3366CC');
    expect(h).toHaveLength(3);
    const hues = h.map((c) => lch(c)[2]);
    expect(((hues[1] - hues[0] + 360) % 360)).toBeCloseTo(120, -1);
    expect(lch(h[1])[0]).toBeCloseTo(lch(h[0])[0], 1); // the lightness kept
    expect(harmony('#3366CC', 'square')).toHaveLength(4);
  });
});

describe('one colour replaced everywhere (plan J14.3)', () => {
  it('changes properties, keys, gradients, effects, backgrounds and tokens, each keeping its own opacity', async () => {
    const { replaceColourOps, colourUses } = await import('../src/colours.ts');
    const { applyOps } = await import('@tramme/core');
    const doc = { schema: 'tramme/1', meta: {}, assets: {}, root: 'm', tokens: { brand: { type: 'color', value: '#ff0000' }, ink: { type: 'color', value: '#000000' } }, compositions: { m: { name: 'm', width: 10, height: 10, fps: 25, duration: 1, background: '#FF0000', order: ['a', 'b', 'c'], layers: {
      a: { type: 'shape.rect', props: { fill: '#FF0000', stroke: '@brand' }, effects: [{ id: 'e', type: 'fx.shadow', props: { color: 'rgba(255,0,0,0.5)' } }] },
      b: { type: 'shape.rect', props: { fill: { type: 'linear', from: [0, 0], to: [1, 0], stops: [[0, '#ff0000'], [1, '#00FF00']] } } },
      c: { type: 'text', props: { color: { $k: [{ t: 0, v: '#FF0000' }, { t: 1, v: '#0000FF' }] }, text: 'red #ff0000 stays words' } },
    } } } } as unknown as TrammeDoc;
    const ops = replaceColourOps(doc, '#FF0000', '#123456');
    const next = applyOps(doc, ops).doc as any, L = next.compositions.m.layers;
    expect(next.compositions.m.background).toBe('#123456');
    expect(L.a.props).toEqual({ fill: '#123456', stroke: '@brand' }); // the token reference follows its token
    expect(L.a.effects[0].props.color).toBe('rgba(18,52,86,0.5)');
    expect(L.b.props.fill.stops).toEqual([[0, '#123456'], [1, '#00FF00']]);
    expect(L.c.props.color.$k.map((k: any) => k.v)).toEqual(['#123456', '#0000FF']);
    expect(L.c.props.text).toBe('red #ff0000 stays words');
    expect(next.tokens.brand.value).toBe('#123456');
    expect(next.tokens.ink.value).toBe('#000000');
    expect(colourUses(doc, '#FF0000')).toBe(ops.length);
    expect(ops).toHaveLength(6);
  });
});
