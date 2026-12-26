// Choosing layers in the picture (plan K5).
import { describe, expect, it } from 'vitest';
import { newProject } from '@tramme/project';
import { atLevel, enterGroup, marqueeHits, similarLayers, touches } from '../src/select-picture.ts';

const sq = (x: number, y: number, s = 100): [number, number][] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];

describe('choosing in the picture', () => {
  const items = [{ id: 'a', pts: sq(0, 0) }, { id: 'b', pts: sq(200, 0) }, { id: 'turned', pts: [[400, 50], [450, 0], [500, 50], [450, 100]] as [number, number][] }];
  it('holds whole left to right, touches right to left', () => {
    expect(marqueeHits(items, [-10, -10], [150, 150])).toEqual(['a']);
    expect(marqueeHits(items, [-10, -10], [250, 50])).toEqual([]);
    expect(marqueeHits(items, [250, 50], [-10, -10])).toEqual(['a', 'b']);
    // a turned layer whose corners stay outside but whose side crosses the rectangle
    expect(touches({ x: 470, y: 10, w: 60, h: 10 }, items[2].pts)).toBe(true);
    expect(marqueeHits(items, [5, 5], [6, 6])).toEqual([]);
  });
  it('chooses at the level of the group entered, and enters one by a double click', () => {
    const doc = newProject({ name: 'K5', width: 1280, height: 720, fps: 30, duration: 2 }).doc;
    const c = doc.compositions.main;
    Object.assign(c.layers, { outer: { type: 'group', children: ['inner', 'x'] }, inner: { type: 'group', children: ['leaf'] }, leaf: { type: 'shape.rect', props: {} }, x: { type: 'shape.rect', props: {} }, lone: { type: 'shape.rect', props: {} } } as never);
    c.order.push('outer', 'lone');
    expect(atLevel(c, 'leaf', null)).toEqual({ id: 'outer', left: false });
    expect(atLevel(c, 'leaf', 'outer')).toEqual({ id: 'inner', left: false });
    expect(atLevel(c, 'leaf', 'inner')).toEqual({ id: 'leaf', left: false });
    expect(atLevel(c, 'lone', 'outer')).toEqual({ id: 'lone', left: true });
    expect(enterGroup(c, 'leaf', null)).toEqual({ entered: 'outer', choose: 'inner' });
    expect(enterGroup(c, 'leaf', 'outer')).toEqual({ entered: 'inner', choose: 'leaf' });
    expect(enterGroup(c, 'lone', null)).toBeNull();
  });
  it('finds the layers of the same kind, colour or font', () => {
    const doc = newProject({ name: 'K5', width: 1280, height: 720, fps: 30, duration: 2 }).doc;
    const c = doc.compositions.main;
    Object.assign(c.layers, {
      r1: { type: 'shape.rect', props: { fill: '#FF0000' } }, r2: { type: 'shape.rect', props: { fill: '#00ff00' } },
      e: { type: 'shape.ellipse', props: { fill: '#ff0000' } }, t1: { type: 'text', props: { text: 'a', font: 'inter', color: '#00FF00' } },
      t2: { type: 'text', props: { text: 'b', font: 'inter' } }, hidden: { type: 'shape.rect', visible: false, props: {} },
    } as never);
    expect(similarLayers(doc, 'main', 'r1', 'type')).toEqual(['r1', 'r2']);
    expect(similarLayers(doc, 'main', 'r1', 'color')).toEqual(['r1', 'e']);
    expect(similarLayers(doc, 'main', 'r2', 'color')).toEqual(['r2', 't1']);
    expect(similarLayers(doc, 'main', 't1', 'font')).toEqual(['t1', 't2']);
  });
});
