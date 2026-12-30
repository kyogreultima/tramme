// plan N17.1: a scene's media read the same way everywhere, and their sound added to the film as audio layers.
import { describe, expect, it } from 'vitest';
import type { TrammeDoc } from '@tramme/core';
import { addSceneSounds, scanSceneMedia } from '../src/index.ts';

const page = `<video src="clip.mp4" data-start="1.5"></video><audio src="../../assets/music.mp3"></audio><audio src="quiet.wav" muted></audio><video src="https://x.test/a.mp4"></video>`;

describe('a scene\'s media', () => {
  it('are its local files and the project\'s assets, from when they start', () => {
    expect(scanSceneMedia(page, 'scenes/intro')).toEqual([
      { index: 0, tag: 'video', path: 'scenes/intro/clip.mp4', start: 1.5, muted: false },
      { index: 1, tag: 'audio', path: 'assets/music.mp3', start: 0, muted: false },
      { index: 2, tag: 'audio', path: 'scenes/intro/quiet.wav', start: 0, muted: true },
    ]);
  });

  it('give the film their sound from where the scene layer starts, cut at its end, muted ones and silent ones left out', async () => {
    const doc = { schema: 'tramme/1', meta: { title: 's' }, tokens: {}, root: 'main', assets: {},
      compositions: { main: { name: 'main', width: 100, height: 100, fps: 25, duration: 10, background: null, order: ['scene'], layers: { scene: { type: 'webscene', in: 2, props: { folder: 'scenes/intro' } } } } } } as unknown as TrammeDoc;
    const probe = async (p: string) => (p.endsWith('clip.mp4') ? { audio: false, duration: 4 } : { audio: true, duration: 30 });
    expect(await addSceneSounds(doc, 'main', 'scene', 'k', 'scenes/intro', page, probe)).toBe(1);
    const c = doc.compositions.main;
    expect(c.order[0]).toBe('webscene-media-k-1-sound');
    expect(c.layers['webscene-media-k-1-sound']).toMatchObject({ type: 'audio', in: 2, out: 10, props: { audio: 'webscene-media-k-1' } });
    expect(doc.assets['webscene-media-k-1']).toEqual({ type: 'audio', src: 'assets/music.mp3' });
  });
});
