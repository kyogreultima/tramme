import { describe, expect, it } from 'vitest';
import { applyOps, validate, type ToolContext, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();
const project = () => newProject({ name: 'Cuts', width: 1080, height: 1920, fps: 30, duration: 30 }).doc;
const ctxOf = (doc: TrammeDoc, transcript: unknown, time = 0): ToolContext =>
  ({ doc, compId: doc.root, time, selection: [], registry: reg, transcript: async () => transcript, writeFile: async (path: string) => path } as unknown as ToolContext);

/** run a tool of the vocabulary and apply its operations */
async function use(doc: TrammeDoc, transcript: unknown, name: string, input: Record<string, unknown>): Promise<TrammeDoc> {
  const out = (await reg.tool(name).tool.run(input, ctxOf(doc, transcript))) as { ops: never[] };
  return applyOps(doc, out.ops).doc;
}

describe('silences', () => {
  it('split a talking video into the spans where something is said', async () => {
    let doc = project();
    doc = { ...doc, assets: { ...doc.assets, talk: { type: 'video', src: 'assets/talk.mp4' } } };
    doc = applyOps(doc, [
      { op: 'add', path: '/compositions/main/layers/talk', value: { type: 'video', name: 'Talk', in: 0, out: 20, props: { video: 'talk', size: [1080, 1920], fit: 'cover', start: 5 } } },
      { op: 'add', path: '/compositions/main/layers/caption', value: { type: 'text', in: 2, out: 5, props: { text: 'Hello', size: 60 } } },
      { op: 'replace', path: '/compositions/main/order', value: ['talk', 'caption'] },
    ]).doc;
    // the layer shows the file 5 s to 25 s; words at 5-7, one 1.4 s hesitation, then words filling the tail to 25
    const transcript = { version: 1, duration: 25, words: [
      { w: 'So,', s: 5, e: 7 }, { w: 'well,', s: 8.4, e: 9 }, { w: 'here', s: 9, e: 10 }, { w: 'is', s: 10, e: 10.4 }, { w: 'the', s: 10.4, e: 10.7 }, { w: 'thing.', s: 10.7, e: 24 }, { w: 'More.', s: 24, e: 25 },
    ] };
    doc = await use(doc, transcript, 'silences', { video: 'talk', min: 0.5, keep: 0.12 });
    const c = doc.compositions.main;
    const spans = c.order.filter((id) => c.layers[id].props?.video === 'talk');
    expect(spans).toHaveLength(2);
    // the first span keeps the layer: it ends 0.12 s after the last word; the second picks the file up 0.12 s before the next one
    const [a, b] = spans;
    expect(c.layers[a].out).toBeCloseTo(2.12, 2);
    expect(c.layers[b].in as number).toBeCloseTo(c.layers[a].out as number, 2);
    expect((c.layers[b].props as { start: number }).start).toBeCloseTo(8.28, 2);
    // the caption after the cut is left alone
    expect(c.layers.caption.out).toBe(5);
    expect(validate(doc, reg)).toEqual([]);
  });

  it('cut only inside the part of the file the layer shows, the transcript running past it on both sides', async () => {
    let doc = project();
    doc = { ...doc, assets: { ...doc.assets, talk: { type: 'video', src: 'assets/talk.mp4' } } };
    doc = applyOps(doc, [
      { op: 'add', path: '/compositions/main/layers/talk', value: { type: 'video', in: 0, out: 10, props: { video: 'talk', size: [1080, 1920], start: 80 } } },
      { op: 'replace', path: '/compositions/main/order', value: ['talk'] },
    ]).doc;
    // the whole file transcribed: words long before 80 s and after 90 s, with gaps there too; inside, one 2 s gap at 84-86
    const transcript = { version: 1, duration: 200, words: [
      { w: 'early', s: 10, e: 11 }, { w: 'words', s: 30, e: 31 }, { w: 'before', s: 78, e: 80.5 },
      { w: 'inside', s: 80.5, e: 84 }, { w: 'again', s: 86, e: 90.5 }, { w: 'after', s: 120, e: 121 },
    ] };
    doc = await use(doc, transcript, 'silences', { video: 'talk', min: 0.5, keep: 0.12 });
    expect(validate(doc, reg)).toEqual([]);
    const c = doc.compositions.main, spans = c.order.filter((id) => c.layers[id].props?.video === 'talk');
    expect(spans).toHaveLength(2);
    for (const id of spans) expect((c.layers[id].out as number) > (c.layers[id].in ?? 0)).toBe(true);
    // the file from 80 s: the first span to the cut in the 84-86 gap, the second from it to 90 s
    expect((c.layers[spans[0]].props as { start: number }).start).toBe(80);
    // the 2 s gap loses all but 0.12 s on each side: 1.76 s shorter
    expect((c.layers[spans[1]].props as { start: number }).start).toBeCloseTo(85.88, 2);
    expect(c.layers[spans[1]].out as number).toBeCloseTo(10 - 1.76, 2);
  });

  it('cut the sound linked to the picture with it, each piece linked to its own', async () => {
    const doc = applyOps({ ...project(), assets: { talk: { type: 'video', src: 'assets/talk.mp4' } } } as TrammeDoc, [
      { op: 'add', path: '/compositions/main/layers/talk', value: { type: 'video', in: 1, out: 11, link: 'k1', props: { video: 'talk', size: [1080, 1920], start: 2, muted: true } } },
      // heard half a second before its picture (a J-cut), to the same end
      { op: 'add', path: '/compositions/main/layers/voice', value: { type: 'audio', in: 0.5, out: 11, link: 'k1', props: { audio: 'talk', start: 1.5 } } },
      { op: 'add', path: '/compositions/main/layers/music', value: { type: 'audio', in: 0, out: 20, props: { audio: 'talk' } } },
      { op: 'replace', path: '/compositions/main/order', value: ['talk', 'voice', 'music'] },
    ]).doc;
    const words = [{ w: 'one', s: 2, e: 4 }, { w: 'two', s: 6, e: 8 }, { w: 'three', s: 9.5, e: 12 }];
    const c = (await use(doc, { version: 1, duration: 12, words }, 'silences', { video: 'talk', min: 0.5, keep: 0 })).compositions.main;
    const of = (type: string) => c.order.filter((id) => c.layers[id].type === type && id !== 'music').map((id) => c.layers[id]);
    const pictures = of('video'), sounds = of('audio');
    expect(pictures).toHaveLength(3);
    expect(sounds).toHaveLength(3);
    // the moment of the file heard at each moment of the film is the one shown
    pictures.forEach((p, i) => {
      const s = sounds[i], at = (l: typeof p) => Number(l.props!.start) - (l.in ?? 0);
      expect(at(s)).toBeCloseTo(at(p), 3);
      expect(s.out).toBeCloseTo(p.out!, 3);
      expect(s.link).toBe(p.link);
    });
    expect(sounds.map((s) => s.in)).toEqual([0.5, pictures[1].in, pictures[2].in]);
    expect(new Set(pictures.map((p) => p.link)).size).toBe(3);
    // a sound that is not linked is left alone
    expect(c.layers.music).toEqual(doc.compositions.main.layers.music);
  });

  it('refuse what it cannot cut', async () => {
    await expect(use(project(), { version: 1, duration: 10, words: [{ w: 'one', s: 0, e: 1 }] }, 'silences', {})).rejects.toThrow(/no video/);
    let doc = project();
    doc = { ...doc, assets: { ...doc.assets, talk: { type: 'video', src: 'assets/talk.mp4' } } };
    doc = applyOps(doc, [
      { op: 'add', path: '/compositions/main/layers/talk', value: { type: 'video', in: 0, out: 6, props: { video: 'talk', size: [1080, 1920] } } },
      { op: 'replace', path: '/compositions/main/order', value: ['talk'] },
    ]).doc;
    await expect(use(doc, { version: 1, duration: 10, words: [{ w: 'one', s: 0, e: 1 }] }, 'silences', { video: 'talk' })).rejects.toThrow(/too few words/);
    const tight = { version: 1, duration: 10, words: [{ w: 'a', s: 0, e: 2 }, { w: 'b', s: 2.1, e: 4 }, { w: 'c', s: 4.2, e: 6 }] };
    await expect(use(doc, tight, 'silences', { video: 'talk' })).rejects.toThrow(/no silence worth cutting/);
  });
});

describe('a cut that keeps the rest in step', () => {
  /** a talking video at 1 s, its sound linked, a caption on its transcript, and a title after it */
  const talking = (extra: { tracks?: boolean } = {}) => applyOps({ ...project(), assets: { talk: { type: 'video', src: 'assets/talk.mp4' }, 'transcription-talk': { type: 'json', src: 'assets/transcripts/talk.json' } } } as TrammeDoc, [
    ...(extra.tracks ? [{ op: 'add' as const, path: '/compositions/main/tracks', value: [{ id: 'V1', kind: 'video', locked: true }, { id: 'A1', kind: 'audio' }] }] : []),
    { op: 'add', path: '/compositions/main/layers/talk', value: { type: 'video', in: 1, out: 11, link: 'k1', ...(extra.tracks ? { track: 'V1' } : {}), transform: { opacity: { $k: [{ t: 7, v: 0 }, { t: 8, v: 1 }] } }, props: { video: 'talk', size: [1080, 1920], start: 2, muted: true } } },
    { op: 'add', path: '/compositions/main/layers/voice', value: { type: 'audio', in: 1, out: 11, link: 'k1', ...(extra.tracks ? { track: 'A1' } : {}), props: { audio: 'talk', start: 2 } } },
    { op: 'add', path: '/compositions/main/layers/subs', value: { type: 'captions', in: 0, out: 30, props: { transcript: 'transcription-talk' } } },
    { op: 'add', path: '/compositions/main/layers/title', value: { type: 'text', in: 12, out: 15, props: { text: 'After', size: 60 } } },
    { op: 'replace', path: '/compositions/main/order', value: ['talk', 'voice', 'subs', 'title'] },
  ]).doc;
  // the file 2 s to 12 s is shown; words 2-4, 6-8 and 9.5-12: two gaps cut
  const words = [{ w: 'one', s: 2, e: 4 }, { w: 'two', s: 6, e: 8 }, { w: 'three', s: 9.5, e: 12 }];
  const cut = (doc: TrammeDoc, input: Record<string, unknown> = {}) => use(doc, { version: 1, duration: 12, words }, 'silences', { video: 'talk', min: 0.5, keep: 0, ...input });

  it('the captions read the transcript of the edit, from the start of the film', async () => {
    const c = (await cut(talking())).compositions.main;
    expect(c.layers.subs.props).toMatchObject({ transcript: 'transcription-talk-edit', start: 0 });
  });

  it('a keyframe of a piece moved earlier moves with it', async () => {
    const c = (await cut(talking())).compositions.main;
    // the opacity keys sat at 7 and 8 s: the file's 8 to 9 s, in the second piece (the file's 6 to 8 s), moved 2 s earlier
    const second = c.order.filter((id) => c.layers[id].type === 'video')[1];
    expect((c.layers[second].transform!.opacity as { $k: { t: number }[] }).$k.map((k) => k.t)).toEqual([5, 6]);
  });

  it('closes the gap after the piece when asked, and only then', async () => {
    expect((await cut(talking())).compositions.main.layers.title.in).toBe(12);
    expect((await cut(talking(), { close: true })).compositions.main.layers.title.in).toBeCloseTo(12 - 3.5, 3);
  });

  it('refuses a piece on a locked track', async () => {
    await expect(cut(talking({ tracks: true }))).rejects.toThrow(/locked track/);
  });
});

describe('the hesitations and the takes cut the sound too', () => {
  const withVoice = () => applyOps({ ...project(), assets: { talk: { type: 'video', src: 'assets/talk.mp4' } } } as TrammeDoc, [
    { op: 'add', path: '/compositions/main/layers/talk', value: { type: 'video', in: 0, out: 10, link: 'k1', props: { video: 'talk', start: 0, muted: true } } },
    { op: 'add', path: '/compositions/main/layers/voice', value: { type: 'audio', in: 0, out: 10, link: 'k1', props: { audio: 'talk', start: 0 } } },
    { op: 'replace', path: '/compositions/main/order', value: ['talk', 'voice'] },
  ]).doc;
  const inStep = (doc: TrammeDoc) => {
    const c = doc.compositions.main, of = (type: string) => c.order.filter((id) => c.layers[id].type === type).map((id) => c.layers[id]);
    const pictures = of('video'), sounds = of('audio');
    expect(sounds).toHaveLength(pictures.length);
    pictures.forEach((p, i) => {
      expect(sounds[i].in).toBeCloseTo(p.in!, 3);
      expect(sounds[i].out).toBeCloseTo(p.out!, 3);
      expect(sounds[i].props!.start).toBeCloseTo(Number(p.props!.start), 3);
      expect(sounds[i].link).toBe(p.link);
    });
    expect(validate(doc, reg)).toEqual([]);
    return pictures.length;
  };

  it('hesitations cut, then one put back: the sound follows both times, no piece left behind', async () => {
    const { layChain } = await import('../src/fillers.ts');
    let doc = withVoice();
    const ctx = () => ctxOf(doc, null);
    doc = applyOps(doc, layChain(ctx(), 'talk', [{ from: 0, to: 3 }, { from: 3.5, to: 6 }, { from: 6.4, to: 10 }]).ops as never).doc;
    expect(inStep(doc)).toBe(3);
    // the second cut put back: the chain laid again from its first layer, the others replaced
    const c = doc.compositions.main, chain = c.order.filter((id) => c.layers[id].type === 'video');
    doc = applyOps(doc, layChain(ctx(), chain[0], [{ from: 0, to: 3 }, { from: 3.5, to: 10 }], chain.slice(1)).ops as never).doc;
    expect(inStep(doc)).toBe(2);
  });

  it('takes chosen against a script: the sound follows', async () => {
    const { spliceLayer } = await import('../src/cuts.ts');
    let doc = withVoice();
    doc = applyOps(doc, spliceLayer(ctxOf(doc, null), 'talk', [{ from: 1, to: 4 }, { from: 6, to: 9 }]).ops as never).doc;
    expect(inStep(doc)).toBe(2);
  });
});
