// The transitions against the film's rhythm (plan G12): most cuts dressed, more than two families, too long for the
// music's beat or, without music, over 1.5 s.

import { describe, expect, it } from 'vitest';
import { builtinRegistry } from '@tramme/nodes';
import { runChecks, type TrammeDoc } from '../src/index.ts';

/** five shots in a row, one second each; `dress` gives the transitions on the cuts into shots 1 to 4 */
function film(dress: (i: number) => Record<string, unknown> | null, music = false): TrammeDoc {
  const layers: Record<string, unknown> = {}, order: string[] = [];
  for (let i = 0; i < 5; i++) {
    const tr = i ? dress(i) : null, d = Number(tr?.duration ?? 0);
    layers[`s${i}`] = { type: 'shape.rect', in: i - (tr ? d / 2 : 0), out: i + 1 + d / 2, props: { size: [100, 100], fill: '#336699' }, ...(tr ? { effects: [{ id: 't', type: 'fx.transition', props: { from: `s${i - 1}`, ...tr } }] } : {}) };
    order.push(`s${i}`);
  }
  if (music) { layers.song = { type: 'audio', props: { audio: 'song' } }; order.push('song'); }
  return {
    schema: 'tramme/1', meta: { title: 'cuts' }, tokens: {}, root: 'main',
    assets: music ? { song: { type: 'audio', name: 'Song', src: 'song.mp3' }, 'analysis-song': { type: 'json', name: 'Beats', src: 'analysis-song.json' } } : {},
    compositions: { main: { name: 'Main', width: 640, height: 360, fps: 30, duration: 6, layers, order } },
  } as unknown as TrammeDoc;
}
const analysis = { kind: 'audio-analysis', rate: 10, duration: 6, tempo: 120, beats: [0, 0.5, 1, 1.5], downbeats: [0], onsets: [], sections: [], envelope: { rms: [] } };
const said = async (d: TrammeDoc, data?: (id: string) => unknown) => (await runChecks(d, builtinRegistry(), 'main', { only: ['transitions'], data })).map((i) => i.say?.text);

describe('the transitions against the rhythm', () => {
  it('says nothing of a few short transitions of one kind', async () => {
    expect(await said(film((i) => (i === 2 ? { kind: 'crossfade', duration: 0.5 } : null)))).toEqual([]);
  });

  it('finds most cuts dressed, and more than two families', async () => {
    const kinds = ['push', 'whip', 'zoom', 'dip'];
    expect(await said(film((i) => ({ kind: kinds[i - 1], duration: 0.4 })))).toEqual([
      '{n} of the {cuts} cuts have a transition: a plain cut is the default, keep them for a change of place, time or energy',
      'The transitions come in {n} families ({list}): keep to one or two for the film',
    ]);
  });

  it('finds one too long: for the beat of the music, or over 1.5 s without it', async () => {
    const long = film((i) => (i === 2 ? { kind: 'crossfade', duration: 1.2 } : null), true);
    // at 120 BPM two beats are a second
    expect(await said(long, (id) => (id === 'analysis-song' ? analysis : undefined))).toEqual(['{layer}: its transition lasts {d} s, longer than {beats} beats of the music ({tempo} BPM)']);
    expect(await said(film((i) => (i === 2 ? { kind: 'crossfade', duration: 1.2 } : null)))).toEqual([]);
    expect(await said(film((i) => (i === 2 ? { kind: 'crossfade', duration: 1.8 } : null)))).toEqual(['{layer}: its transition lasts {d} s: over 1.5 s, it slows the film down']);
  });
});
