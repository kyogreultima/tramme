// A text turned into paths (plan I7): each letter's contours from its font, its holes as its other contours, and a
// path with several contours exported whole to SVG and Lottie.

import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pathBounds, validate } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { toLottie, toSvg } from '../src/index.ts';
import { onePath, textToPaths } from '../src/text-paths.ts';

const inter = new Uint8Array(fs.readFileSync(new URL('../../../examples/launch-film/assets/fonts/Inter.ttf', import.meta.url)));
const reg = builtinRegistry();

describe('a text as paths (plan I7)', () => {
  it('gives each letter its contours, a hole as one more, kerned along the line', () => {
    const letters = textToPaths(inter, [{ text: 'oA l', x: 0, y: 0 }], { size: 100 })!;
    expect(letters.map((x) => [x.text, x.contours.length])).toEqual([['o', 2], ['A', 2], ['l', 1]]);
    const boxes = letters.map((x) => pathBounds(onePath(x.contours)!)!);
    // in reading order, on the baseline, about a type size tall at most
    expect(boxes[0].x).toBeLessThan(boxes[1].x);
    expect(boxes[1].x).toBeLessThan(boxes[2].x);
    for (const b of boxes) { expect(b.y + b.h).toBeLessThan(2); expect(b.h).toBeLessThan(100); }
    // a second line at its own place
    const two = textToPaths(inter, [{ text: 'o', x: 0, y: 0 }, { text: 'o', x: 50, y: 120 }], { size: 100 })!;
    expect(pathBounds(onePath(two[1].contours)!)!.y).toBeGreaterThan(60);
    expect(textToPaths(new Uint8Array([1, 2, 3]), [{ text: 'o', x: 0, y: 0 }], { size: 10 })).toBeNull();
  });
  it('keeps every contour of a path, in the document, the SVG and the Lottie', () => {
    const o = onePath(textToPaths(inter, [{ text: 'o', x: 0, y: 0 }], { size: 100 })![0].contours)!;
    const doc = {
      schema: 'tramme/1', meta: { title: 'o' }, tokens: {}, assets: {}, root: 'main',
      compositions: { main: { name: 'main', width: 200, height: 200, fps: 30, duration: 1, order: ['o'], layers: { o: { type: 'shape.path', name: 'o', transform: { position: [100, 150] }, props: { path: o, fill: '#FFFFFF' } } } } },
    } as any;
    expect(validate(doc, reg)).toEqual([]);
    const svg = toSvg(doc, reg, 0).svg;
    expect((svg.match(/<path d="([^"]+)"/)![1].match(/M/g) ?? []).length).toBe(2);
    const layer = (toLottie(doc, reg).lottie as any).layers[0];
    expect(layer.shapes[0].it.filter((x: any) => x.ty === 'sh')).toHaveLength(2);
    // a broken contour is named
    const bad = structuredClone(doc); bad.compositions.main.layers.o.props.path.contours = [{ v: 'x' }];
    expect(validate(bad, reg).map((x) => x.message).join()).toMatch(/contours/);
  });
});
