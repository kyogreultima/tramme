// Recording the screen and the camera (plan N11), Chrome's fake camera and its own screen standing in: both
// recorded at once and laid at the playhead, the screen filling the frame, the camera in a corner over it, each
// on its own track and in step. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const FAKE = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--auto-select-desktop-capture-source=Entire screen', '--auto-accept-this-tab-capture'];

describe.skipIf(!CHROME)('recording the screen and the camera', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('records both at once and lays them in step at the playhead', async () => {
    const p = await openProject(editor.url, { width: 320, height: 180, duration: 10 }, { width: 1400, height: 900, touch: false }, { args: FAKE });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => { const T = (window as any).__tramme; T.setTime(1); });
      await page.click('[data-prompter-open]');
      await page.waitForSelector('[data-record-source]');
      // both: the screen with the camera over it
      const both = await page.$$('[data-record-source] button');
      await both[2].click();
      await page.waitForSelector('[data-record-source="both"]');
      await page.click('[data-prompter-record]');
      await page.waitForSelector('[data-prompter-stop]', { timeout: 20_000 });
      await sleep(2000);
      await page.click('[data-prompter-stop]');
      await page.waitForFunction(() => { const T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return Object.values(c.layers).filter((l: any) => l.type === 'video').length >= 2; }, { timeout: 60_000 });
      const laid = await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()];
        return Object.entries(c.layers).filter(([, l]: any) => l.type === 'video').map(([id, l]: any) => ({ id, in: l.in, out: l.out, track: l.track, scale: l.transform?.scale, video: l.props.video, src: T.S.doc.peek().assets[l.props.video]?.src }));
      });
      const screen = laid.find((l) => /screen-/.test(l.src)), camera = laid.find((l) => /camera-/.test(l.src));
      expect(screen, JSON.stringify(laid)).toBeTruthy();
      expect(camera, JSON.stringify(laid)).toBeTruthy();
      // at the playhead, in step within a few frames, the camera in a corner
      expect(Math.abs(screen!.in - 1)).toBeLessThan(0.2);
      expect(Math.abs(camera!.in - screen!.in)).toBeLessThan(0.2);
      expect(screen!.out - screen!.in).toBeGreaterThan(1);
      expect(camera!.scale[0]).toBeLessThan(1);
    } finally { await p.close(); }
  }, 180_000);
});
