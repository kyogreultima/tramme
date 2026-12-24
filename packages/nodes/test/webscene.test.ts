import { describe, expect, it } from 'vitest';
import { FileLoading, NothingChosen } from '@tramme/core';
import { setWebSceneSource, setWebSceneState, webscene } from '../src/webscene.ts';

describe('web scene layer', () => {
  it('reports missing capture instead of drawing a blank layer', () => {
    const draw = webscene.render!.canvas2d!;
    const props = { folder: 'scenes/title', frames: [], fps: 30, size: [320, 180] as [number, number] };
    expect(() => draw({} as CanvasRenderingContext2D, props, { t: 0 } as never)).toThrow('web scene scenes/title has no captured frames');
  });
});

describe('web scene stand-in', () => {
  const props = { folder: 'scenes/title', frames: [], fps: 30, size: [320, 180] as [number, number] };
  const ctx = {} as CanvasRenderingContext2D;
  const draw = webscene.render!.canvas2d!;
  it('tells the editor\'s state: live is nothing, on its way is loading, a failure is the error; exports still fail', () => {
    let state: 'live' | 'loading' | Error = 'live';
    setWebSceneState(() => state);
    try {
      expect(() => draw(ctx, props, { t: 0 } as never)).not.toThrow();
      state = 'loading';
      expect(() => draw(ctx, props, { t: 0 } as never)).toThrow(FileLoading);
      state = new Error('scenes/title/scene.json is missing');
      expect(() => draw(ctx, props, { t: 0 } as never)).toThrow('web scene scenes/title: scenes/title/scene.json is missing');
    } finally { setWebSceneState(null); }
    expect(() => draw(ctx, props, { t: 0 } as never)).toThrow('has no captured frames');
  });

  it('asks for a folder when it has none, in the editor and out of it', () => {
    setWebSceneState(() => 'loading');
    try { expect(() => draw(ctx, { ...props, folder: '' }, { t: 0 } as never)).toThrow(NothingChosen); } finally { setWebSceneState(null); }
    expect(() => draw(ctx, { ...props, folder: '' }, { t: 0 } as never)).toThrow(NothingChosen);
  });
});

describe('web scene drawn from its own frame', () => {
  const props = { folder: 'scenes/title', frames: [], fps: 30, size: [320, 180] as [number, number], $params: { tone: 'warm' } };
  it("draws the picture the source gives, defers while it comes, fails with the scene's error, and falls back without a source", () => {
    const calls: unknown[][] = [];
    const ctx = { drawImage: (...args: unknown[]) => calls.push(args) } as unknown as CanvasRenderingContext2D;
    const draw = webscene.render!.canvas2d!;
    const picture = { width: 320 } as unknown as CanvasImageSource, wait = Promise.resolve(), deferred: unknown[] = [];
    const asked: unknown[] = [];
    let give: unknown = picture;
    setWebSceneSource((ask) => { asked.push(ask); return give as never; });
    try {
      draw(ctx, props, { t: 1.5 } as never);
      expect(asked).toEqual([{ folder: 'scenes/title', t: 1.5, size: [320, 180], params: { tone: 'warm' } }]);
      expect(calls).toEqual([[picture, -160, -90, 320, 180]]);
      give = wait;
      draw(ctx, props, { t: 1.5, defer: (p: unknown) => deferred.push(p) } as never);
      expect(deferred).toEqual([wait]);
      give = new Error('the page threw');
      expect(() => draw(ctx, props, { t: 1.5 } as never)).toThrow('web scene scenes/title: the page threw');
      give = null;
      expect(() => draw(ctx, props, { t: 1.5 } as never)).toThrow('has no captured frames');
    } finally { setWebSceneSource(null); }
  });

  it('draws the last picture while the new one comes, and is on its way before the first', () => {
    const calls: unknown[][] = [];
    const ctx = { drawImage: (...args: unknown[]) => calls.push(['drawImage', args[0]]) } as unknown as CanvasRenderingContext2D;
    const draw = webscene.render!.canvas2d!;
    const last = { width: 320 } as unknown as CanvasImageSource, wait = Promise.resolve(), deferred: unknown[] = [];
    let give: unknown = { last, wait };
    setWebSceneSource(() => give as never);
    setWebSceneState(() => 'loading');
    try {
      draw(ctx, props, { t: 2, defer: (p: unknown) => deferred.push(p) } as never);
      expect(calls).toEqual([['drawImage', last]]);
      give = { last: null, wait };
      expect(() => draw(ctx, props, { t: 2, defer: (p: unknown) => deferred.push(p) } as never)).toThrow(FileLoading);
      expect(calls).toHaveLength(1);
      expect(deferred).toEqual([wait, wait]);
    } finally { setWebSceneSource(null); setWebSceneState(null); }
  });
});
