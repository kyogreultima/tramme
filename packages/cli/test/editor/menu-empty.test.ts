// Every tool of the « / » menu run with nothing filled in (plan R1.4), in French, on a new project: it either makes
// something or says in French what to do, never the sentence written for the model nor a crash.
// Contributors without Chrome skip it.

import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const FR = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../../../apps/editor/src/i18n/fr.json'), 'utf8')) as { toolErrors: Record<string, string> };
/** the French sentences, their values left open */
const SAID = Object.values(FR.toolErrors).map((s) => new RegExp(`^${s.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\\?\{\w+\\?\}/g, '.+')}$`));

describe.skipIf(!CHROME)('the menu with nothing filled in', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('says in French what to do', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 8 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), language: 'fr' })); });
      await p.open();
      const results: { tool: string; said: string[] }[] = await page.evaluate(async () => {
        const T = (window as any).__tramme, out: { tool: string; said: string[] }[] = [];
        const tools = T.S.registry.peek().listTools().map((x: { tool: { name: string } }) => x.tool.name).filter((n: string) => !n.includes('.'));
        for (const name of tools) {
          const said: string[] = [];
          let ended = false, timer = 0;
          const run = (async () => { for await (const x of T.runTool(name, {})) if (x.type === 'error') said.push(x.message); ended = true; })();
          await Promise.race([run, new Promise((r) => { timer = setTimeout(() => { if (!ended) said.push('NO END'); r(null); }, 60_000) as unknown as number; })]).catch((e) => said.push(`THROWN ${(e as Error).message}`));
          clearTimeout(timer);
          T.S.proposal.value = null;
          document.querySelectorAll('.modal .btn.ghost').forEach((b) => (b as HTMLElement).click());
          out.push({ tool: name, said });
        }
        return out;
      });
      const bad = results.filter((r) => r.said.some((s) => !SAID.some((re) => re.test(s)))).map((r) => `${r.tool}: ${r.said.join(' | ').slice(0, 200)}`);
      console.log(`${results.length} tools, ${results.filter((r) => r.said.length).length} said something, ${bad.length} not in French words`);
      expect(bad).toEqual([]);
    } finally { await p.close(); }
  }, 900_000);
});
