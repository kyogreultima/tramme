// The morph between two scenes (plan G9): the pairs by hand and by name, and the frame between the two.

import { describe, expect, it } from 'vitest';
import { morphFrame, morphLinks, morphPairs, type EvaluatedFrame, type EvaluatedLayer, type NodeType } from '../src/index.ts';

const node = { type: 'shape.rect', props: { size: { type: 'vec2', default: [10, 10] }, fill: { type: 'color', default: '#000000' }, text: { type: 'string', default: '' } } } as unknown as NodeType;
const layer = (id: string, props: Record<string, unknown>, at: [number, number], name?: string, type = 'shape.rect'): EvaluatedLayer => ({
  id, layer: { type, ...(name ? { name } : {}) } as never, node, props, effects: [], masks: [], children: [], clip: null,
  transform: { anchor: [0, 0], position: at, scale: [1, 1], rotation: 0, opacity: 1, depth: 0, rotationX: 0, rotationY: 0 },
});
const frame = (layers: EvaluatedLayer[], background: string): EvaluatedFrame => ({ compId: 'x', comp: {} as never, t: 0, frame: 0, background, motionBlur: { samples: 1, shutter: 0 }, camera: null, effects: [], layers });

describe('the morph between two scenes', () => {
  it('pairs layers by hand first, then by the same name', () => {
    expect(morphLinks('logo = mark, title=heading; x =')).toEqual([['logo', 'mark'], ['title', 'heading']]);
    const a = [layer('logo', {}, [0, 0]), layer('t1', {}, [0, 0], 'Title'), layer('alone', {}, [0, 0])];
    const b = [layer('mark', {}, [0, 0]), layer('t2', {}, [0, 0], 'title'), layer('other', {}, [0, 0])];
    expect(morphPairs(a, b, [['logo', 'mark']]).map(([x, y]) => `${x.id}>${y.id}`)).toEqual(['logo>mark', 't1>t2']);
  });

  it('is the first scene at 0, the second at 1, and carries a pair between them', () => {
    const a = frame([layer('box', { size: [100, 100], fill: '#FF0000', text: '' }, [10, 20]), layer('gone', { size: [5, 5], fill: '#000000', text: '' }, [0, 0])], '#000000');
    const b = frame([layer('box', { size: [200, 50], fill: '#0000FF', text: '' }, [110, 220]), layer('new', { size: [5, 5], fill: '#000000', text: '' }, [0, 0])], '#FFFFFF');
    const start = morphFrame(a, b, 0), end = morphFrame(a, b, 1), mid = morphFrame(a, b, 0.5);
    expect(start.layers.map((L) => L.id)).toEqual(['box', 'gone']);
    expect(start.layers[0].props.size).toEqual([100, 100]);
    expect(start.background?.toLowerCase()).toBe('#000000');
    expect(end.layers.map((L) => L.id)).toEqual(['box', 'new']);
    expect(end.layers[0].transform.position).toEqual([110, 220]);
    const box = mid.layers.find((L) => L.id === 'box')!;
    expect(box.transform.position).toEqual([60, 120]);
    expect(box.props.size).toEqual([150, 75]);
    // the ones without a pair at half their opacity
    expect(mid.layers.find((L) => L.id === 'gone')!.transform.opacity).toBe(0.5);
    expect(mid.layers.find((L) => L.id === 'new')!.transform.opacity).toBe(0.5);
  });

  it('dissolves what does not interpolate (a text) while it moves, two versions at one place', () => {
    const a = frame([layer('t', { size: [10, 10], fill: '#000000', text: 'Hello' }, [0, 0])], '#000000');
    const b = frame([layer('t', { size: [10, 10], fill: '#000000', text: 'World' }, [100, 0])], '#000000');
    const mid = morphFrame(a, b, 0.25);
    expect(mid.layers).toHaveLength(2);
    expect(mid.layers.map((L) => [L.props.text, L.transform.position[0], L.transform.opacity])).toEqual([['Hello', 25, 0.75], ['World', 25, 0.25]]);
    // two layers of one name in one frame are told apart
    expect(new Set(mid.layers.map((L) => L.id)).size).toBe(2);
  });
});
