// A music fitted to the film (plan M6): three versions from the clip's menu, one heard alone as a draft and given
// back, one chosen and laid as pieces joined on bars, exactly as long as the film; and the tool lengthening a music.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 20 s at 120 bpm: a kick on each beat, louder on the first of each bar, a chord held; louder from 8 s */
function song(): Uint8Array<ArrayBuffer> {
  const rate = 22050, n = rate * 20, out = Buffer.alloc(44 + n * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const t = i / rate, beat = t % 0.5, first = Math.floor(t / 0.5) % 4 === 0, loud = t >= 8 ? 1 : 0.5;
    const kick = beat < 0.12 ? Math.sin(2 * Math.PI * (60 + 90 * Math.exp(-beat * 30)) * beat) * Math.exp(-beat * 25) * (first ? 0.9 : 0.5) : 0;
    const chord = 0.08 * (Math.sin(2 * Math.PI * 220 * t) + Math.sin(2 * Math.PI * 277 * t) + Math.sin(2 * Math.PI * 330 * t));
    out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, (kick + chord) * loud)) * 32767), 44 + i * 2);
  }
  return new Uint8Array(out);
}

describe.skipIf(!CHROME)('music fitted to the film', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('offers three versions, plays one, lays the one chosen', async () => {
    const p = await openProject(editor.url, { width: 320, height: 180, duration: 12 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      expect((await fetch(`${editor.url}/api/projects/${p.id}/files/assets/song.wav`, { method: 'PUT', body: song(), headers: { 'content-type': 'audio/wav', origin: editor.url } })).ok).toBe(true);
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: '/assets/song', value: { type: 'audio', src: 'assets/song.wav', name: 'song' } },
          { op: 'add', path: `/compositions/${c}/layers/m`, value: { type: 'audio', name: 'Music', in: 0, out: 20, props: { audio: 'song', role: 'music' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'm' },
        ]);
        T.select(['m']);
      });
      await sleep(400);
      await page.click('.clip[data-layer="m"]', { button: 'right', offset: { x: 30, y: 8 } });
      await page.waitForSelector('.menu-item');
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.trim().startsWith('Fit to the film'))!).click());
      await page.waitForSelector('[data-music-fit] [data-version="3"]', { timeout: 60_000 });
      expect(await page.$$eval('[data-music-fit] .music-fit-row', (rows) => rows.length)).toBe(3);

      // heard alone as a draft, then given back
      await page.click('[data-music-fit] [data-version="1"] [data-listen]');
      await sleep(300);
      const heard = await page.evaluate(() => { const T = (window as any).__tramme, c = T.S.compId.peek(); return { solo: [...T.S.solo.peek()], playing: T.S.playing.peek(), drafted: Object.keys(T.screenDoc.peek().compositions[c].layers).filter((id) => id.startsWith('m')).length, saved: Object.keys(T.S.doc.peek().compositions[c].layers).length }; });
      expect(heard.playing).toBe(true);
      expect(heard.drafted).toBeGreaterThan(1);
      expect(heard.solo.length).toBe(heard.drafted);
      expect(heard.saved).toBe(1);

      // the third chosen: pieces laid end to end, crossed on bars, the whole as long as the film
      await page.click('[data-music-fit] [data-version="3"] [data-choose]');
      await sleep(300);
      expect(await page.$('[data-music-fit]')).toBeNull();
      const laid = await page.evaluate(() => { const T = (window as any).__tramme, c = T.S.compId.peek(), comp = T.S.doc.peek().compositions[c]; return { playing: T.S.playing.peek(), order: comp.order, layers: comp.layers }; });
      expect(laid.playing).toBe(false);
      const pieces = laid.order.filter((id: string) => id.startsWith('m')).map((id: string) => laid.layers[id]);
      expect(pieces.length).toBeGreaterThan(1);
      expect(pieces[0].in).toBe(0);
      expect(pieces.at(-1).out).toBeCloseTo(12, 3);
      for (let i = 1; i < pieces.length; i++) {
        expect(pieces[i].in).toBeLessThan(pieces[i - 1].out);
        expect(pieces[i].props.fadeCurve).toBe('equalPower');
      }

      // the tool lengthens a music: a part played again, as long as asked
      const longer = await page.evaluate(async () => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('again', [
          { op: 'replace', path: `/compositions/${c}/layers`, value: { m: { type: 'audio', name: 'Music', in: 0, out: 20, props: { audio: 'song', role: 'music' } } } },
          { op: 'replace', path: `/compositions/${c}/order`, value: ['m'] },
        ]);
        const run = T.callTool('use_tool', { name: 'fit_music', input: { layer: 'm', length: 31 } });
        for (;;) {
          const step = await run.next();
          if (step.done) throw new Error(JSON.stringify(step.value).slice(0, 400));
          if (step.value.type !== 'proposal') continue;
          T.decided(step.value.id);
          T.commit('fit', step.value.ops);
          break;
        }
        const comp = T.S.doc.peek().compositions[c];
        return comp.order.map((id: string) => comp.layers[id]);
      });
      expect(longer.length).toBeGreaterThan(1);
      expect(longer.at(-1).out).toBeCloseTo(31, 3);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 240_000);
});
