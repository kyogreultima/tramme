// A long export written as it goes (plan D4): a fake film of 5 GB, made of fixed-size packets as a
// fake encoder would give them, passes through the export's file target and never keeps more than
// 300 MB in memory; a ZIP of pictures is written the same way.
import { describe, expect, it } from 'vitest';
import { EncodedPacket, EncodedVideoPacketSource, Mp4OutputFormat, Output, StreamTarget } from 'mediabunny';
import { exportSink, zipStream } from '../src/export-sink.ts';

/** a file the person "chose": what is written is counted, never kept */
function fakeFile(name: string) {
  let size = 0, closed = false;
  const handle = {
    kind: 'file', name,
    async createWritable() {
      size = 0;
      return new WritableStream<{ type: string; data: Uint8Array; position: number }>({
        write(chunk) { size = Math.max(size, chunk.position + chunk.data.byteLength); },
        close() { closed = true; },
      });
    },
    async getFile() { return { size, name, closed } as unknown as File; },
  };
  return { handle: handle as unknown as FileSystemFileHandle, written: () => size };
}

/** the most memory held above where it started, sampled as the work goes */
function watchMemory() {
  const used = () => { const m = process.memoryUsage(); return m.heapUsed + m.arrayBuffers; };
  const base = used();
  let most = 0;
  return { sample: () => { most = Math.max(most, used() - base); }, most: () => most };
}

describe('an export written as it goes', () => {
  it('a 5 GB film never keeps more than 300 MB in memory', async () => {
    const file = fakeFile('film.mp4');
    const sink = (await exportSink('film.mp4', { picked: file.handle }))!;
    expect(sink.savedAs).toBe('film.mp4');
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: new StreamTarget(sink.writable, { chunked: true, chunkSize: 16 << 20 }) });
    const video = new EncodedVideoPacketSource('vp9');
    output.addVideoTrack(video, { frameRate: 30 });
    await output.start();
    const memory = watchMemory();
    // 5000 packets of 1 MB, each a key frame: what a fake encoder hands over
    const SIZE = 1 << 20, COUNT = 5000;
    for (let i = 0; i < COUNT; i++) {
      const data = new Uint8Array(SIZE);
      data[0] = i & 255;
      await video.add(new EncodedPacket(data, 'key', i / 30, 1 / 30), i === 0 ? { decoderConfig: { codec: 'vp09.00.10.08', codedWidth: 1920, codedHeight: 1080 } } : undefined);
      if (i % 50 === 0) memory.sample();
    }
    await output.finalize();
    memory.sample();
    const blob = await sink.finish();
    expect(file.written()).toBeGreaterThan(COUNT * SIZE);
    expect(blob.size).toBe(file.written());
    expect(memory.most()).toBeLessThan(300e6);
  }, 300_000);

  it('a ZIP of pictures goes to the file entry by entry', async () => {
    const file = fakeFile('frames.png.zip');
    const sink = (await exportSink('frames.png.zip', { picked: file.handle }))!;
    const zip = zipStream(sink);
    const memory = watchMemory();
    const SIZE = 4 << 20, COUNT = 300;
    for (let i = 0; i < COUNT; i++) {
      await zip.add(`${String(i).padStart(5, '0')}.png`, new Uint8Array(SIZE));
      if (i % 10 === 0) memory.sample();
    }
    const blob = await zip.end();
    memory.sample();
    expect(blob.size).toBeGreaterThan(COUNT * SIZE);
    // what memory holds is garbage not yet collected, at most: never the archive (1.2 GB)
    expect(memory.most()).toBeLessThan(300e6);
  }, 300_000);

  it('without a file or private storage, the export keeps its file in memory as before', async () => {
    expect(await exportSink('film.mp4')).toBeNull();
    const zip = zipStream(null);
    await zip.add('00000.png', new Uint8Array([1, 2, 3]));
    const blob = await zip.end();
    expect(blob.type).toBe('application/zip');
    expect(blob.size).toBeGreaterThan(3);
  });
});
