// plan N10: subtitles made elsewhere, read: SubRip, WebVTT, SubStation Alpha, SBV and Timed Text, into a transcript.
import { describe, expect, it } from 'vitest';
import { isSubtitleFile, readSubtitles, subtitlesTranscript } from '../src/index.ts';

const SRT = `1
00:00:01,000 --> 00:00:02,500
Hello <i>there</i>

2
00:00:03,000 --> 00:00:04,000
Second line
two
`;

describe('subtitles made elsewhere', () => {
  it('reads SubRip, the words sharing each cue by their length', () => {
    const r = readSubtitles(SRT, 'film.srt');
    expect(r.format).toBe('srt');
    expect(r.cues).toEqual([{ from: 1, to: 2.5, text: 'Hello there' }, { from: 3, to: 4, text: 'Second line two' }]);
    const tr = subtitlesTranscript(r, 'clip');
    expect(tr.words.map((w) => w.w)).toEqual(['Hello', 'there', 'Second', 'line', 'two']);
    expect(tr.words[0]).toMatchObject({ s: 1 });
    expect(tr.words[1]).toMatchObject({ e: 2.5 });
    // each cue starts a new group of captions
    expect(tr.words[2].br).toBe(true);
    expect(tr.words[1].s).toBeCloseTo(1 + (1.5 * 6) / 12, 3);
  });

  it('reads WebVTT, its speakers and its times inside a cue', () => {
    const vtt = `WEBVTT

NOTE a comment

intro
00:01.000 --> 00:03.000 align:start
<v Ana>Bonjour <00:00:02.000>tout le monde</v>
`;
    const r = readSubtitles(vtt, 'a.vtt');
    expect(r.cues[0]).toMatchObject({ from: 1, to: 3, text: 'Bonjour tout le monde', speaker: 'Ana' });
    expect(r.cues[0].words!.map((w) => [w.w, w.s])).toEqual([['Bonjour', 1], ['tout', 2], ['le', expect.any(Number)], ['monde', expect.any(Number)]]);
    expect(subtitlesTranscript(r).words[0].speaker).toBe('Ana');
  });

  it('reads SubStation Alpha: its karaoke times, its place and its style', () => {
    const ass = `[Script Info]
PlayResX: 1920
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Main,Arial,64,&H00FFFF00,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,3,0,2,10,10,40,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:01.00,0:00:03.00,Main,Sam,0,0,0,,{\\pos(960,900)}{\\k50}Hel{\\k30}lo, {\\k70} world
`;
    const r = readSubtitles(ass, 'karaoke.ass');
    expect(r.style).toMatchObject({ font: 'Arial', size: 64, color: '#00FFFF', outline: '#000000', outlineWidth: 3, align: 2, marginV: 40, frame: [1920, 1080] });
    expect(r.cues[0]).toMatchObject({ from: 1, to: 3, text: 'Hello, world', speaker: 'Sam', pos: [960, 900] });
    expect(r.cues[0].words).toEqual([{ w: 'Hello,', s: 1, e: 1.8 }, { w: 'world', s: 1.8, e: 2.5 }]);
  });

  it('reads SBV and Timed Text', () => {
    expect(readSubtitles('0:00:01.000,0:00:02.000\nOne line\n\n0:00:02.500,0:00:03.000\nTwo', 'x.sbv').cues.map((c) => [c.from, c.to, c.text])).toEqual([[1, 2, 'One line'], [2.5, 3, 'Two']]);
    const ttml = `<?xml version="1.0"?><tt xmlns="http://www.w3.org/ns/ttml" ttp:frameRate="25"><body><div>
<p begin="00:00:01.000" end="00:00:02.000">First<br/>line</p>
<p begin="2.5s" dur="500ms">Fish &amp; chips</p>
<p begin="00:00:04:00" end="00:00:04:20">At frames</p></div></body></tt>`;
    expect(readSubtitles(ttml, 'x.ttml').cues.map((c) => [c.from, c.to, c.text])).toEqual([[1, 2, 'First line'], [2.5, 3, 'Fish & chips'], [4, 4.8, 'At frames']]);
  });

  it('knows a subtitle file by its name', () => {
    expect(['a.srt', 'b.VTT', 'c.ass', 'd.ssa', 'e.sbv', 'f.ttml', 'g.dfxp'].every(isSubtitleFile)).toBe(true);
    expect(isSubtitleFile('clip.mp4')).toBe(false);
  });
});
