// "Watch it as a viewer", in the real editor (plan R8): over a film drawn for real, the picture left empty, a jump
// that is no cut and the same entrance on every layer are told from computed figures, without a model.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('watching as a viewer', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('tells what a person sees at once', async () => {
    const p = await openProject(editor.url, { width: 640, height: 360, duration: 6 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ view: 'atelier', language: 'en' })); });
      await p.open();
      const text = await page.evaluate(async () => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), at = `/compositions/${c}`;
        const word = (id: string, x: number, from: number) => ({ type: 'text', name: id, in: from, out: 6, transform: { position: { $v: [x, 180], $mod: [{ type: 'motion', role: 'in', kind: 'rise', duration: 0.4 }] } }, props: { text: id, size: 40, color: '#ffffff' } });
        const ops: any[] = [];
        // four words from 3 s: the first three seconds hold nothing
        ['One', 'Two', 'Three', 'Four'].forEach((w, i) => { ops.push({ op: 'add', path: `${at}/layers/${w}`, value: word(w, 100 + i * 140, 3) }, { op: 'add', path: `${at}/order/-`, value: w }); });
        // a block that leaps across the frame between two keys a frame apart, in the middle of its life
        ops.push({ op: 'add', path: `${at}/layers/block`, value: { type: 'shape.rect', name: 'Block', in: 3, out: 6, transform: { position: { $k: [{ t: 4.5, v: [80, 300], ease: 'hold' }, { t: 4.52, v: [560, 60] }] } }, props: { size: [120, 120], fill: '#ff3366' } } }, { op: 'add', path: `${at}/order/-`, value: 'block' });
        if (!T.commit('setup', ops)) return 'not committed';
        const run = T.callTool('use_tool', { name: 'viewer', input: {} });
        for (;;) { const step = await run.next(); if (step.done) return step.value.content.map((x: any) => x.text ?? '').join('\n'); }
      });
      expect(text).toMatch(/Empty picture from 0\.00 s to 3\.00 s/);
      expect(text).toMatch(/A jump at 4\.75 s/);
      expect(text).toMatch(/The same entrance \("rise"\) on 4 of the 4 layers/);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 300_000);
});
