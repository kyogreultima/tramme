// A file's sound read piece by piece (plan N13): by ranges from its URL, decoded a piece at a time, so an hour of
// film never sits whole in memory, neither its bytes nor its decoded sound (an hour of 48 kHz stereo is 1.4 GB in
// floats). Its times count from the film's start: its first picture when it has one, so the sound keeps its place.

import { ALL_FORMATS, AudioBufferSink, Input, UrlSource, type InputAudioTrack, type InputVideoTrack } from 'mediabunny';
import { fetchVideoRange } from './video.ts';

/** where a file's times start: its first picture when it has one, else its first sound */
export async function soundStart(track: InputAudioTrack, video: InputVideoTrack | null): Promise<number> {
  return Math.max(0, video ? Math.min(await video.getFirstTimestamp(), await track.getFirstTimestamp()) : await track.getFirstTimestamp());
}

export interface SoundPieces {
  rate: number;
  channels: number;
  /** the file's length, from its start */
  duration: number;
  /** the decoded pieces in order, `at` from the file's start; the file is let go once they are all read or the reading stops */
  pieces: AsyncGenerator<{ at: number; buffer: AudioBuffer }, void, unknown>;
}

/** the sound of the file at `url` over [from, to) (all of it by default); null when its container or sound is not one the player reads */
export async function soundPieces(url: string, from = 0, to = Infinity): Promise<SoundPieces | null> {
  const input = new Input({ source: new UrlSource(url, { fetchFn: fetchVideoRange }), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track || !(await track.canDecode())) { input.dispose(); return null; }
    const start = await soundStart(track, await input.getPrimaryVideoTrack());
    const duration = Math.max(0, (await input.computeDuration()) - start);
    const sink = new AudioBufferSink(track);
    const pieces = async function* () {
      try {
        for await (const { buffer, timestamp } of sink.buffers(start + Math.max(0, from), Number.isFinite(to) ? start + to : undefined)) yield { at: timestamp - start, buffer };
      } finally { input.dispose(); }
    };
    return { rate: track.sampleRate, channels: track.numberOfChannels, duration, pieces: pieces() };
  } catch { input.dispose(); return null; }
}
