// Where a sound sits, and its room (plan M9), mixed as the export mixes it: a stereo file (440 Hz on the left,
// 660 Hz on the right) swapped, one microphone taken, summed to mono, narrowed, panned and following a layer; and
// each room of the reverb ringing as long as it should. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

function stereo(): Uint8Array<ArrayBuffer> {
  const rate = 48000, n = rate * 2, out = Buffer.alloc(44 + n * 4);
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 4, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(2, 22); out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * 4, 28); out.writeUInt16LE(4, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    out.writeInt16LE(Math.round(0.3 * Math.sin((2 * Math.PI * 440 * i) / rate) * 32767), 44 + i * 4);
    out.writeInt16LE(Math.round(0.3 * Math.sin((2 * Math.PI * 660 * i) / rate) * 32767), 46 + i * 4);
  }
  return new Uint8Array(out);
}
/** a click at the start, then silence: the reverb's tail is all that rings */
function click(): Uint8Array<ArrayBuffer> {
  const rate = 48000, n = rate * 4, out = Buffer.alloc(44 + n * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < 480; i++) out.writeInt16LE(Math.round(0.8 * Math.sin(i / 3) * 32767 * (1 - i / 480)), 44 + i * 2);
  return new Uint8Array(out);
}

describe.skipIf(!CHROME)('sound space', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('pans, routes the channels and rings in each room', async () => {
    const p = await openProject(editor.url, { width: 1000, height: 500, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      for (const [name, body] of [['st.wav', stereo()], ['click.wav', click()]] as const)
        expect((await fetch(`${editor.url}/api/projects/${p.id}/files/assets/${name}`, { method: 'PUT', body, headers: { 'content-type': 'audio/wav', origin: editor.url } })).ok).toBe(true);
      await p.open();
      /** the level (dB) of 440 and 660 Hz on each side, between 0.5 and 1.5 s */
      const sides = (props: Record<string, unknown>, extra: Record<string, unknown> = {}) => page.evaluate(async (props, extra) => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('set', [
          ...(T.S.doc.peek().assets.st ? [] : [{ op: 'add', path: '/assets/st', value: { type: 'audio', src: 'assets/st.wav', name: 'st' } }]),
          { op: 'replace', path: `/compositions/${c}/layers`, value: { s: { type: 'audio', in: 0, out: 2, props: { audio: 'st', role: 'music', ...props } }, ...extra } },
          { op: 'replace', path: `/compositions/${c}/order`, value: ['s', ...Object.keys(extra)] },
        ]);
        const b = await T.mixAudio({ master: false });
        const at = (ch: number, f: number, from = 0.5, to = 1.5) => { const d = b.getChannelData(ch); let re = 0, im = 0; const a = Math.round(from * b.sampleRate), z = Math.round(to * b.sampleRate); for (let i = a; i < z; i++) { const w = (2 * Math.PI * f * i) / b.sampleRate; re += d[i] * Math.cos(w); im -= d[i] * Math.sin(w); } return 20 * Math.log10((2 * Math.hypot(re, im)) / (z - a) + 1e-9); };
        return { l440: at(0, 440), l660: at(0, 660), r440: at(1, 440), r660: at(1, 660), early: [at(0, 440, 0.1, 0.4), at(1, 440, 0.1, 0.4)], late: [at(0, 440, 1.6, 1.9), at(1, 440, 1.6, 1.9)] };
      }, props, extra);
      const plain = await sides({});
      expect(plain.l440 - plain.l660).toBeGreaterThan(40);
      expect(plain.r660 - plain.r440).toBeGreaterThan(40);
      const swap = await sides({ channels: 'swap' });
      expect(swap.l660 - swap.l440).toBeGreaterThan(40);
      const left = await sides({ channels: 'left' });
      expect(left.r440).toBeCloseTo(left.l440, 1);
      expect(left.r660).toBeLessThan(-60);
      const mono = await sides({ channels: 'mono' });
      expect(mono.l660).toBeCloseTo(mono.r660, 1);
      expect(mono.l440 - mono.l660).toBeLessThan(0.5);
      const narrow = await sides({ width: 0.5 });
      expect(narrow.r440).toBeGreaterThan(-40);
      expect(narrow.l440 - narrow.r440).toBeCloseTo(20 * Math.log10(0.75 / 0.25), 0);
      const right = await sides({ pan: 1 });
      expect(right.l440).toBeLessThan(-60);
      // following a layer that crosses the frame: on the left early, on the right late
      const follow = await sides({ channels: 'left', panFollow: 'car' }, { car: { type: 'shape.rect', transform: { position: { $k: [{ t: 0, v: [0, 250] }, { t: 2, v: [1000, 250] }] } }, props: { size: [10, 10] } } });
      expect(follow.early[0] - follow.early[1]).toBeGreaterThan(6);
      expect(follow.late[1] - follow.late[0]).toBeGreaterThan(6);

      // each room rings as long as it should: the tail's level 1 s after a click
      const tails = await page.evaluate(async () => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), out: Record<string, number> = {};
        T.commit('click', [{ op: 'add', path: '/assets/click', value: { type: 'audio', src: 'assets/click.wav', name: 'click' } }]);
        for (const space of ['default', 'room', 'hall', 'plate', 'spring', 'outdoor']) {
          T.commit('room', [
            { op: 'replace', path: `/compositions/${c}/layers`, value: { k: { type: 'audio', in: 0, out: 4, props: { audio: 'click', role: 'music', reverb: 1, space } } } },
            { op: 'replace', path: `/compositions/${c}/order`, value: ['k'] },
          ]);
          const b = await T.mixAudio({ master: false }), d = b.getChannelData(0);
          let s = 0; const a = Math.round(0.9 * b.sampleRate), z = Math.round(1.1 * b.sampleRate);
          for (let i = a; i < z; i++) s += d[i] * d[i];
          out[space] = 10 * Math.log10(s / (z - a) + 1e-20);
        }
        return out;
      });
      expect(tails.hall).toBeGreaterThan(tails.room + 20);
      expect(tails.plate).toBeGreaterThan(tails.room + 10);
      expect(tails.outdoor).toBeLessThan(tails.hall - 20);
      expect(tails.spring).toBeGreaterThan(tails.room + 10);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 240_000);
});
