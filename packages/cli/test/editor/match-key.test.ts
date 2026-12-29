// A music brought into the key of another (plan M7): two chord progressions, one in D major and one in C major;
// the first is moved down two semitones with its pitch voice, or into a key named. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

/** I, IV, V, I in the major key on `tonic` (Hz), a second each, 8 s */
function progression(tonic: number): Uint8Array<ArrayBuffer> {
  const rate = 22050, n = rate * 8, out = Buffer.alloc(44 + n * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 2, 40);
  const chords = [[0, 4, 7], [5, 9, 12], [7, 11, 14], [0, 4, 7]];
  for (let i = 0; i < n; i++) {
    const t = i / rate, chord = chords[Math.floor(t) % 4];
    let s = 0;
    for (const st of chord) { const f = tonic * 2 ** (st / 12); s += Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(4 * Math.PI * f * t); }
    s += 0.8 * Math.sin(2 * Math.PI * (tonic / 2) * 2 ** (chord[0] / 12) * t);
    out.writeInt16LE(Math.round(s * 0.08 * 32767), 44 + i * 2);
  }
  return new Uint8Array(out);
}

describe.skipIf(!CHROME)('match key', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('moves a music into the key of another, or into a key named', async () => {
    const p = await openProject(editor.url, { width: 320, height: 180, duration: 8 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      for (const [name, tonic] of [['d.wav', 293.66], ['c.wav', 261.63]] as const)
        expect((await fetch(`${editor.url}/api/projects/${p.id}/files/assets/${name}`, { method: 'PUT', body: progression(tonic), headers: { 'content-type': 'audio/wav', origin: editor.url } })).ok).toBe(true);
      await p.open();
      const run = (input: Record<string, unknown>) => page.evaluate(async (input) => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        if (!T.S.doc.peek().assets.d) T.commit('setup', [
          { op: 'add', path: '/assets/d', value: { type: 'audio', src: 'assets/d.wav', name: 'd' } },
          { op: 'add', path: '/assets/c', value: { type: 'audio', src: 'assets/c.wav', name: 'c' } },
          { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'audio', in: 0, out: 8, props: { audio: 'd', role: 'music' } } },
          { op: 'add', path: `/compositions/${c}/layers/b`, value: { type: 'audio', in: 0, out: 8, props: { audio: 'c', role: 'music' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'b' },
        ]);
        const gen = T.callTool('use_tool', { name: 'match_key', input });
        for (;;) {
          const step = await gen.next();
          if (step.done) return { result: JSON.stringify(step.value).slice(0, 300), props: T.S.doc.peek().compositions[c].layers.a.props };
          if (step.value.type !== 'proposal') continue;
          T.decided(step.value.id);
          T.commit('key', step.value.ops);
        }
      }, input);
      // the layer named b, not the key of B
      const into = await run({ layer: 'a', to: 'b' });
      expect(into.result).toContain('D major');
      expect(into.props).toMatchObject({ voice: 'pitch', semitones: -2 });
      const named = await run({ layer: 'a', to: 'E minor' });
      expect(named.props.semitones).toBe(5);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
