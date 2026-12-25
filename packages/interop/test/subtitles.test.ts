import { describe, expect, it } from 'vitest';
import { newProject } from '@tramme/project';
import type { TrammeDoc } from '@tramme/core';
import { hasCaptions, subtitleFile, subtitleTrack, toAss, toTxt, toVtt, withoutCaptions } from '../src/index.ts';

const transcript = { version: 1, language: 'fr', duration: 12, words: [
  { w: 'Bonjour', s: 1.0, e: 1.4 }, { w: 'à', s: 1.4, e: 1.5 }, { w: 'tous.', s: 1.5, e: 2.0 },
  { w: 'Merci', s: 6.0, e: 6.5 }, { w: '{beaucoup}', s: 6.5, e: 7.0 },
] };

function film(): TrammeDoc {
  const { doc } = newProject({ name: 'Talk', width: 1920, height: 1080, fps: 30, duration: 10 });
  const c = doc.compositions[doc.root];
  doc.assets.words = { type: 'json', src: 'assets/words.json' } as never;
  c.layers = {
    subs: { type: 'captions', name: 'Subs', transform: { position: [960, 900] }, props: { transcript: 'words', size: 64, weight: 800, color: '#FFFFFF', activeColor: '#FFCC00', box: 'rgba(0, 0, 0, 0.5)', uppercase: true } },
  } as never;
  c.order = ['subs'];
  return doc;
}
const read = (a: string) => (a === 'words' ? transcript : null);

describe('subtitles exported with the film', () => {
  it('keep the captions of the part exported, moved to its start, with their language', () => {
    const doc = film();
    expect(hasCaptions(doc, doc.root)).toBe(true);
    const all = subtitleTrack(doc, doc.root, read);
    expect(all.language).toBe('fr');
    expect(all.cues.map((c) => [c.from, c.to, c.text])).toEqual([[1, 2, 'Bonjour à tous.'], [6, 7, 'Merci {beaucoup}']]);
    const part = subtitleTrack(doc, doc.root, read, [1.5, 6.25]);
    expect(part.cues.map((c) => [c.from, c.to, c.text])).toEqual([[0, 0.5, 'Bonjour à tous.'], [4.5, 4.75, 'Merci {beaucoup}']]);
    expect(part.cues[0].words?.map((w) => w.w)).toEqual(['tous.']);
  });

  it('write WebVTT with each word timed, and plain text in paragraphs', () => {
    const { cues } = subtitleTrack(film(), 'main', read);
    expect(toVtt(cues)).toBe('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nBonjour <00:00:01.400>à <00:00:01.500>tous.\n\n00:00:06.000 --> 00:00:07.000\nMerci <00:00:06.500>{beaucoup}\n');
    expect(toTxt(cues)).toBe('Bonjour à tous.\n\nMerci {beaucoup}\n');
  });

  it('write ASS with the layer\'s look, its place, and the spoken word in its colour', () => {
    const doc = film(), { cues } = subtitleTrack(doc, doc.root, read);
    const ass = toAss(doc, doc.root, cues);
    expect(ass).toContain('PlayResX: 1920\nPlayResY: 1080');
    // white text, the spoken word yellow, a half-transparent black box behind, bold, centred on its place
    expect(ass).toContain('Style: L_subs,sans-serif,64,&H00FFFFFF,&H0000CCFF,&H80000000,&H80000000,-1,0,0,0,100,100,0,0,3,14,0,5,0,0,0,1');
    // one line per word, while it is said; braces kept as text
    expect(ass).toContain('Dialogue: 0,0:00:01.00,0:00:01.40,L_subs,,0,0,0,,{\\pos(960,900)}{\\1c&H0000CCFF}BONJOUR{\\1c&H00FFFFFF} À TOUS.');
    expect(ass).toContain('Dialogue: 0,0:00:06.50,0:00:07.00,L_subs,,0,0,0,,{\\pos(960,900)}MERCI {\\1c&H0000CCFF}\\{BEAUCOUP\\}{\\1c&H00FFFFFF}');
  });

  it('come in the format asked, and leave the film without its burned-in captions when they go apart', () => {
    const doc = film(), track = subtitleTrack(doc, doc.root, read);
    expect(subtitleFile(doc, doc.root, track, 'srt')).toMatchObject({ ext: 'srt', text: expect.stringMatching(/^1\n00:00:01,000 --> 00:00:02,000\nBonjour à tous\.\n/) });
    expect(subtitleFile(doc, doc.root, track, 'vtt').ext).toBe('vtt');
    const bare = withoutCaptions(doc);
    expect(bare.compositions.main.layers.subs.visible).toBe(false);
    expect(doc.compositions.main.layers.subs.visible).toBeUndefined();
    expect(hasCaptions(bare, 'main')).toBe(false);
  });
});
