// plan N17.2: an isolated project's scene captured frame by frame and saved as pictures of the project, as the
// command line does, so its sandbox draws pictures; the scene's own parameters handed to each frame.
import { describe, expect, it, vi } from 'vitest';

const shots = vi.hoisted(() => ({ asked: [] as { folder: string; t: number; params: unknown }[], written: [] as string[] }));
vi.mock('../src/webscene-snapshot.ts', async (load) => ({
  ...(await load<typeof import('../src/webscene-snapshot.ts')>()),
  snapshotScene: async (_p: string, _d: unknown, ask: { folder: string; t: number; params: unknown }) => { shots.asked.push(ask); return { width: 8, height: 8, close() {} }; },
}));
vi.mock('../src/api.ts', async (load) => {
  const real = await load<typeof import('../src/api.ts')>();
  return { ...real, api: { ...real.api, readText: async () => ({ text: JSON.stringify({ entry: 'index.html', duration: 1 }), etag: 'e' }), writeAny: async (_id: string, path: string) => { shots.written.push(path); return { path, size: 1, etag: 'e', modified: '' }; } } };
});
import { newProject } from '@tramme/project';
import { builtinRegistry } from '@tramme/nodes';
import { withSceneFrames } from '../src/webexport.ts';

describe('an isolated project\'s web scene', () => {
  it('is captured to pictures of the project, one a frame, its layer listing them', async () => {
    vi.stubGlobal('OffscreenCanvas', class { width: number; height: number; constructor(w: number, h: number) { this.width = w; this.height = h; } getContext() { return { drawImage() {} }; } async convertToBlob() { return new Blob(['png']); } });
    const doc = newProject({ name: 'Scene', width: 64, height: 64, fps: 4, duration: 1 }).doc;
    doc.compositions.main.layers.scene = { type: 'webscene', props: { folder: 'scenes/main', frames: [], fps: 4, size: [64, 64] }, transform: {} } as never;
    doc.compositions.main.order = ['scene'];
    const next = await withSceneFrames('p1', doc, builtinRegistry());
    const frames = next.compositions.main.layers.scene.props!.frames as string[];
    expect(frames).toHaveLength(4);
    expect(shots.asked.map((a) => a.t)).toEqual([0, 0.25, 0.5, 0.75]);
    expect(shots.written).toEqual(['renders/webscene/editor-scene/frame_00001.png', 'renders/webscene/editor-scene/frame_00002.png', 'renders/webscene/editor-scene/frame_00003.png', 'renders/webscene/editor-scene/frame_00004.png']);
    expect(next.assets[frames[0]]).toEqual({ type: 'image', src: 'renders/webscene/editor-scene/frame_00001.png' });
    // the document handed in is left as it was
    expect(doc.compositions.main.layers.scene.props!.frames).toEqual([]);
    vi.unstubAllGlobals();
  });
});
