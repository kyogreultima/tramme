import { describe, expect, it } from 'vitest';
import { audioClips, type TrammeDoc } from '../src/index.ts';

const doc = (props: Record<string, unknown>, extra: Record<string, unknown> = {}, comp: Record<string, unknown> = {}): TrammeDoc => ({
  version: 1, meta: { title: 't' }, root: 'main', assets: { s: { type: 'audio', src: 's.wav' } },
  compositions: { main: { name: 'main', width: 1000, height: 500, fps: 30, duration: 10, order: ['a', ...Object.keys(extra)], layers: { a: { type: 'audio', in: 0, out: 4, props: { audio: 's', ...props } }, ...extra }, ...comp } },
} as unknown as TrammeDoc);

describe('where a sound sits, and its room (plan M9)', () => {
  it('pans a clip, still or moving, with its track\'s pan added', () => {
    expect(audioClips(doc({ pan: -0.5 }), 'main')[0].pan).toBe(-0.5);
    const moving = audioClips(doc({ pan: { $k: [{ t: 0, v: -1 }, { t: 4, v: 1 }] } }), 'main')[0];
    expect(moving.pan).toBe(-1);
    expect(moving.panCurve?.at(-1)).toEqual([4, 1]);
    const onTrack = audioClips(doc({ pan: 0.3 }, {}, { kind: 'sequence', tracks: [{ id: 'A1', kind: 'audio', pan: 0.5 }] }), 'main');
    expect(onTrack[0].pan).toBeCloseTo(0.3, 6);
    const tracked = { ...doc({ pan: 0.3 }, {}, { kind: 'sequence', tracks: [{ id: 'A1', kind: 'audio', pan: 0.5 }] }) };
    tracked.compositions.main.layers.a.track = 'A1';
    expect(audioClips(tracked, 'main')[0].pan).toBeCloseTo(0.8, 6);
    expect(audioClips(doc({}), 'main')[0].pan).toBeUndefined();
  });

  it('follows a layer across the frame', () => {
    const car = { type: 'shape.rect', transform: { position: { $k: [{ t: 0, v: [0, 250] }, { t: 4, v: [1000, 250] }] } }, props: {} };
    const c = audioClips(doc({ panFollow: 'car' }, { car }), 'main')[0];
    expect(c.pan).toBe(-1);
    expect(c.panCurve?.find(([t]) => t === 2)?.[1]).toBeCloseTo(0, 6);
    expect(c.panCurve?.at(-1)?.[1]).toBeCloseTo(1, 6);
    const still = audioClips(doc({ panFollow: 'car' }, { car: { ...car, transform: { position: [750, 0] } } }), 'main')[0];
    expect(still.pan).toBeCloseTo(0.5, 6);
    expect(still.panCurve).toBeUndefined();
  });

  it('reads its width, its channels and the room of its reverb', () => {
    const c = audioClips(doc({ width: 0.4, channels: 'swap', space: 'hall' }), 'main')[0];
    expect(c).toMatchObject({ width: 0.4, channels: 'swap', space: 'hall' });
    const plain = audioClips(doc({ width: 1, channels: 'stereo', space: 'default' }), 'main')[0];
    expect(plain.width).toBeUndefined();
    expect(plain.channels).toBeUndefined();
    expect(plain.space).toBeUndefined();
    expect(audioClips(doc({ channels: 'weird', width: 9 }), 'main')[0]).toMatchObject({ width: 2 });
  });
});
