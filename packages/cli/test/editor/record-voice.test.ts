// Recording a voice-over (plan M11), Chrome's fake microphone standing in: the microphone's level heard before
// the take, the film played a second before it starts at the playhead, the script shown with the shots while it
// records, a second take over the same passage kept with the first, and the first used again from the inspector.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const FAKE_MIC = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'];

describe.skipIf(!CHROME)('recording a voice-over', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('hears the microphone, picks up from a pre-roll, shows the script and keeps the takes', async () => {
    const p = await openProject(editor.url, { width: 320, height: 180, duration: 10 }, { width: 1400, height: 900, touch: false }, { args: FAKE_MIC });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme;
        T.commit('script', [{ op: 'add', path: '/meta/script', value: 'The first sentence is said here. The second one comes with the next shot.' }]);
      });

      // the setup: the fake microphone's beeps move the meter; the settings kept
      await page.click('[data-record-setup-open]');
      await page.waitForSelector('[data-record-setup] [data-input-level]');
      await page.waitForFunction(() => Number(document.querySelector('[data-input-level]')!.getAttribute('data-input-level')) > -60, { timeout: 15_000 });
      await page.evaluate(() => (window as any).__tramme.setPrefs({ preRoll: 1 }));
      await page.keyboard.press('Escape');

      // a take at 2 s, the film playing from 1 s: the script's sentence shown while it records
      const take = async () => {
        await page.evaluate(() => { const T = (window as any).__tramme; T.S.playing.value = false; T.setTime(2); });
        await page.click('[data-tour="record"]');
        await page.waitForFunction(() => (window as any).__tramme.S.playing.peek(), { timeout: 10_000 });
        await page.waitForFunction(() => /said here/.test(document.querySelector('[data-record-script] .now')?.textContent ?? ''), { timeout: 10_000 });
        // the pre-roll: the film played from before the playhead
        await page.waitForFunction(() => /recording/i.test(document.querySelector('.rec-state')?.textContent ?? ''), { timeout: 10_000 });
        await sleep(1500);
        await page.click('[data-tour="record"]');
        await page.waitForFunction(() => !document.querySelector('.rec-state'), { timeout: 30_000 });
      };
      await take();
      const first = await page.evaluate(() => { const T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return Object.entries(c.layers).filter(([, l]: any) => l.props?.role === 'voice').map(([id, l]: any) => ({ id, in: l.in, audio: l.props.audio })); });
      expect(first.length).toBe(1);
      expect(first[0].in).toBeCloseTo(2, 1);

      // a second take over the passage: one clip, the first take kept with it
      await take();
      const second = await page.evaluate(() => { const T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return Object.entries(c.layers).filter(([, l]: any) => l.props?.role === 'voice').map(([id, l]: any) => ({ id, audio: l.props.audio, takes: l.props.takes })); });
      expect(second.length).toBe(1);
      expect(second[0].audio).not.toBe(first[0].audio);
      expect(second[0].takes.map((x: any) => x.asset)).toEqual([first[0].audio]);

      // the first take used again from the inspector
      await page.evaluate((id) => (window as any).__tramme.select([id]), second[0].id);
      await page.waitForSelector(`[data-voice-takes] [data-take="${first[0].audio}"] [data-use-take]`, { timeout: 10_000 });
      await page.click(`[data-voice-takes] [data-take="${first[0].audio}"] [data-use-take]`);
      await sleep(200);
      expect(await page.evaluate((id) => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers[id].props.audio; }, second[0].id)).toBe(first[0].audio);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 240_000);
});
