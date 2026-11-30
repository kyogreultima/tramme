// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import type { TrammeDoc } from '@tramme/core';

const { shownMedia } = await import('../src/picture-reading.ts');

describe('the pictures the checks read', () => {
  it('are the images and videos a composition shows, not every asset kept', () => {
    const doc = {
      schema: 'tramme/1', meta: { title: 'x' }, tokens: {}, root: 'main',
      assets: { shot: { type: 'image', src: 'a.png' }, clip: { type: 'video', src: 'b.mp4' }, kept: { type: 'image', src: 'c.png' }, song: { type: 'audio', src: 'd.mp3' } },
      compositions: {
        main: { name: 'Main', width: 1920, height: 1080, fps: 30, duration: 4, order: ['a', 'b', 'c'], layers: {
          a: { type: 'image', props: { image: 'shot' } },
          b: { type: 'video', props: { video: 'clip' } },
          c: { type: 'audio', props: { audio: 'song' } },
        } },
      },
    } as unknown as TrammeDoc;
    expect(shownMedia(doc).sort()).toEqual(['clip', 'shot']);
  });
});
