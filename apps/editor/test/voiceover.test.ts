import { describe, expect, it } from 'vitest';
import { applyOps, type Composition, type TrammeDoc } from '@tramme/core';
import { takeOps } from '../src/voiceover.ts';

const doc = (c?: Partial<Composition>): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 't' }, tokens: {}, root: 'main',
  assets: { bed: { type: 'audio', src: 'assets/sounds/bed.mp3' } },
  compositions: {
    main: {
      name: 'Seq', kind: 'sequence', width: 640, height: 360, fps: 30, duration: 10, background: null,
      tracks: [{ id: 'V1', kind: 'video' }, { id: 'A1', kind: 'audio' }],
      order: ['music'], layers: { music: { type: 'audio', track: 'A1', in: 0, out: 10, props: { audio: 'bed' } } },
      ...c,
    },
  },
});
const take = { src: 'assets/voice/voice.wav', name: 'Voice 1', duration: 3 };

describe('a voice-over taken on the timeline', () => {
  it('lies over what is on the track from the playhead, the covered sound cut and its media kept', () => {
    const d = doc(), r = takeOps(d, 'main', 'voice', take, 4, 'A1')!, next = applyOps(d, r.ops).doc, c = next.compositions.main;
    expect(next.assets.voice).toEqual({ type: 'audio', src: 'assets/voice/voice.wav', name: 'Voice 1' });
    expect(next.assets.bed).toBeDefined();
    expect([c.layers[r.id].in, c.layers[r.id].out, c.layers[r.id].track, c.layers[r.id].props!.audio]).toEqual([4, 7, 'A1', 'voice']);
    expect([c.layers.music.in, c.layers.music.out]).toEqual([0, 4]);
    const tail = Object.entries(c.layers).find(([id, l]) => id !== r.id && id !== 'music' && l.track === 'A1')![1];
    expect([tail.in, tail.out, tail.props!.start]).toEqual([7, 10, 7]);
  });

  it('is a voice, so the mix leads with it', () => {
    const d = doc(), r = takeOps(d, 'main', 'voice', take, 0, 'A1')!;
    expect(applyOps(d, r.ops).doc.compositions.main.layers[r.id].props!.role).toBe('voice');
  });

  it('makes a sound track when there is none', () => {
    const d = doc({ tracks: [{ id: 'V1', kind: 'video' }], layers: {}, order: [] }), r = takeOps(d, 'main', 'voice', take, 1, 'A1')!;
    expect(applyOps(d, r.ops).doc.compositions.main.tracks!.map((t) => t.id)).toEqual(['V1', 'A1']);
  });

  it('turns an ordinary composition into a sequence', () => {
    const c: Partial<Composition> = { tracks: undefined, kind: undefined, layers: {}, order: [] };
    const d = doc(c);
    delete (d.compositions.main as Partial<Composition>).tracks; delete (d.compositions.main as Partial<Composition>).kind;
    const r = takeOps(d, 'main', 'voice', take, 0, 'A1')!, next = applyOps(d, r.ops).doc.compositions.main;
    expect([next.kind, next.tracks!.map((t) => t.id)]).toEqual(['sequence', ['A1']]);
  });

  it('writes nothing for a recording that is empty, or on a locked track', () => {
    expect(takeOps(doc(), 'main', 'voice', { ...take, duration: 0 }, 0, 'A1')).toBeNull();
    const d = doc(); d.compositions.main.tracks![1].locked = true;
    expect(takeOps(d, 'main', 'voice', take, 0, 'A1')).toBeNull();
  });
});

describe('takes, the script and the echo (plan M11)', () => {
  it('keeps the earlier takes of a passage to choose from, and swaps one in', async () => {
    const { useTakeOps, takesOf } = await import('../src/voiceover.ts');
    let d = doc();
    const one = takeOps(d, 'main', 'voice', take, 4, 'A1')!;
    d = applyOps(d, one.ops).doc;
    const two = takeOps(d, 'main', 'voice2', { ...take, src: 'assets/voice/two.wav', duration: 2 }, 4, 'A1')!;
    d = applyOps(d, two.ops).doc;
    const c = d.compositions.main, voices = Object.values(c.layers).filter((l) => l.props?.role === 'voice');
    // one clip for the passage: the new take, the old one kept in it
    expect(voices.length).toBe(1);
    expect([c.layers[two.id].props!.audio, c.layers[two.id].out]).toEqual(['voice2', 6]);
    expect(takesOf(c.layers[two.id])).toEqual([{ asset: 'voice', duration: 3 }]);
    // the first take back in its place, its length its own, the second kept
    d = applyOps(d, useTakeOps(d, 'main', two.id, 'voice')).doc;
    const l = d.compositions.main.layers[two.id];
    expect([l.props!.audio, l.in, l.out]).toEqual(['voice', 4, 7]);
    expect(takesOf(l)).toEqual([{ asset: 'voice2', duration: 2 }]);
    expect(useTakeOps(d, 'main', two.id, 'nothing')).toEqual([]);
  });

  it('a take elsewhere starts a passage of its own', () => {
    let d = doc();
    d = applyOps(d, takeOps(d, 'main', 'voice', take, 1, 'A1')!.ops).doc;
    const r = takeOps(d, 'main', 'voice2', take, 5, 'A1')!;
    expect(applyOps(d, r.ops).doc.compositions.main.layers[r.id].props!.takes).toBeUndefined();
  });

  it('shows each sentence of the script when its shot begins', async () => {
    const { scriptCues, cueAt, shotStarts } = await import('../src/voiceover.ts');
    const c = doc({ layers: { a: { type: 'video', track: 'V1', in: 0, out: 4, props: {} }, b: { type: 'video', track: 'V1', in: 4, out: 10, props: {} } }, order: ['a', 'b'] }).compositions.main;
    expect(shotStarts(c)).toEqual([0, 4]);
    // three words then three: spread by words the second starts at 5, the shot at 4 takes it
    const cues = scriptCues(['One two three.', 'Four five six.'], shotStarts(c), 0, 10);
    expect(cues).toEqual([{ text: 'One two three.', at: 0 }, { text: 'Four five six.', at: 4 }]);
    expect(cueAt(cues, 2)).toEqual({ now: 'One two three.', next: 'Four five six.' });
    expect(cueAt(cues, 4.5)).toEqual({ now: 'Four five six.', next: null });
    // far from any shot, the words decide; from the playhead
    expect(scriptCues(['a b', 'c d', 'e f'], [], 3, 9).map((x) => x.at)).toEqual([3, 5, 7]);
  });

  it('hears the film come back in a take', async () => {
    const { echoScore } = await import('../src/voiceover.ts');
    const rate = 8000, n = rate, played = new Float32Array(n), heard = new Float32Array(n), quiet = new Float32Array(n);
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) - 0.5;
    for (let i = 0; i < n; i++) played[i] = rnd();
    for (let i = 0; i < n; i++) { heard[i] = 0.3 * (i >= 400 ? played[i - 400] : 0) + 0.5 * rnd(); quiet[i] = rnd(); }
    expect(echoScore(played, heard, rate)).toBeGreaterThan(0.3);
    expect(echoScore(played, quiet, rate)).toBeLessThan(0.15);
  });
});
