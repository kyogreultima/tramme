// The GLSL code editor in the inspector (plan H15.2): the code in colour, the line of a compile error marked with its
// message, an example put in from the list. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the code editor', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('colours the code, marks a mistake at its line, and puts an example in', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/r`, value: { type: 'shape.rect', transform: { position: [640, 360] }, props: { size: [400, 300], fill: '#204080' }, effects: [{ id: 'e', type: 'fx.code', props: { code: 'vec4 effect(vec2 uv) {\n  vec4 c = texture(uImage, uv);\n  return nothing;\n}' } }] } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'r' },
        ]);
        T.select(['r']);
      });
      await page.waitForSelector('.code-field .tok-type', { timeout: 15_000 });
      expect(await page.evaluate(() => document.querySelector('.code-field .tok-builtin')?.textContent)).toBe('texture');
      // the preview draws it, fails, and the editor marks the third line with the words of the error
      await page.waitForSelector('.code-field .code-line.bad', { timeout: 20_000 });
      const bad = await page.evaluate(() => [...document.querySelectorAll('.code-field .code-line')].findIndex((l) => l.classList.contains('bad')));
      expect(bad).toBe(2);
      expect(await page.evaluate(() => document.querySelector('.code-editor [role="alert"]')?.textContent)).toMatch(/^Line 3: .*nothing/);
      // an example from the list replaces the code, and the mistake is gone
      await page.click('.code-examples button.select');
      await page.waitForFunction(() => [...document.querySelectorAll('.menu-item[role="option"]')].some((x) => x.textContent?.includes('Duotone')), { timeout: 5_000 });
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.menu-item[role="option"]')].find((x) => x.textContent?.includes('Duotone'))!.click());
      await page.waitForFunction(() => { const T = (window as any).__tramme; return String(T.S.doc.peek().compositions[T.S.compId.peek()].layers.r.effects[0].props.code).includes('two colours'); }, { timeout: 10_000 });
      await page.waitForFunction(() => !document.querySelector('.code-field .code-line.bad'), { timeout: 20_000 });
    } finally { await p.close(); }
  }, 180_000);

  it('offers to convert Shadertoy code, keeps its licence in view, and offers the export', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/r`, value: { type: 'shape.rect', transform: { position: [640, 360] }, props: { size: [400, 300], fill: '#204080' }, effects: [{ id: 'e', type: 'fx.code', props: { code: 'void mainImage(out vec4 fragColor, in vec2 fragCoord) {\n  fragColor = vec4(fragCoord.x / iResolution.x, 0.0, 0.0, 1.0);\n}' } }] } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'r' },
        ]);
        T.select(['r']);
      });
      await page.waitForFunction(() => [...document.querySelectorAll('.code-note button')].some((b) => b.textContent === 'Convert'), { timeout: 15_000 });
      expect(await page.evaluate(() => document.querySelector('.code-licence')?.textContent)).toMatch(/CC BY-NC-SA 3\.0/);
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.code-note button')].find((b) => b.textContent === 'Convert')!.click());
      await page.waitForFunction(() => { const T = (window as any).__tramme; return String(T.S.doc.peek().compositions[T.S.compId.peek()].layers.r.effects[0].props.code).includes('vec4 effect(vec2 uv)'); }, { timeout: 10_000 });
      // converted: no longer offered, the licence still in view, the export offered
      await page.waitForFunction(() => !document.querySelector('.code-note') && !!document.querySelector('.code-licence') && [...document.querySelectorAll('.code-actions button')].some((b) => b.textContent?.includes('Export as a module')), { timeout: 10_000 });
      await page.waitForFunction(() => !document.querySelector('.code-field .code-line.bad'), { timeout: 20_000 });
    } finally { await p.close(); }
  }, 180_000);
});
