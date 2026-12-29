// The dynamics of a sound (plan M4): what the export mixes follows the panel's curve (a compressor, a parallel
// one, a limiter that lets no sample past its ceiling, a track's limiter), and the panel turns stages on, sets them,
// and shows the reduction while the sound plays. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { defaultDynamics, staticCurveDb, type Dynamics } from '@tramme/core';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const stage = <K extends keyof Dynamics>(k: K, v: Partial<Dynamics[K]>): Dynamics => { const d = defaultDynamics(); d[k] = { ...d[k], ...v, on: true }; return d; };

describe.skipIf(!CHROME)('dynamics', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('mixes what the panel draws, and is set from the panel', async () => {
    const p = await openProject(editor.url, { width: 320, height: 180, duration: 3 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(async () => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), rate = 48000, n = rate * 2;
        const bytes = new DataView(new ArrayBuffer(44 + n * 2));
        const str = (o: number, s: string) => [...s].forEach((ch, i) => bytes.setUint8(o + i, ch.charCodeAt(0)));
        str(0, 'RIFF'); bytes.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt '); bytes.setUint32(16, 16, true); bytes.setUint16(20, 1, true); bytes.setUint16(22, 1, true);
        bytes.setUint32(24, rate, true); bytes.setUint32(28, rate * 2, true); bytes.setUint16(32, 2, true); bytes.setUint16(34, 16, true); str(36, 'data'); bytes.setUint32(40, n * 2, true);
        for (let i = 0; i < n; i++) bytes.setInt16(44 + i * 2, Math.round(Math.sin((2 * Math.PI * 1000 * i) / rate) * 0.5 * 32767), true);
        const wav = await new Promise<string>((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.readAsDataURL(new Blob([bytes.buffer], { type: 'audio/wav' })); });
        T.commit('setup', [
          { op: 'add', path: '/assets/sine', value: { type: 'audio', src: wav, name: 'sine' } },
          { op: 'add', path: `/compositions/${c}/layers/s`, value: { type: 'audio', name: 'Sine', in: 0, out: 2, props: { audio: 'sine', compress: 0.3 } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 's' },
        ]);
      });
      // the peak of the mix in its second half, dB, and its loudest sample
      const mix = (dynamics: Dynamics | null) => page.evaluate(async (dynamics) => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('dyn', [{ op: 'add', path: `/compositions/${c}/layers/s/props/dynamics`, value: dynamics }]);
        const b = await T.mixAudio({ master: false }), d = b.getChannelData(0) as Float32Array;
        let pk = 0, top = 0;
        for (let i = 0; i < d.length; i++) { top = Math.max(top, Math.abs(d[i])); if (i > b.sampleRate && i < 1.9 * b.sampleRate) pk = Math.max(pk, Math.abs(d[i])); }
        return { peakDb: 20 * Math.log10(pk), top };
      }, dynamics);
      const base = (await mix(defaultDynamics())).peakDb;
      expect(base).toBeCloseTo(-6.02, 0);
      for (const d of [stage('compressor', { threshold: -20, ratio: 4, knee: 0 }), stage('compressor', { threshold: -24, ratio: 10, knee: 6, makeup: 4, mix: 0.5 }), stage('expander', { threshold: -3, ratio: 2 })])
        expect((await mix(d)).peakDb).toBeCloseTo(staticCurveDb(d, base), 0);
      const limited = await mix(stage('limiter', { ceiling: -12 }));
      // the shared room sound the composition adds beside each clip comes after the clip's limiter: a hair over (0.2 dB at most)
      expect(limited.top).toBeLessThanOrEqual(Math.pow(10, -11.8 / 20));
      expect(limited.top).toBeGreaterThan(Math.pow(10, -12.5 / 20));

      // a track's limiter, on a sequence
      const track = await page.evaluate(async () => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('track', [
          { op: 'add', path: `/compositions/${c}/layers/s/props/dynamics`, value: null },
          { op: 'add', path: `/compositions/${c}/kind`, value: 'sequence' },
          { op: 'add', path: `/compositions/${c}/tracks`, value: [{ id: 'A1', kind: 'audio', effects: [{ kind: 'limiter', ceiling: -15, release: 50 }] }] },
          { op: 'add', path: `/compositions/${c}/layers/s/track`, value: 'A1' },
          { op: 'remove', path: `/compositions/${c}/layers/s/props/compress` },
        ]);
        const b = await T.mixAudio({ master: false }), d = b.getChannelData(0) as Float32Array;
        let top = 0;
        for (const x of d) top = Math.max(top, Math.abs(x));
        T.commit('back', [
          { op: 'remove', path: `/compositions/${c}/tracks` }, { op: 'remove', path: `/compositions/${c}/kind` }, { op: 'remove', path: `/compositions/${c}/layers/s/track` },
          { op: 'remove', path: `/compositions/${c}/layers/s/props/dynamics` }, { op: 'add', path: `/compositions/${c}/layers/s/props/compress`, value: 0.3 },
        ]);
        return top;
      });
      expect(track).toBeLessThanOrEqual(Math.pow(10, -15 / 20) + 1e-4);

      // the panel: the older Compress amount shown as the compressor, its threshold set, a limiter turned on
      await page.evaluate(() => (window as any).__tramme.select(['s']));
      await page.waitForSelector('[data-dynamics] [data-stage="compressor"].on');
      const props = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.s.props; });
      const field = await page.$('[data-dynamics] [data-stage="compressor"] input');
      await field!.click({ count: 3 });
      await field!.type('-30');
      await page.keyboard.press('Enter');
      await sleep(250);
      let now = await props();
      expect(now.compress).toBeUndefined();
      expect(now.dynamics.compressor).toMatchObject({ on: true, threshold: -30, ratio: 5 });
      await page.click('[data-dynamics] [data-stage="limiter"] .toggle');
      await sleep(250);
      now = await props();
      expect(now.dynamics.limiter.on).toBe(true);
      const curve = await page.$eval('[data-dynamics-curve]', (e) => e.getAttribute('d'));
      expect(curve).toMatch(/^M0\.0 /);

      // the reduction shows while the sound plays
      await page.evaluate(() => { const T = (window as any).__tramme; T.setTime(0); T.S.loop.value = true; T.S.playing.value = true; });
      let seen = 0;
      for (let i = 0; i < 30 && seen > -1; i++) { await sleep(100); seen = Number(await page.$eval('[data-dynamics] .dyn-fill', (e) => e.getAttribute('data-reduction'))); }
      expect(seen).toBeLessThan(-1);
      await page.evaluate(() => { (window as any).__tramme.S.playing.value = false; });
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 240_000);
});
