// A click at each cut (plan M1): a sine cut in twenty places is mixed as the export mixes it, and no step between two
// samples goes past 1.5 times the sine's own steepest step; a sound cut in two and laid back end to end is the
// sound itself. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('cuts in a sound', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('fades each cut out of hearing, and leaves a cut with nothing taken out as it was', async () => {
    const p = await openProject(editor.url, { width: 320, height: 180, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await p.open();
      const out = await page.evaluate(async () => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), rate = 48000, f = 440, amp = 0.5;
        // a sine of 4 s, 16-bit mono
        const n = rate * 4, bytes = new DataView(new ArrayBuffer(44 + n * 2));
        const str = (o: number, s: string) => [...s].forEach((ch, i) => bytes.setUint8(o + i, ch.charCodeAt(0)));
        str(0, 'RIFF'); bytes.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt '); bytes.setUint32(16, 16, true); bytes.setUint16(20, 1, true); bytes.setUint16(22, 1, true);
        bytes.setUint32(24, rate, true); bytes.setUint32(28, rate * 2, true); bytes.setUint16(32, 2, true); bytes.setUint16(34, 16, true); str(36, 'data'); bytes.setUint32(40, n * 2, true);
        for (let i = 0; i < n; i++) bytes.setInt16(44 + i * 2, Math.round(Math.sin((2 * Math.PI * f * i) / rate) * amp * 32767), true);
        const wav = await new Promise<string>((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.readAsDataURL(new Blob([bytes.buffer], { type: 'audio/wav' })); });
        const reset = (layers: Record<string, unknown>) => T.commit('setup', [
          { op: 'replace', path: `/compositions/${c}/layers`, value: layers },
          { op: 'replace', path: `/compositions/${c}/order`, value: Object.keys(layers) },
          ...(T.S.doc.peek().assets.sine ? [] : [{ op: 'add', path: '/assets/sine', value: { type: 'audio', src: wav, name: 'sine' } }]),
        ]);
        const samples = async () => { const b = await T.mixAudio({ master: false }); return b.getChannelData(0) as Float32Array; };
        // twenty pieces, each from somewhere in the middle of the file, a little silence between them
        const pieces: Record<string, unknown> = {};
        for (let k = 0; k < 20; k++) pieces[`p${k}`] = { type: 'audio', in: 0.1 + k * 0.18, out: 0.1 + k * 0.18 + 0.13, props: { audio: 'sine', start: 0.0123 + k * 0.137 } };
        reset(pieces);
        const cut = await samples();
        let worst = 0;
        for (let i = 1; i < cut.length; i++) worst = Math.max(worst, Math.abs(cut[i] - cut[i - 1]));

        const slope = 2 * Math.PI * f * amp / rate;
        // the same file cut in two and laid end to end, against it whole
        reset({ whole: { type: 'audio', in: 0, out: 2, props: { audio: 'sine' } } });
        const whole = await samples();
        reset({ a: { type: 'audio', in: 0, out: 1, props: { audio: 'sine' } }, b: { type: 'audio', in: 1, out: 2, props: { audio: 'sine', start: 1 } } });
        const halves = await samples();
        let apart = 0;
        for (let i = 0; i < Math.min(whole.length, halves.length); i++) apart = Math.max(apart, Math.abs(whole[i] - halves[i]));
        // a loop of an odd length: its wrap
        reset({ l: { type: 'audio', in: 0, out: 2, props: { audio: 'sine', start: 0.5, loop: true, loopEnd: 0.5 + 0.1234 } } });
        const loop = await samples();
        let wrap = 0;
        for (let i = 2000; i < rate * 1.9; i++) wrap = Math.max(wrap, Math.abs(loop[i] - loop[i - 1]));
        return { worst, slope, apart, wrap };
      });
      expect(out.worst).toBeLessThanOrEqual(1.5 * out.slope);
      expect(out.apart).toBeLessThanOrEqual(1 / 32768);
      expect(out.wrap).toBeLessThanOrEqual(1.5 * out.slope);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
