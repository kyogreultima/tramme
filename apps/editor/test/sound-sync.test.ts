import { describe, expect, it } from 'vitest';
import { cuesOf, POP_LEAD, wavWithCues, withPop } from '../src/sound-sync.ts';

/** the chunks of a RIFF file: their ids, sizes and where their content starts */
function chunks(b: Uint8Array): { id: string; size: number; at: number }[] {
  const v = new DataView(b.buffer, b.byteOffset), out: { id: string; size: number; at: number }[] = [];
  for (let o = 12; o + 8 <= b.length;) { const id = String.fromCharCode(...b.subarray(o, o + 4)), size = v.getUint32(o + 4, true); out.push({ id, size, at: o + 8 }); o += 8 + size + (size & 1); }
  return out;
}

/** a mono 16-bit WAV of n samples */
function wav(n: number): Uint8Array {
  const b = new Uint8Array(44 + n * 2), v = new DataView(b.buffer), s = (o: number, t: string) => b.set(new TextEncoder().encode(t), o);
  s(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); s(8, 'WAVE'); s(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 48000, true); v.setUint32(28, 96000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 2, true);
  return b;
}

describe('marks to line the sounds up (plan M14)', () => {
  it('puts a one-frame beep two seconds before the film', () => {
    const [ch] = withPop([new Float32Array(100).fill(0.5)], 48000, 25);
    expect(ch.length).toBe(POP_LEAD * 48000 + 100);
    // 1 kHz, about −20 dBFS, for 1/25 s, then silence until the film
    const peak = Math.max(...ch.subarray(0, 1920).map(Math.abs));
    expect(peak).toBeCloseTo(0.1, 2);
    expect(Math.max(...ch.subarray(1920, POP_LEAD * 48000).map(Math.abs))).toBe(0);
    expect(ch[POP_LEAD * 48000]).toBe(0.5);
  });

  it('reads the markers in the span as cue points, after a beep\'s lead', () => {
    expect(cuesOf([{ t: 5, label: 'End' }, { t: 1 }, { t: 9 }], 1, 6, 48000)).toEqual([{ sample: 0, label: 'Marker 1' }, { sample: 4 * 48000, label: 'End' }]);
    expect(cuesOf([{ t: 1, label: 'Go' }], 0, 4, 48000, 2)[0].sample).toBe(3 * 48000);
  });

  it('writes the cue points in a WAV that stays readable', () => {
    const plain = wav(10), out = wavWithCues(plain, [{ sample: 0, label: 'Start' }, { sample: 7, label: 'Café' }]);
    expect(wavWithCues(plain, [])).toBe(plain);
    const v = new DataView(out.buffer);
    expect(v.getUint32(4, true)).toBe(out.length - 8);
    const c = chunks(out);
    expect(c.map((x) => x.id)).toEqual(['fmt ', 'data', 'cue ', 'LIST']);
    const cue = c[2];
    expect(v.getUint32(cue.at, true)).toBe(2);
    expect(v.getUint32(cue.at + 4 + 24 + 20, true)).toBe(7);
    const list = new TextDecoder().decode(out.subarray(c[3].at, c[3].at + c[3].size));
    expect(list.startsWith('adtl')).toBe(true);
    expect(list).toContain('Start\0');
    expect(list).toContain('Caf?\0');
  });
});
