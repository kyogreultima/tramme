// The voice-over by scene (plan M13), the provider answered by the test (no paid call): the words of each scene,
// a word said another way, the cost told, one sentence made and heard alone, the rest made and laid from their
// scenes with captions following them, a sentence made again alone, and the speed set on the clips.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { HTTPRequest } from 'puppeteer-core';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** a tone as long as the words: 60 ms a character */
function wav(text: string): Buffer {
  const rate = 24000, n = Math.round(rate * 0.06 * text.length), out = Buffer.alloc(44 + n * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) out.writeInt16LE(Math.round(0.2 * Math.sin(2 * Math.PI * 200 * i / rate) * 32767), 44 + i * 2);
  return out;
}

describe.skipIf(!CHROME)('the voice-over by scene', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('makes each sentence alone, lays them by scene with captions, and makes one again', async () => {
    const p = await openProject(editor.url, { width: 640, height: 360, duration: 12 });
    try {
      const { page } = p;
      const said: string[] = [];
      await page.setRequestInterception(true);
      page.on('request', (r: HTTPRequest) => {
        const url = r.url();
        if (url.includes('/api/voices')) { void r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ voices: [{ id: 'alloy', name: 'Alloy', provider: 'openai', source: 'built-in' }, { id: 'nova', name: 'Nova', provider: 'openai', source: 'built-in' }] }) }); return; }
        if (url.includes('/api/generate') && r.method() === 'POST') {
          const ask = JSON.parse(r.postData() ?? '{}');
          said.push(ask.prompt);
          void r.respond({ status: 200, contentType: 'audio/wav', headers: { 'x-tramme-provider': 'openai', 'x-tramme-model': 'test', 'x-tramme-voice': ask.voice }, body: wav(ask.prompt) });
          return;
        }
        void r.continue();
      });
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en', confirmPaid: false })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      // two shots: 0 to 6 s, 6 to 12 s
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('shots', [
          { op: 'add', path: `/compositions/${c}/tracks`, value: [{ id: 'V1', kind: 'video' }] },
          { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', track: 'V1', in: 0, out: 6, props: { size: [100, 100], fill: '#fff' } } },
          { op: 'add', path: `/compositions/${c}/layers/b`, value: { type: 'shape.rect', track: 'V1', in: 6, out: 12, props: { size: [100, 100], fill: '#fff' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'b' },
        ]);
      });
      await page.click('[aria-label="Voice-over from words"]');
      await page.waitForSelector('[data-voice-script-open]', { timeout: 10_000 });
      await page.$eval('[data-voice-script-open]', (b) => (b as HTMLElement).click());
      await page.waitForSelector('[data-voice-script] [data-scene="1"] textarea', { timeout: 10_000 });
      await page.type('[data-scene="0"] textarea', 'Welcome to Tramme. It cuts films.');
      await page.type('[data-scene="1"] textarea', 'Then it ends.');
      await page.type('[data-say-word]', 'Tramme');
      await page.type('[data-say-as]', 'Tram');
      await page.click('[data-say-add]');
      await page.waitForFunction(() => document.querySelectorAll('[data-line][data-made="no"]').length === 3);
      expect(Number(await page.$eval('[data-voice-cost]', (e) => e.getAttribute('data-voice-cost')))).toBe('Welcome to Tram.'.length + 'It cuts films.'.length + 'Then it ends.'.length);

      // one sentence made alone, heard: the word said as asked
      await page.$eval('[data-scene="0"] [data-line] button', (b) => (b as HTMLElement).click());
      await page.waitForFunction(() => document.querySelectorAll('[data-line][data-made="yes"]').length === 1, { timeout: 20_000 });
      expect(said).toEqual(['Welcome to Tram.']);

      // the rest made, laid from their scenes, captions following
      await page.click('[data-voice-make]');
      await page.waitForFunction(() => { const T = (window as any).__tramme; return (T.S.doc.peek().meta.voiceScript?.layers?.length ?? 0) === 3; }, { timeout: 30_000 });
      expect(said.slice(1)).toEqual(['It cuts films.', 'Then it ends.']);
      const laid = () => page.evaluate(() => { const T = (window as any).__tramme, d = T.S.doc.peek(), c = d.compositions[T.S.compId.peek()], s = d.meta.voiceScript; return { clips: s.layers.map((id: string) => ({ in: c.layers[id].in, out: c.layers[id].out, audio: c.layers[id].props.audio, rate: c.layers[id].props.rate })), captions: s.captions && c.layers[s.captions.layer]?.type }; });
      const one = await laid();
      // 60 ms a character: 0.96 s, then 0.84 s; the second scene from 6 s
      expect(one.clips.map((x: any) => [Number(x.in.toFixed(2)), Number(x.out.toFixed(2))])).toEqual([[0, 0.96], [0.96, 1.8], [6, 6.78]]);
      expect(one.captions).toBe('captions');

      // the second sentence made again alone: the others keep their sound
      await page.evaluate(() => (document.querySelectorAll('[data-scene="0"] [data-line]')[1].querySelector('[data-line-again]') as HTMLElement).click());
      await page.waitForFunction((n) => (window as any).__tramme.S.doc.peek().meta.voiceScript.layers.length === 3 && (window as any).__tramme.S.doc.peek().meta.voiceScript.made && Object.keys((window as any).__tramme.S.doc.peek().assets).filter((a) => a.startsWith('voice-')).length > n, { timeout: 30_000 }, 3);
      await sleep(300);
      expect(said.length).toBe(4);
      expect(said[3]).toBe('It cuts films.');
      const two = await laid();
      expect(two.clips[0].audio).toBe(one.clips[0].audio);
      expect(two.clips[2].audio).toBe(one.clips[2].audio);
      expect(two.clips[1].audio).not.toBe(one.clips[1].audio);

      // faster: laid again at 1.25 for nothing
      await page.$eval('[data-voice-speed]', (e) => { const i = e as HTMLInputElement; i.value = '1.25'; i.dispatchEvent(new Event('input', { bubbles: true })); });
      await page.click('[data-voice-make]');
      await page.waitForFunction(() => { const T = (window as any).__tramme, d = T.S.doc.peek(), c = d.compositions[T.S.compId.peek()]; return d.meta.voiceScript.layers.every((id: string) => c.layers[id]?.props.rate === 1.25); }, { timeout: 20_000 });
      expect(said.length).toBe(4);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 300_000);
});
