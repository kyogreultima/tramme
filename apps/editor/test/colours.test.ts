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
