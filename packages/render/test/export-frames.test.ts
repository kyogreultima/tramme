// The frame loop every export shares (plan D19): frames in order, one written while the next is
// drawn, a pause that ends the loop where it is, and the destination's error over the loop's.
import { describe, expect, it } from 'vitest';
import { exportFrames, frameBytes, type FrameLoop } from '../src/export-frames.ts';

const loop = (over: Partial<FrameLoop>, log: string[]): FrameLoop => ({
  f0: 10, f1: 14, kind: 'rgba', width: 2, height: 2,
  draw: async (f, buf) => { log.push(`draw ${f}`); buf!.fill(f); await Promise.resolve(); },
  output: { write: async (buf, k) => { log.push(`write ${k}:${buf![0]}`); await new Promise((r) => setTimeout(r, 1)); log.push(`done ${k}`); } },
  ...over,
});

describe('exportFrames', () => {
  it('draws the next frame while the last one is written, in order', async () => {
    const log: string[] = [], progress: number[] = [];
    const r = await exportFrames(loop({ onProgress: (d) => progress.push(d) }, log));
    expect(r.end).toBe(14);
    expect(log.slice(0, 5)).toEqual(['draw 10', 'write 0:10', 'draw 11', 'done 0', 'write 1:11']);
    expect(log.filter((l) => l.startsWith('write'))).toEqual(['write 0:10', 'write 1:11', 'write 2:12', 'write 3:13']);
    expect(log.at(-1)).toBe('done 3');
    expect(progress).toEqual([1, 2, 3, 4]);
  });

  it('with one frame in flight, writes each before drawing the next', async () => {
    const log: string[] = [];
    await exportFrames(loop({ inFlight: 1 }, log));
    expect(log.slice(0, 6)).toEqual(['draw 10', 'write 0:10', 'done 0', 'draw 11', 'write 1:11', 'done 1']);
  });

  it('stops where a pause asks, the frame reached said', async () => {
    const log: string[] = [];
    let n = 0;
    const r = await exportFrames(loop({ stop: () => ++n >= 2 }, log));
    expect(r.end).toBe(12);
    expect(log.filter((l) => l.startsWith('done'))).toEqual(['done 0', 'done 1']);
  });

  it("throws the destination's error, not the draw that failed after it", async () => {
    const log: string[] = [];
    const out = { write: async (_b: Uint8Array | null, k: number) => { if (k === 1) throw new Error('encoder gone'); } };
    const draw = async (f: number) => { if (f >= 12) throw new Error('cannot draw'); };
    await expect(exportFrames(loop({ output: out, draw }, log))).rejects.toThrow('encoder gone');
  });

  it('stops at once when the export is stopped', async () => {
    const ctl = new AbortController(), log: string[] = [];
    const out = { write: async (_b: Uint8Array | null, k: number) => { if (k === 0) ctl.abort(new Error('stopped')); } };
    await expect(exportFrames(loop({ output: out, signal: ctl.signal }, log))).rejects.toThrow('stopped');
    expect(log.filter((l) => l.startsWith('draw'))).toEqual(['draw 10']);
  });

  it('sizes a frame by its kind', () => {
    expect([frameBytes('yuv', 4, 2), frameBytes('rgba', 4, 2), frameBytes('rgba64', 4, 2), frameBytes('canvas', 4, 2)]).toEqual([12, 32, 64, 0]);
  });
});
