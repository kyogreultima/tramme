// A tool's error in the person's words (plan R1): run from the « / » menu with nothing to work on, a tool says in
// French what to do, not the sentence written for the model. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the errors of the menu', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('are said in French with what to do', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), language: 'fr' })); });
      await p.open();
      const said = await page.evaluate(async () => {
        const out: string[] = [];
        for await (const x of (window as any).__tramme.runTool('detach', {})) if (x.type === 'error') out.push(x.message);
        return out;
      });
      expect(said).toEqual(['Sélectionnez l’instance de composant à détacher, dans les calques ou dans l’image, puis réessayez.']);
    } finally { await p.close(); }
  }, 240_000);
});
