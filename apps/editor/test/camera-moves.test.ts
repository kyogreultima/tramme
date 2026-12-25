// plan F14.1: camera moves on a shot keep the frame covered at every frame, and move as they say
import { describe, expect, it } from 'vitest';
import { applyOps, evaluate, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { CAMERA_MOVES, cameraMoveOps, type CameraMove } from '../src/camera-moves.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();
/** a film with one video layer, of this size, drawn at this scale */
function film(W: number, H: number, size: [number, number], scale = 1): TrammeDoc {
  const d = newProject({ name: 'T', width: W, height: H, fps: 30, duration: 6 }).doc;
  d.assets.clip = { type: 'video', src: 'clip.mp4' } as never;
  return applyOps(d, [
    { op: 'add', path: '/compositions/main/layers/v', value: { type: 'video', in: 1, out: 5, transform: { position: [W / 2, H / 2], scale: [scale, scale] }, props: { video: 'clip', size, fit: 'cover' } } },
    { op: 'add', path: '/compositions/main/order/-', value: 'v' },
  ]).doc;
}
/** the frame's corners seen from the layer, inside its picture at this instant */
function covered(doc: TrammeDoc, t: number): boolean {
  const f = evaluate(doc, reg, t), L = f.layers.find((l) => l.id === 'v')!, c = doc.compositions.main, [w, h] = L.props.size as [number, number];
  const { position: [px, py], scale: [sx, sy], rotation } = L.transform, a = (-rotation * Math.PI) / 180;
  return [[0, 0], [c.width, 0], [0, c.height], [c.width, c.height]].every(([x, y]) => {
    const dx = x - px, dy = y - py, lx = (dx * Math.cos(a) - dy * Math.sin(a)) / sx, ly = (dx * Math.sin(a) + dy * Math.cos(a)) / sy;
    return Math.abs(lx) <= w / 2 + 0.5 && Math.abs(ly) <= h / 2 + 0.5;
  });
}
const at = (doc: TrammeDoc, t: number) => evaluate(doc, reg, t).layers.find((l) => l.id === 'v')!.transform;

describe('the camera moves', () => {
  it('keep the frame covered at every frame, on a wide frame and on a tall one', () => {
    for (const [W, H, size, scale] of [[1920, 1080, [1920, 1080], 1], [1080, 1920, [3413, 1920], 1], [1280, 720, [960, 540], 4 / 3]] as const) {
      for (const move of CAMERA_MOVES) {
        const d = film(W, H, [...size], scale), next = applyOps(d, cameraMoveOps(d, 'main', 'v', move, { at: 2 })).doc;
        const bad = Array.from({ length: 121 }, (_, i) => 1 + i / 30).filter((t) => t < 5 && !covered(next, t));
        expect(bad, `${move} on ${W}x${H}`).toEqual([]);
      }
    }
  });

  it('move as they say', () => {
    const d = film(1920, 1080, [1920, 1080]);
    const run = (move: CameraMove) => applyOps(d, cameraMoveOps(d, 'main', 'v', move, { at: 2 })).doc;
    const zin = run('slowZoomIn'), zout = run('slowZoomOut');
    expect(at(zin, 4.9).scale[0]).toBeGreaterThan(at(zin, 1.1).scale[0] + 0.05);
    expect(at(zout, 4.9).scale[0]).toBeLessThan(at(zout, 1.1).scale[0] - 0.05);
    const punch = run('impactZoom');
    expect(at(punch, 1.9).scale[0]).toBeCloseTo(1, 2);
    expect(at(punch, 2.1).scale[0]).toBeGreaterThan(1.2);
    const left = run('panLeft'), right = run('panRight'), up = run('panUp'), down = run('panDown');
    expect(at(left, 4.9).position[0]).toBeGreaterThan(at(left, 1.1).position[0] + 50);
    expect(at(right, 4.9).position[0]).toBeLessThan(at(right, 1.1).position[0] - 50);
    expect(at(up, 4.9).position[1]).toBeGreaterThan(at(up, 1.1).position[1] + 20);
    expect(at(down, 4.9).position[1]).toBeLessThan(at(down, 1.1).position[1] - 20);
    const hand = run('handheld'), path = Array.from({ length: 20 }, (_, i) => at(hand, 1 + i * 0.2).position[0]);
    expect(Math.max(...path) - Math.min(...path)).toBeGreaterThan(2);
  });

  it('refuse a layer that is not a video or a picture', () => {
    const d = applyOps(film(1920, 1080, [1920, 1080]), [{ op: 'add', path: '/compositions/main/layers/t', value: { type: 'text', props: { text: 'x' } } }]).doc;
    expect(() => cameraMoveOps(d, 'main', 't', 'slowZoomIn')).toThrow(/video or a picture/);
  });
});
