import { describe, expect, it } from 'vitest';
import { cachePrefix, defaultModel, filesOf, HUB_PREFIX, isHubId, madeBy, MODEL_TASKS, MODELS, modelsFor, resolveModel } from '../src/models.ts';

it('lists CLAP as a downloadable model for sound meaning', () => {
  const model = defaultModel('sound-meaning');
  expect(model).toMatchObject({ source: 'Xenova/clap-htsat-unfused', licence: 'Apache-2.0', commercial: true });
  expect(cachePrefix(model)).toBe('https://huggingface.co/Xenova/clap-htsat-unfused/resolve/');
});

describe('the models of the editor', () => {
  it('have a default per task, the one each tool ran before the settings', () => {
    expect(MODEL_TASKS.map((t) => defaultModel(t).id)).toEqual(['u2net-human-seg', 'u2netp', 'yolos-tiny', 'depth-anything-v2-small', 'whisper-small', 'silero-vad', 'face-landmarker', 'lanczos-enlarge', 'block-motion', 'clap-htsat-unfused', 'pp-ocrv5-mobile-latin']);
    // the voice detector and the face landmarker could not be fetched where they were written: tried on a device first; its tool falls back on the energy of the sound
    for (const t of MODEL_TASKS) if (t !== 'vad' && t !== 'face' && t !== 'sound-meaning') expect(defaultModel(t).checked, t).toBe(true);
  });

  it('only offer defaults a commercial project may use', () => {
    for (const t of MODEL_TASKS) expect(defaultModel(t).commercial, t).toBe(true);
    // the others say when they may not
    expect(MODELS.find((m) => m.id === 'depth-anything-v2-base')?.commercial).toBe(false);
  });

  it('are known by a unique id, each with the adapter of its task', () => {
    expect(new Set(MODELS.map((m) => m.id)).size).toBe(MODELS.length);
    for (const m of modelsFor('cutout-any')) expect(m.adapter.kind).toBe('matte');
    for (const m of modelsFor('depth')) expect(m.adapter).toMatchObject({ kind: 'pipeline', pipeline: 'depth-estimation' });
  });

  it('enlarge with the built-in engine by default, a network a choice that downloads its graph and its weights', () => {
    expect(defaultModel('upscale')).toMatchObject({ id: 'lanczos-enlarge', adapter: { kind: 'engine' }, mb: 0 });
    expect(filesOf(defaultModel('upscale'))).toEqual([]);
    const net = modelsFor('upscale')[1];
    expect(net).toMatchObject({ id: 'realesr-general-x4v3', licence: 'BSD-3-Clause', commercial: true, adapter: { kind: 'esrgan', tile: 128 } });
    expect(filesOf(net)).toHaveLength(2);
    expect(filesOf(net)[0]).toMatch(/\/onnx\/model\.onnx$/);
    expect(filesOf(net)[1]).toMatch(/\/onnx\/model\.data$/);
    // its files are pinned to the revision that was tried
    for (const f of filesOf(net)) expect(f).toContain(net.revision);
  });

  it('read a choice: a known model, a model hub id for a pipeline task, the default otherwise', () => {
    expect(resolveModel('depth', 'depth-anything-small').id).toBe('depth-anything-small');
    expect(resolveModel('depth', undefined).id).toBe('depth-anything-v2-small');
    expect(resolveModel('depth', 'whisper-small').id).toBe('depth-anything-v2-small');
    const hub = resolveModel('detection', `${HUB_PREFIX}someone/detr-tiny`);
    expect(hub).toMatchObject({ source: 'someone/detr-tiny', commercial: null, checked: false, adapter: { pipeline: 'object-detection' } });
    // a matte needs its adapter: no hub id there
    expect(resolveModel('cutout-any', `${HUB_PREFIX}someone/matte`).id).toBe('u2netp');
    expect(resolveModel('detection', `${HUB_PREFIX}not an id`).id).toBe('yolos-tiny');
  });

  it('tell a model hub id', () => {
    expect(isHubId('Xenova/whisper-tiny')).toBe(true);
    expect(isHubId('onnx-community/depth-anything-v2-small')).toBe(true);
    expect(isHubId('whisper')).toBe(false);
    expect(isHubId('a/b/c')).toBe(false);
    expect(isHubId('https://x/y')).toBe(false);
  });

  it('name what made an asset, model and version', () => {
    expect(madeBy(defaultModel('cutout-person'))).toBe('u2net-human-seg@f5c523ea3d391bf2f366ba98a84b280b6bd23c61');
    expect(madeBy(defaultModel('depth'))).toBe('depth-anything-v2-small@main');
  });

  it('know where their files are kept in the cache', () => {
    expect(cachePrefix(defaultModel('cutout-any'))).toMatch(/^https:\/\/huggingface\.co\/BritishWerewolf\/U-2-Netp\/resolve\//);
    expect(cachePrefix(defaultModel('detection'))).toBe('https://huggingface.co/Xenova/yolos-tiny/resolve/');
  });

  it('read the words of a picture with two networks and the characters of the second, all three kept in the cache', () => {
    const m = defaultModel('text');
    expect(m).toMatchObject({ licence: 'Apache-2.0', commercial: true, adapter: { kind: 'text', long: 960 } });
    expect(filesOf(m)).toHaveLength(3);
    expect(filesOf(m).every((u) => /^https:\/\/huggingface\.co\/PaddlePaddle\/[\w-]+\/resolve\/[0-9a-f]{40}\//.test(u))).toBe(true);
  });
});
