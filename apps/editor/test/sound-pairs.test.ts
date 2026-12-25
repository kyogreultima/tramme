// plan F13.2: the sound of each animation and transition, and the moment it lands on
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyOps, MOTION_ENTRANCES, motionSettings } from '@tramme/core';
import { newProject } from '@tramme/project';
import { MOTION_SOUNDS, motionSoundTimes, TRANSITION_SOUNDS } from '../src/sound-pairs.ts';
import { SOUND_PRESETS } from '../src/sound-presets.ts';
import { TRANSITION_KINDS } from '../src/transitions.ts';

const catalog = (JSON.parse(readFileSync(new URL('../../../sounds/catalog.json', import.meta.url), 'utf8')) as { sounds: { id: string }[] }).sounds;
const known = new Set([...catalog.map((s) => s.id), ...SOUND_PRESETS.map((s) => s.id)]);

describe('the sounds that go with animations and transitions', () => {
  it('name a sound of the library for every entrance and every transition', () => {
    for (const k of MOTION_ENTRANCES) expect(known.has(MOTION_SOUNDS[k].sound), k).toBe(true);
    for (const k of TRANSITION_KINDS) expect(known.has(TRANSITION_SOUNDS[k]), k).toBe(true);
  });

  it('land in the middle of a pass, on the landing of a hit, at the start of a click; staggered like the layers', () => {
    const base = newProject({ name: 'T', width: 1280, height: 720, fps: 30, duration: 10 }).doc;
    const doc = applyOps(base, [
      { op: 'add', path: '/compositions/main/layers/a', value: { type: 'shape.rect', in: 1, out: 6, props: { size: [100, 100] } } },
      { op: 'add', path: '/compositions/main/layers/b', value: { type: 'shape.rect', in: 1, out: 6, props: { size: [100, 100] } } },
      { op: 'add', path: '/compositions/main/order/-', value: 'a' }, { op: 'add', path: '/compositions/main/order/-', value: 'b' },
    ]).doc;
    const s = motionSettings('slide');
    expect(motionSoundTimes(doc, 'main', ['a'], 'in', 'slide')).toEqual({ sound: MOTION_SOUNDS.slide.sound, times: [+(1 + s.delay + s.duration / 2).toFixed(3)] });
    const slam = motionSettings('slam');
    expect(motionSoundTimes(doc, 'main', ['a'], 'in', 'slam')!.times).toEqual([+(1 + slam.delay + slam.duration).toFixed(3)]);
    expect(motionSoundTimes(doc, 'main', ['a'], 'out', 'slam')!.times).toEqual([+(6 - slam.delay - slam.duration).toFixed(3)]);
    expect(motionSoundTimes(doc, 'main', ['a'], 'in', 'typewriter')!.times).toEqual([+(1 + motionSettings('typewriter').delay).toFixed(3)]);
    const two = motionSoundTimes(doc, 'main', ['a', 'b'], 'in', 'slam')!.times;
    expect(two).toHaveLength(2);
    expect(two[1] - two[0]).toBeCloseTo(0.08, 3);
    expect(motionSoundTimes(doc, 'main', ['a'], 'loop', 'float')).toBeNull();
  });
});
