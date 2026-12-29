// Ducking with no transcript (plan M5): the voice layers are listened to, the music is lowered where the voice is
// heard (ahead of it when asked), and the volume curve it leaves is drawn on the clip and dragged by its keys.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('ducking without a transcript', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('lowers the music where the voice is heard, and the curve is dragged in the timeline', async () => {
    const p = await openProject(editor.url, { width: 320, height: 180, duration: 5 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      const rate = 16000;
      const wav = (seconds: number, at: (t: number) => number) => {
        const n = rate * seconds, out = Buffer.alloc(44 + n * 2);
        out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 2, 40);
        for (let i = 0; i < n; i++) out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, at(i / rate))) * 32767), 44 + i * 2);
        return new Uint8Array(out);
      };
      // a voice-like sound (a buzz at 140 Hz with its harmonics, its loudness moving like syllables) from 1 to 2 s and 3 to 4 s of its file
      const talk = (t: number) => (t > 1 && t < 2) || (t > 3 && t < 4) ? 0.4 * (0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * t)) * [1, 2, 3, 4, 5].reduce((s, h) => s + Math.sin(2 * Math.PI * 140 * h * t) / h, 0) / 2.3 : 0.0005 * Math.sin(2 * Math.PI * 50 * t);
      for (const [name, body] of [['voice.wav', wav(5, talk)], ['music.wav', wav(5, (t) => 0.2 * Math.sin(2 * Math.PI * 330 * t))]] as const)
        expect((await fetch(`${editor.url}/api/projects/${p.id}/files/assets/${name}`, { method: 'PUT', body, headers: { 'content-type': 'audio/wav', origin: editor.url } })).ok).toBe(true);
      const keys = await page.evaluate(async () => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: '/assets/voice', value: { type: 'audio', src: 'assets/voice.wav', name: 'voice' } },
          { op: 'add', path: '/assets/music', value: { type: 'audio', src: 'assets/music.wav', name: 'music' } },
          { op: 'add', path: `/compositions/${c}/layers/v`, value: { type: 'audio', name: 'Voice', in: 0, out: 5, props: { audio: 'voice', role: 'voice' } } },
          { op: 'add', path: `/compositions/${c}/layers/m`, value: { type: 'audio', name: 'Music', in: 0, out: 5, props: { audio: 'music', role: 'music' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'v' },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'm' },
        ]);
        let ok = false;
        const run = T.callTool('use_tool', { name: 'duck', input: { depth: -12, attack: 0.1, release: 0.3, lead: 0.2 } });
        for (;;) {
          const step = await run.next();
          if (step.done) { if (!ok) throw new Error(JSON.stringify(step.value).slice(0, 600)); break; }
          const ev = step.value;
          if (ev.type !== 'proposal') continue;
          T.decided(ev.id);
          ok = T.commit('duck', ev.ops);
        }
        return { ok, gain: T.S.doc.peek().compositions[c].layers.m.props.gain, voice: T.S.doc.peek().compositions[c].layers.v.props.gain };
      });
      expect(keys.ok).toBe(true);
      expect(keys.voice).toBeUndefined();
      const k = keys.gain.$k as { t: number; v: number }[];
      // two dips, each down 0.2 s before the voice and back 0.3 s after it
      const low = k.filter((x) => x.v === -12);
      expect(low).toHaveLength(4);
      expect(low[0].t).toBeCloseTo(0.8, 0);
      expect(Math.abs(low[0].t - 0.8)).toBeLessThan(0.15);
      expect(Math.abs(low[1].t - 2)).toBeLessThan(0.15);
      expect(Math.abs(low[2].t - 2.8)).toBeLessThan(0.15);
      expect(Math.abs(low[3].t - 4)).toBeLessThan(0.15);
      expect(k[0].v).toBe(0);
      expect(k.at(-1)!.v).toBe(0);

      // the curve on the music clip, a key dragged down
      await page.waitForSelector('.clip[data-layer="m"] [data-gain-line] [data-gain-key="1"]');
      const dot = (await (await page.$('.clip[data-layer="m"] [data-gain-key="1"]'))!.boundingBox())!;
      const clipH = await page.$eval('.clip[data-layer="m"]', (e) => e.getBoundingClientRect().height);
      await page.mouse.move(dot.x + 4, dot.y + 4);
      await page.mouse.down();
      await page.mouse.move(dot.x + 4, dot.y + 4 + clipH * (6 / 52), { steps: 4 });
      await page.mouse.up();
      await sleep(250);
      const after = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.m.props.gain.$k; });
      expect(after[1].v).toBeCloseTo(-18, 0);
      expect(after[1].t).toBeCloseTo(k[1].t, 1);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 240_000);
});
