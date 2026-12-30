// The problems panel by the picture (plan R2.1): a text too small and past the edge is found once the editing rests,
// the counter says it, the list shows it in French with a small picture, "Go there" puts the playhead and the
// selection on it, "Ignore here" keeps it quiet with the project, one undo brings it back.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the problems of the film', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('finds a text too small at the edge and says it in French', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 6 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr' })); });
      await p.open();
      const count = () => page.evaluate(() => document.querySelector('.problems-btn')?.getAttribute('data-problems') ?? null);
      await page.waitForFunction(() => document.querySelector('.problems-btn')?.getAttribute('data-problems') === '0', { timeout: 30_000 });
      await page.evaluate(() => {
        const T = (window as any).__tramme, at = `/compositions/${T.S.compId.peek()}`;
        T.commit('note', [
          { op: 'add', path: `${at}/layers/note`, value: { type: 'text', name: 'Mention', in: 2, out: 5, transform: { position: [40, 700] }, props: { text: 'Offre valable jusqu’au 31 décembre', size: 14, color: '#ffffff' } } },
          { op: 'add', path: `${at}/order/-`, value: 'note' },
        ]);
      });
      await page.waitForFunction(() => Number(document.querySelector('.problems-btn')?.getAttribute('data-problems')) >= 2, { timeout: 30_000 });
      const before = Number(await count());
      await page.click('.problems-btn');
      await page.waitForSelector('[data-problems-list] .problem', { timeout: 10_000 });
      const rows = await page.$$eval('[data-problems-list] .problem', (xs) => xs.map((x) => ({ check: x.getAttribute('data-problem'), text: x.querySelector('.problem-text')!.textContent, go: x.querySelector('[data-problem-go]')!.textContent })));
      // every problem in French, the plugins' too (the accessibility pack)
      expect(rows.filter((r) => /\b(the|is|of|it)\b/.test(r.text ?? '')).map((r) => r.text)).toEqual([]);
      expect(rows.some((r) => r.check === 'a11y-text-size')).toBe(true);
      const small = rows.find((r) => r.check === 'text-size')!;
      expect(small.text).toMatch(/« ?Mention ?»|"Mention"/);
      expect(small.text).toMatch(/trop petit/);
      expect(small.go).toBe('Aller à 2.00 s');
      // its small picture, drawn while the list is open
      await page.waitForFunction(() => !!document.querySelector('[data-problem="text-size"] img.problem-thumb'), { timeout: 30_000 });
      await page.evaluate(() => (window as any).__tramme.setTime(0));
      await page.evaluate(() => document.querySelector<HTMLElement>('[data-problem="text-size"] [data-problem-go]')!.click());
      expect(await page.evaluate(() => { const T = (window as any).__tramme; return { t: T.S.time.peek(), sel: T.S.selection.peek() }; })).toEqual({ t: 2, sel: ['note'] });
      // kept quiet with the project
      await page.evaluate(() => document.querySelector<HTMLElement>('[data-problem="text-size"] [data-problem-ignore]')!.click());
      await page.waitForFunction((n) => Number(document.querySelector('.problems-btn')?.getAttribute('data-problems')) === n - 1, { timeout: 30_000 }, before);
      expect(await page.evaluate(() => { const T = (window as any).__tramme; return (T.S.doc.peek().meta.ignoredProblems ?? []).length; })).toBe(1);
      expect(await page.evaluate(() => document.querySelector('[data-problems-show]')?.textContent)).toBe('Remontrer le problème ignoré');
      await page.evaluate(() => (window as any).__tramme.undo());
      await page.waitForFunction((n) => Number(document.querySelector('.problems-btn')?.getAttribute('data-problems')) === n, { timeout: 30_000 }, before);
    } finally { await p.close(); }
  }, 240_000);

  it('fixes a text past the safe zone and a pale text in one step each (plan R2.2)', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 6 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr' })); });
      await p.open();
      await page.waitForFunction(() => document.querySelector('.problems-btn')?.getAttribute('data-problems') === '0', { timeout: 30_000 });
      await page.evaluate(() => {
        const T = (window as any).__tramme, id = T.S.compId.peek(), at = `/compositions/${id}`;
        T.commit('setup', [
          { op: T.S.doc.peek().compositions[id].background === undefined ? 'add' : 'replace', path: `${at}/background`, value: '#ffffff' },
          { op: 'add', path: `${at}/layers/edge`, value: { type: 'text', name: 'Bord', transform: { position: [40, 360] }, props: { text: 'Bord', size: 48, color: '#111111', align: 'left', baseline: 'middle' } } },
          { op: 'add', path: `${at}/order/-`, value: 'edge' },
          { op: 'add', path: `${at}/layers/pale`, value: { type: 'text', name: 'Pâle', transform: { position: [640, 360] }, props: { text: 'Bienvenue', size: 72, color: '#eeeeee', align: 'center', baseline: 'middle' } } },
          { op: 'add', path: `${at}/order/-`, value: 'pale' },
        ]);
      });
      await page.waitForFunction(() => Number(document.querySelector('.problems-btn')?.getAttribute('data-problems')) >= 2, { timeout: 30_000 });
      await page.click('.problems-btn');
      for (const [check, layer] of [['safe-zone', 'edge'], ['text-contrast', 'pale']]) {
        await page.waitForFunction((c) => !!document.querySelector(`[data-problem="${c}"] [data-problem-fix]`), { timeout: 60_000 }, check);
        expect(await page.evaluate((c) => document.querySelector(`[data-problem="${c}"] [data-problem-fix]`)!.textContent, check)).toBe('Corriger');
        const before = await page.evaluate((id) => JSON.stringify((window as any).__tramme.S.doc.peek().compositions[(window as any).__tramme.S.compId.peek()].layers[id]), layer);
        await page.evaluate((c) => document.querySelector<HTMLElement>(`[data-problem="${c}"] [data-problem-fix]`)!.click(), check);
        await page.waitForFunction((c) => !document.querySelector(`[data-problem="${c}"]`), { timeout: 30_000 }, check);
        // one step of undo takes it back
        await page.evaluate(() => (window as any).__tramme.undo());
        expect(await page.evaluate((id) => JSON.stringify((window as any).__tramme.S.doc.peek().compositions[(window as any).__tramme.S.compId.peek()].layers[id]), layer)).toBe(before);
        // and fixed again
        await page.waitForFunction((c) => !!document.querySelector(`[data-problem="${c}"] [data-problem-fix]`), { timeout: 60_000 }, check);
        await page.evaluate((c) => document.querySelector<HTMLElement>(`[data-problem="${c}"] [data-problem-fix]`)!.click(), check);
        await page.waitForFunction((c) => !document.querySelector(`[data-problem="${c}"]`), { timeout: 30_000 }, check);
      }
      const after = await page.evaluate(() => { const T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return { x: c.layers.edge.transform.position[0], color: c.layers.pale.props.color }; });
      expect(after.x).toBeGreaterThan(100);
      expect(after.color).toBe('#111111');
    } finally { await p.close(); }
  }, 240_000);

  it('shows the same list before the export (plan R2.3)', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 6 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr' })); });
      await p.open();
      await page.waitForFunction(() => document.querySelector('.problems-btn')?.getAttribute('data-problems') === '0', { timeout: 30_000 });
      await page.evaluate(() => {
        const T = (window as any).__tramme, at = `/compositions/${T.S.compId.peek()}`;
        T.commit('setup', [
          { op: 'add', path: `${at}/layers/edge`, value: { type: 'text', name: 'Bord', transform: { position: [40, 360] }, props: { text: 'Bord', size: 48, color: '#ffffff', align: 'left', baseline: 'middle' } } },
          { op: 'add', path: `${at}/order/-`, value: 'edge' },
          { op: 'add', path: `${at}/layers/pic`, value: { type: 'image', name: 'Photo', transform: { position: [640, 360] }, props: { size: [400, 300] } } },
          { op: 'add', path: `${at}/order/-`, value: 'pic' },
        ]);
      });
      await page.waitForFunction(() => Number(document.querySelector('.problems-btn')?.getAttribute('data-problems')) >= 2, { timeout: 30_000 });
      await page.click('[data-tour="export"]');
      await page.waitForFunction(() => /point/.test(document.querySelector('details.export-points summary')?.textContent ?? ''), { timeout: 60_000 });
      await page.evaluate(() => { (document.querySelector('details.export-points') as HTMLDetailsElement).open = true; });
      const rows = await page.$$eval('.export-points [data-problems-list] .problem', (xs) => xs.map((x) => ({ check: x.getAttribute('data-problem'), text: x.querySelector('.problem-text')!.textContent })));
      expect(rows.some((r) => r.check === 'safe-zone' && /zone de sécurité/.test(r.text ?? ''))).toBe(true);
      expect(rows.some((r) => r.check === 'empty-layer' && /Photo/.test(r.text ?? ''))).toBe(true);
      // each once, the same buttons
      expect(new Set(rows.map((r) => r.text)).size).toBe(rows.length);
      await page.waitForFunction(() => !!document.querySelector('.export-points [data-problem="safe-zone"] [data-problem-fix]'), { timeout: 60_000 });
      await page.evaluate(() => document.querySelector<HTMLElement>('.export-points [data-problem="safe-zone"] [data-problem-fix]')!.click());
      await page.waitForFunction(() => !document.querySelector('.export-points [data-problem="safe-zone"]'), { timeout: 30_000 });
    } finally { await p.close(); }
  }, 240_000);
});
