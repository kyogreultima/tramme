// A web scene's code edited in the inspector (plan N17.5): saved with Ctrl+S, the file is written, a script that
// does not parse is named at its line, and a scene added from the menu starts from a starter (plan N17.3).
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('a web scene in the editor', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('edits its code, names a broken line, and starts a new scene from a starter', async () => {
    const p = await openProject(editor.url, { width: 320, height: 180, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      const put = (path: string, text: string) => fetch(`${editor.url}/api/projects/${p.id}/files/${path}`, { method: 'PUT', body: text, headers: { origin: editor.url } });
      expect((await put('scenes/hello/scene.json', '{"duration":2,"size":[320,180],"entry":"index.html","parameters":{}}')).ok).toBe(true);
      expect((await put('scenes/hello/index.html', '<!doctype html>\n<p>hello</p>\n<script type="module">\nconst a = 1;\n</script>\n')).ok).toBe(true);
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, at = `/compositions/${T.S.compId.peek()}`;
        T.commit('scene', [{ op: 'add', path: `${at}/layers/scene`, value: { type: 'webscene', name: 'Hello', transform: { position: [160, 90] }, props: { folder: 'scenes/hello', frames: [], fps: 25, size: [320, 180] } } }, { op: 'replace', path: `${at}/order`, value: ['scene'] }]);
        T.select(['scene']);
      });
      const area = await page.waitForSelector('[data-scene-code]', { timeout: 15_000 });
      await area!.click();
      await page.evaluate(() => { const el = document.querySelector<HTMLTextAreaElement>('[data-scene-code]')!; el.setSelectionRange(el.value.indexOf('const a = 1;'), el.value.indexOf('const a = 1;') + 'const a = 1;'.length); });
      await page.keyboard.type('const a = ;');
      await page.keyboard.down('Control'); await page.keyboard.press('s'); await page.keyboard.up('Control');
      await page.waitForSelector('[data-scene-problem="4"]', { timeout: 10_000 });
      expect(await (await fetch(`${editor.url}/api/projects/${p.id}/files/scenes/hello/index.html`)).text()).toContain('const a = ;');
      // a new scene from the menu: a starter's files written, a layer showing them
      await page.evaluate(() => { (window as any).__tramme.select([]); });
      await page.click('[data-tour="left-tab-layers"]');
      await page.click('.left-head button[title="Add a layer"]');
      const pick = async (label: string) => {
        await page.waitForFunction((l) => [...document.querySelectorAll('.menu .menu-item')].some((x) => x.textContent?.trim().startsWith(l)), { timeout: 10_000 }, label);
        await page.evaluate((l) => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((x) => x.textContent?.trim().startsWith(l))!.click(), label);
      };
      await pick('Web scene');
      await pick('Lower third');
      await page.waitForFunction(() => { const T = (window as any).__tramme; return Object.values(T.S.doc.peek().compositions[T.S.compId.peek()].layers).some((l: any) => l.type === 'webscene' && l.props.folder === 'scenes/lower-third'); }, { timeout: 15_000 });
      await sleep(300);
      const json = await (await fetch(`${editor.url}/api/projects/${p.id}/files/scenes/lower-third/scene.json`)).json();
      expect(Object.keys(json.parameters)).toEqual(['name', 'role', 'color']);
    } finally { await p.close(); }
  }, 180_000);
});
