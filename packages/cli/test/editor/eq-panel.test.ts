// The graphic equaliser (plan M3): what the mixer plays is what the panel draws (a sine through each kind of band,
// mixed as the export mixes it, moves by the curve's amount at its frequency), and the panel's band, listen,
// preset and flat controls. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { activeBands, eqResponseDb, presetBands, type EqBand } from '@tramme/core';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('graphic equaliser', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('plays what it draws, and is set with the mouse', async () => {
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
        for (let i = 0; i < n; i++) bytes.setInt16(44 + i * 2, Math.round(Math.sin((2 * Math.PI * 1000 * i) / rate) * 0.1 * 32767), true);
        const wav = await new Promise<string>((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.readAsDataURL(new Blob([bytes.buffer], { type: 'audio/wav' })); });
        T.commit('setup', [
          { op: 'add', path: '/assets/sine', value: { type: 'audio', src: wav, name: 'sine' } },
          { op: 'add', path: `/compositions/${c}/layers/s`, value: { type: 'audio', name: 'Sine', in: 0, out: 2, props: { audio: 'sine', eqLow: 3 } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 's' },
        ]);
      });
      // the level of the 1 kHz sine in the mix, dB
      const level = (eq: EqBand[] | null) => page.evaluate(async (eq) => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('eq', [{ op: 'add', path: `/compositions/${c}/layers/s/props/eq`, value: eq }, { op: 'add', path: `/compositions/${c}/layers/s/props/eqLow`, value: 0 }]);
        const b = await T.mixAudio({ master: false }), d = b.getChannelData(0) as Float32Array;
        let sq = 0, k = 0;
        for (let i = Math.round(0.5 * b.sampleRate); i < Math.round(1.5 * b.sampleRate); i++) { sq += d[i] * d[i]; k++; }
        return 10 * Math.log10(sq / k);
      }, eq);
      const base = await level(null);
      const bell: EqBand = { type: 'bell', frequency: 1000, gain: 6, q: 1, on: true };
      const sharp: EqBand = { type: 'lowpass', frequency: 1000, gain: 0, q: 2, on: true };
      const shelf: EqBand = { type: 'highshelf', frequency: 1500, gain: 8, q: 0.707, on: true };
      const off: EqBand = { ...bell, gain: 9, on: false };
      for (const eq of [[bell], [sharp], [shelf], [off, bell], presetBands('clearVoice'), presetBands('roomForVoice')]) {
        expect(await level(eq) - base).toBeCloseTo(eqResponseDb(activeBands(eq), 1000), 0);
        expect(Math.abs(await level(eq) - base - eqResponseDb(activeBands(eq), 1000))).toBeLessThan(0.3);
      }

      // the panel: the former Low amount read into the low shelf, a bell dragged up and along
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('back', [{ op: 'remove', path: `/compositions/${c}/layers/s/props/eq` }, { op: 'add', path: `/compositions/${c}/layers/s/props/eqLow`, value: 3 }]);
        T.select(['s']);
      });
      await page.waitForSelector('[data-eq] .eq-dot[data-band="2"]');
      const props = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.s.props; });
      await page.$eval('[data-eq] .eq-dot[data-band="2"]', (e) => e.scrollIntoView({ block: 'center' }));
      const dot = (await (await page.$('[data-eq] .eq-dot[data-band="2"]'))!.boundingBox())!;
      await page.mouse.move(dot.x + dot.width / 2, dot.y + dot.height / 2);
      await page.mouse.down();
      await page.mouse.move(dot.x + dot.width / 2 + 40, dot.y + dot.height / 2 - 25, { steps: 5 });
      await page.mouse.up();
      await sleep(250);
      let now = await props();
      expect(now.eqLow).toBeUndefined();
      expect(now.eq[1]).toMatchObject({ type: 'lowshelf', gain: 3 });
      expect(now.eq[2].gain).toBeGreaterThan(2);
      expect(now.eq[2].frequency).toBeGreaterThan(400);

      // a band heard alone: the layer plays by itself through the band's range, until the button is pressed again
      await page.click('[data-eq] [data-listen]');
      await sleep(150);
      expect(await page.evaluate(() => { const T = (window as any).__tramme; return [...T.S.solo.peek()]; })).toEqual(['s']);
      expect(await page.evaluate(() => { const T = (window as any).__tramme; return T.screenDoc.peek().compositions[T.S.compId.peek()].layers.s.props.eq.map((b: { type: string }) => b.type); })).toEqual(['highpass', 'highpass', 'lowpass', 'lowpass']);
      await page.click('[data-eq] [data-listen]');
      await sleep(150);
      expect(await page.evaluate(() => [...(window as any).__tramme.S.solo.peek()])).toEqual([]);
      expect((await props()).eq).toEqual(now.eq);

      // a preset, then flat
      await page.click('[data-eq] button.select');
      await page.waitForSelector('.menu-item');
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.trim().startsWith('Remove the rumble'))!).click());
      await sleep(200);
      now = await props();
      expect(now.eq[0]).toMatchObject({ type: 'highpass', frequency: 100, on: true });
      await page.click('[data-eq] [data-eq-flat]');
      await sleep(200);
      expect(activeBands((await props()).eq)).toEqual([]);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 240_000);
});
