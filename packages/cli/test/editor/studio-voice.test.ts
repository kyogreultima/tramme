// The studio voice (plan M8): a voice with a 50 Hz hum, clicks and clipped peaks is repaired, cleaned, shaped and
// levelled in one go; the hum is gone from the cleaned file; the before/after plays the voice as it was.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function voice(): Uint8Array<ArrayBuffer> {
  const rate = 48000, n = rate * 4, out = Buffer.alloc(44 + n * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const t = i / rate, talking = (t > 0.5 && t < 1.8) || (t > 2.3 && t < 3.6);
    let v = talking ? 0.5 * (0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * t)) * [1, 2, 3, 4, 5, 6].reduce((s, h) => s + Math.sin(2 * Math.PI * 160 * h * t) / h, 0) / 2.4 : 0;
    v += 0.04 * (Math.sin(2 * Math.PI * 50 * t) + 0.5 * Math.sin(2 * Math.PI * 100 * t) + 0.3 * Math.sin(2 * Math.PI * 150 * t));
    if (i % 23_000 === 1000) v += 0.6;
    out.writeInt16LE(Math.round(Math.max(-0.7, Math.min(0.7, v)) * 32767), 44 + i * 2);
  }
  return new Uint8Array(out);
}

describe.skipIf(!CHROME)('studio voice', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('repairs, cleans, shapes and levels a voice, and compares it with before', async () => {
    const p = await openProject(editor.url, { width: 320, height: 180, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      expect((await fetch(`${editor.url}/api/projects/${p.id}/files/assets/voice.wav`, { method: 'PUT', body: voice(), headers: { 'content-type': 'audio/wav', origin: editor.url } })).ok).toBe(true);
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      const out = await page.evaluate(async () => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: '/assets/voice', value: { type: 'audio', src: 'assets/voice.wav', name: 'voice' } },
          { op: 'add', path: `/compositions/${c}/layers/v`, value: { type: 'audio', name: 'Voice', in: 0, out: 4, props: { audio: 'voice', role: 'voice', compress: 0.2 } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'v' },
        ]);
        const gen = T.callTool('use_tool', { name: 'studio_voice', input: { layer: 'v' } });
        let text = '';
        for (;;) {
          const step = await gen.next();
          if (step.done) { text = JSON.stringify(step.value).slice(0, 600); break; }
          if (step.value.type !== 'proposal') continue;
          T.decided(step.value.id);
          T.commit('studio', step.value.ops);
        }
        const doc = T.S.doc.peek();
        return { text, props: doc.compositions[c].layers.v.props, clean: doc.assets['clean-voice'], link: doc.assets.voice.clean };
      });
      expect(out.link).toBe('clean-voice');
      expect(out.clean.madeBy.join(' ')).toContain('hum-auto');
      expect(out.text).toContain('50 Hz hum');
      expect(out.text).toMatch(/click/);
      expect(out.props).toMatchObject({ clean: 1, eq: expect.any(Array), dynamics: { compressor: { on: true }, deesser: { on: true }, limiter: { on: true } }, studioBefore: { compress: 0.2, eq: null } });
      expect(out.props.compress).toBeUndefined();
      expect(typeof out.props.gain).toBe('number');

      // the hum is gone from the cleaned file: its 50 Hz level against the original's
      const hum = await page.evaluate(async () => {
        const at = async (src: string) => {
          const T = (window as any).__tramme, url = new URL(src, new URL(T.S.docUrl.peek(), location.href)).href;
          const b = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await (await fetch(url)).arrayBuffer()), d = b.getChannelData(0);
          let re = 0, im = 0;
          const from = Math.round(0.1 * 48000), to = Math.round(0.45 * 48000);
          for (let i = from; i < to; i++) { const w = (2 * Math.PI * 50 * i) / 48000; re += d[i] * Math.cos(w); im -= d[i] * Math.sin(w); }
          return 20 * Math.log10((2 * Math.hypot(re, im)) / (to - from));
        };
        const doc = (window as any).__tramme.S.doc.peek();
        return { before: await at(doc.assets.voice.src), after: await at(doc.assets['clean-voice'].src) };
      });
      expect(hum.after - hum.before).toBeLessThan(-20);

      // the before/after: the voice as it was, while the button is on
      await page.evaluate(() => (window as any).__tramme.select(['v']));
      await page.waitForSelector('[data-studio] [data-studio-compare]');
      await page.click('[data-studio] [data-studio-compare]');
      await sleep(200);
      const shown = await page.evaluate(() => { const T = (window as any).__tramme; return T.screenDoc.peek().compositions[T.S.compId.peek()].layers.v.props; });
      expect(shown.eq).toBeUndefined();
      expect(shown.dynamics).toBeUndefined();
      expect(shown.compress).toBe(0.2);
      expect(shown.clean).toBeUndefined();
      await page.click('[data-studio] [data-studio-compare]');
      await sleep(200);
      expect(await page.evaluate(() => { const T = (window as any).__tramme; return T.screenDoc.peek().compositions[T.S.compId.peek()].layers.v.props.clean; })).toBe(1);
      expect(await page.$('[data-studio] [data-studio-run]')).not.toBeNull();
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 240_000);
});
