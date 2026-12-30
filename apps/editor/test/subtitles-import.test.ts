// plan N10: a subtitle file made elsewhere becomes a video's transcript, shown by a captions layer dressed as the file says.
import { describe, expect, it } from 'vitest';
import { applyOps, transcriptIdOf, validate, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { styledCaptions, subtitleOps, subtitleTarget } from '../src/subtitles-import.ts';
import { editorRegistry } from '../src/vocabulary.ts';

function film(): TrammeDoc {
  const doc = newProject({ name: 'S', width: 1920, height: 1080, fps: 25, duration: 10 }).doc;
  doc.assets.clip = { type: 'video', src: 'assets/clip.mp4' } as never;
  doc.assets.broll = { type: 'video', src: 'assets/broll.mp4' } as never;
  const c = doc.compositions[doc.root];
  c.layers = { a: { type: 'video', name: 'Interview', in: 1, out: 9, props: { video: 'clip', start: 2 } }, b: { type: 'video', props: { video: 'broll' } }, title: { type: 'text', props: { text: 'Hi' } } };
  c.order = ['a', 'b', 'title'];
  return doc;
}

describe('subtitles brought in', () => {
  it('go with the video dropped on, the one chosen, or the only one', () => {
    const c = film().compositions.main;
    expect(subtitleTarget(c, [], 'b')).toBe('b');
    expect(subtitleTarget(c, ['title', 'a'])).toBe('a');
    expect(subtitleTarget(c, [])).toBeNull();
    delete c.layers.b; c.order = ['a', 'title'];
    expect(subtitleTarget(c, [])).toBe('a');
  });

  it('become the transcript of the video, shown by a captions layer from its own start', async () => {
    const doc = film(), written: string[] = [];
    const srt = '1\n00:00:02,000 --> 00:00:03,000\nHello world\n\n2\n00:00:04,000 --> 00:00:05,000\nAgain\n';
    const { ops, cues } = await subtitleOps(doc, 'main', 'a', { name: 'talk.srt', text: srt }, async (path) => { written.push(path); return path; });
    expect(cues).toBe(2);
    const out = applyOps(doc, ops).doc, id = transcriptIdOf('clip');
    expect(validate(out, editorRegistry())).toEqual([]);
    expect(out.assets[id]).toMatchObject({ type: 'json', src: written[0] });
    const cap = Object.values(out.compositions.main.layers).find((l) => l.type === 'captions')!;
    expect(cap).toMatchObject({ in: 1, out: 9, props: { transcript: id, start: 2 } });
    // brought in again: the transcript replaced, no second captions layer
    const again = await subtitleOps(out, 'main', 'a', { name: 'talk.srt', text: srt }, async (p) => p);
    expect(applyOps(out, again.ops).doc.compositions.main.order.filter((x) => out.compositions.main.layers[x]?.type === 'captions')).toHaveLength(1);
  });

  it('dress the captions as an ASS file says', () => {
    const c = film().compositions.main;
    const r = styledCaptions({ size: 60, box: 'rgba(0,0,0,0.6)' }, { size: 64, color: '#00FFFF', outline: '#000000', outlineWidth: 3, align: 2, marginV: 40, frame: [1280, 720] }, c);
    expect(r.props).toMatchObject({ size: 96, color: '#00FFFF', stroke: '#000000', strokeWidth: 5 });
    expect(r.props.box).toBeUndefined();
    expect(r.y).toBe(1080 - 60 - 48);
  });

  it('say when the file holds nothing to read', async () => {
    await expect(subtitleOps(film(), 'main', 'a', { name: 'x.srt', text: 'nothing here' }, async (p) => p)).rejects.toThrow();
  });
});
