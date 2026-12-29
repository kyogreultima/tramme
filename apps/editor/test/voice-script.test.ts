import { describe, expect, it } from 'vitest';
import { applyOps, type Composition, type TrammeDoc } from '@tramme/core';
import { emptyScript, layScriptOps, linesOf, placementsOf, scenesFor, scriptOf, spoken, toMake, transcriptOf, type VoiceScript } from '../src/voice-script.ts';

const doc = (): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 't' }, tokens: {}, root: 'main',
  assets: { a1: { type: 'audio', src: 'assets/voice/a1.wav' }, a2: { type: 'audio', src: 'assets/voice/a2.wav' }, a3: { type: 'audio', src: 'assets/voice/a3.wav' } },
  compositions: {
    main: {
      name: 'Seq', kind: 'sequence', width: 640, height: 360, fps: 30, duration: 20, background: null,
      tracks: [{ id: 'V1', kind: 'video' }],
      order: ['s1', 's2'], layers: { s1: { type: 'video', track: 'V1', in: 0, out: 8, props: {} }, s2: { type: 'video', track: 'V1', in: 8, out: 20, props: {} } },
    } as Composition,
  },
});

const script = (over: Partial<VoiceScript> = {}): VoiceScript => ({ ...emptyScript(), voice: 'alloy', provider: 'openai', scenes: [{ at: 0, text: 'Welcome to Tramme. [pause 1.5] It cuts films.' }, { at: 8, text: 'Then it ends...' }], ...over });

describe('the synthetic voice by scene (plan M13)', () => {
  it('reads a scene per shot, keeping the words already written', () => {
    expect(scenesFor(doc().compositions.main, [{ at: 8, text: 'kept' }])).toEqual([{ at: 0, text: '' }, { at: 8, text: 'kept' }]);
  });

  it('cuts the words into sentences, with their pauses and their pronunciations', () => {
    const lines = linesOf(script());
    expect(lines.map((l) => [l.scene, l.text, l.pause])).toEqual([[0, 'Welcome to Tramme.', 1.5], [0, 'It cuts films.', 0], [1, 'Then it ends', 0.5]]);
    expect(spoken('Welcome to Tramme, tramme!', { Tramme: 'Tram' })).toBe('Welcome to Tram, Tram!');
    expect(spoken('Trammes', { Tramme: 'Tram' })).toBe('Trammes');
    // a changed word, voice or tone is another sound; the same sentence the same
    const said = linesOf(script({ say: { Tramme: 'Tram' } }));
    expect(said[0].key).not.toBe(lines[0].key);
    expect(said[1].key).toBe(lines[1].key);
    expect(linesOf(script({ voice: 'nova' }))[1].key).not.toBe(lines[1].key);
  });

  it('counts what is left to make, and the characters the provider is paid by', () => {
    const s = script(), [one] = linesOf(s);
    expect(toMake(s)).toMatchObject({ characters: 'Welcome to Tramme.'.length + 'It cuts films.'.length + 'Then it ends'.length });
    const left = toMake({ ...s, made: { [one.key]: { asset: 'a1', seconds: 2 } } });
    expect(left.lines.map((l) => l.text)).toEqual(['It cuts films.', 'Then it ends']);
  });

  it('lays the sentences from their scene, one after the other, at the speed, and follows them with captions', () => {
    const s0 = script(), lines = linesOf(s0);
    const s = { ...s0, speed: 1.25, made: { [lines[0].key]: { asset: 'a1', seconds: 2.5 }, [lines[1].key]: { asset: 'a2', seconds: 5 }, [lines[2].key]: { asset: 'a3', seconds: 1.25 } } };
    // 2.5 s at 1.25: 2 s, then the 1.5 s pause; the second ends at 7.5; the next scene from 8
    expect(placementsOf(s).map((p) => [p.at, p.seconds])).toEqual([[0, 2], [3.5, 4], [8, 1]]);
    const d0 = doc(), r = layScriptOps(d0, 'main', s, (l) => l.text), d = applyOps(d0, r.ops).doc, c = d.compositions.main;
    const laid = r.script.layers!.map((id) => c.layers[id]);
    expect(laid.map((l) => [l.in, l.out, l.track, l.props!.audio, l.props!.rate, l.props!.keepPitch])).toEqual([[0, 2, r.script.track, 'a1', 1.25, true], [3.5, 7.5, r.script.track, 'a2', 1.25, true], [8, 9, r.script.track, 'a3', 1.25, true]]);
    expect(scriptOf(d).layers).toEqual(r.script.layers);
    // laid again: the old clips go, no second track
    const again = applyOps(d, layScriptOps(d, 'main', scriptOf(d), (l) => l.text).ops).doc.compositions.main;
    expect(Object.values(again.layers).filter((l) => l.type === 'audio').length).toBe(3);
    expect(again.tracks!.filter((x) => x.kind === 'audio').length).toBe(1);
    // the words over each clip
    const tr = transcriptOf(s);
    expect(tr.words[0]).toMatchObject({ w: 'Welcome', s: 0 });
    expect(tr.words.find((w) => w.w === 'It')!.s).toBe(3.5);
    expect(tr.words.at(-1)!.e).toBeCloseTo(9, 2);
  });
});
