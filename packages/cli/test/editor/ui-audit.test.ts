// The interface, passed through (plan E15): the editor that `pnpm dev:local` starts is opened and each
// of its screens, panels, menus and dialogs shown in turn (home, studio, atelier and its tabs on a phone,
// the inspector of a text layer and of the composition, the export panel, each page of the settings,
// the menus of the bar, the command menu), checked by packages/cli/test/editor/ui-checks.ts:
//   - at 1600, 1280, 820 and 360 px, in English and French: no control past its panel, no word cut
//     with no tooltip;
//   - at 1280 and 360 px: no control without a name, no touch target under 32 px (44 on a phone),
//     every control in the keyboard's tour;
//   - at 1280 px in each theme: no text under 4.5:1 (3:1 when large).
// What is found today is kept in fixtures/ui-findings.json (lot T works it down); a finding not in it
// fails, and one that went away is said so the list can shrink. TRAMME_UI_ACCEPT=1 writes the list
// again. Numbers (sizes, ratios) do not count when findings are compared, so a pixel's shift is not news.
// Contributors without Chrome skip it.

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME, launch } from '../../src/browser.ts';
import { startEditor, type Editor } from './editor.ts';
import { auditIn, CONTROLS, overflowIn, unreachableIn } from './ui-checks.ts';

const FILE = path.join(import.meta.dirname, '../fixtures/ui-findings.json');
const ACCEPT = process.env.TRAMME_UI_ACCEPT === '1';
const THEMES = ['studio', 'obsidian', 'carbon', 'dusk', 'paper', 'linen', 'porcelain', 'frost', 'liquid-glass', 'contrast'];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** a finding without its numbers: what is compared */
const keyOf = (f: string) => f.replace(/\d+(\.\d+)?/g, '#');

type Checks = 'layout' | 'access' | 'contrast';
interface Config { width: number; lang: 'en' | 'fr'; theme: string; checks: Checks }
const configs: Config[] = [
  ...[1600, 1280, 820, 360].flatMap((width) => (['en', 'fr'] as const).map((lang) => ({ width, lang, theme: 'studio', checks: 'layout' as const }))),
  ...[1280, 360].map((width) => ({ width, lang: 'en' as const, theme: 'studio', checks: 'access' as const })),
  ...THEMES.map((theme) => ({ width: 1280, lang: 'en' as const, theme, checks: 'contrast' as const })),
];
const nameOf = (c: Config) => `${c.checks} ${c.width} ${c.lang} ${c.theme}`;

describe.skipIf(!CHROME)('the interface, passed through', () => {
  let editor: Editor, browser: Awaited<ReturnType<typeof launch>>['browser'], id = '';
  const found: string[] = [];
  beforeAll(async () => {
    editor = await startEditor();
    const made = await fetch(`${editor.url}/api/projects`, { method: 'POST', headers: { 'content-type': 'application/json', origin: editor.url }, body: JSON.stringify({ name: 'Passage', width: 1280, height: 720, fps: 30, duration: 8 }) });
    ({ id } = await made.json() as { id: string });
    // a text layer in it from the start: the screens are the same whichever is checked first
    const file = `${editor.url}/api/projects/${id}/files/document.tramme.json`;
    const doc = await (await fetch(file)).json() as any, comp = doc.compositions[doc.root];
    comp.layers.word = { type: 'text', transform: { position: [640, 360] }, props: { text: 'Bonjour', size: 90 } };
    comp.order.push('word');
    expect((await fetch(file, { method: 'PUT', body: JSON.stringify(doc), headers: { 'content-type': 'application/json', origin: editor.url } })).ok).toBe(true);
    ({ browser } = await launch({ quiet: true }));
  }, 180_000);
  afterAll(async () => {
    await browser?.close();
    await fetch(`${editor.url}/api/projects/${id}`, { method: 'DELETE', headers: { origin: editor.url } }).catch(() => {});
    await editor?.stop();
  });

  it.each(configs.map((c) => [nameOf(c), c] as const))('%s', async (_n, c) => {
    const page = await browser.newPage();
    try {
      const phone = c.width < 500;
      await page.setViewport({ width: c.width, height: phone ? 780 : 900, hasTouch: phone, isMobile: phone });
      await page.evaluateOnNewDocument((prefs) => {
        try {
          localStorage.setItem('tramme.tours', JSON.stringify({ seen: {}, auto: false }));
          localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), ...prefs }));
        } catch { /* not the editor */ }
      }, { language: c.lang, theme: c.theme, view: 'studio' });
      const here = (view: string, list: string[]) => { for (const f of list) found.push(`${nameOf(c)} | ${view} | ${f}`); };
      const check = async (view: string, scope = 'body') => {
        if (c.checks === 'layout') here(view, (await page.evaluate(overflowIn, scope)).map((f) => `layout: ${f}`));
        else {
          const a = await page.evaluate(auditIn, scope, CONTROLS, phone ? 44 : 32);
          if (c.checks === 'access') {
            here(view, [...a.names.map((f) => `name: ${f}`), ...a.targets.map((f) => `target: ${f}`), ...(await page.evaluate(unreachableIn, scope, CONTROLS)).map((f) => `keyboard: ${f}`)]);
          } else here(view, a.contrast.map((f) => `contrast: ${f}`));
        }
      };
      await visit(page, editor.url, id, phone, c.checks, check, c.checks === 'access' ? async (view) => here(view, await tour(page)) : undefined);
    } finally { await page.close(); }
  }, 600_000);

  it('finds nothing that was not found before', () => {
    const kept: string[] = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : [];
    const now = [...new Set(found)].sort();
    if (ACCEPT) { fs.writeFileSync(FILE, JSON.stringify(now, null, 1) + '\n'); return; }
    const keys = new Set(kept.map(keyOf)), nowKeys = new Set(now.map(keyOf));
    const gone = kept.filter((f) => !nowKeys.has(keyOf(f)));
    if (gone.length) console.log(`${gone.length} finding(s) gone: run with TRAMME_UI_ACCEPT=1 to keep the list short\n  ${gone.slice(0, 20).join('\n  ')}`);
    expect(now.filter((f) => !keys.has(keyOf(f)))).toEqual([]);
  });
});

/** every screen, panel, menu and dialog, each checked once it shows */
/**
 * The keyboard's tour of what is on screen: Tab pressed as many times as there are controls and more;
 * the focus must go round them all and come back, never held in a few (a trap), never lost on nothing
 */
async function tour(page: Page): Promise<string[]> {
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); });
  const count = await page.evaluate((controls) => [...document.querySelectorAll<HTMLElement>(controls)].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert], [aria-hidden=true]'); }).length, CONTROLS);
  const seen: string[] = [];
  for (let i = 0; i < count + 15; i++) {
    await page.keyboard.press('Tab');
    seen.push(await page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null, w = window as any;
      if (!a || a === document.body) return 'nothing';
      w.__tourIds ??= new WeakMap(); w.__tourNext ??= 0;
      if (!w.__tourIds.has(a)) w.__tourIds.set(a, String(++w.__tourNext));
      return w.__tourIds.get(a) as string;
    }));
  }
  const last = seen.slice(-15), distinct = new Set(last.filter((x) => x !== 'nothing')).size;
  const out: string[] = [];
  if (count > 4 && distinct <= 2) out.push(`keyboard: the focus stays on ${distinct} control(s) of ${count}`);
  if (count > 0 && new Set(seen.filter((x) => x !== 'nothing')).size < Math.min(count, 10)) out.push(`keyboard: Tab reaches ${new Set(seen.filter((x) => x !== 'nothing')).size} of ${count} controls`);
  await page.keyboard.press('Escape');
  return out;
}

async function visit(page: Page, url: string, id: string, phone: boolean, checks: Checks, check: (view: string, scope?: string) => Promise<void>, keys?: (view: string) => Promise<void>) {
  const click = (sel: string) => page.evaluate((s) => { (document.querySelector(s) as HTMLElement | null)?.click(); return !!document.querySelector(s); }, sel);
  const escape = async () => { for (let i = 0; i < 2; i++) { await page.keyboard.press('Escape'); await sleep(150); } };
  const quiet = () => page.evaluate(() => { const T = (window as any).__tramme; if (T) T.S.toasts.value = []; });

  await page.goto(`${url}/`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForFunction(() => document.querySelector('.home-main'), { timeout: 60_000 });
  await sleep(700);
  await check('home');

  await page.goto(`${url}/p/${id}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForFunction(() => (window as any).__tramme?.S.doc.value && document.querySelector('canvas'), { timeout: 60_000 });
  await sleep(900);
  await escape();
  await quiet();
  await check('studio');
  await keys?.('studio');
  // the contrast of each theme on the main screens; the rest on everything
  const main = checks === 'contrast';

  // the simple view (plan S6), then the atelier, a text layer selected (the view switch has three choices since S6:
  // the view is set, not clicked by its place)
  await page.evaluate(() => (window as any).__tramme.setPrefs({ view: 'simple' }));
  await sleep(600);
  await quiet();
  await check('simple view');
  await page.evaluate(() => (window as any).__tramme.setPrefs({ view: 'atelier' }));
  await page.evaluate(() => { (window as any).__tramme.select(['word']); });
  await sleep(600);
  await quiet();
  for (const tab of phone ? ['viewport', 'layers', 'timeline', 'inspector', 'effects', 'ai'] : ['']) {
    if (tab) { await page.evaluate((tab) => { (window as any).__tramme.S.mobileTab.value = tab; }, tab); await sleep(300); }
    await check(`atelier${tab ? ` ${tab}` : ''}, a text layer`);
    if (main && tab) break;
  }
  if (phone) await page.evaluate(() => { (window as any).__tramme.S.mobileTab.value = 'inspector'; });
  await page.evaluate(() => { (window as any).__tramme.select([]); });
  await sleep(300);
  await check('atelier, the composition');
  await keys?.('atelier, the composition');

  // the export panel
  await click('[data-tour=export]');
  await sleep(700);
  await check('export', '.export-pop');
  await escape();

  // the settings, each page
  await click('[data-tour=settings]');
  await sleep(600);
  const panes = await page.evaluate(() => document.querySelectorAll('.set-nav-item').length);
  for (let i = 0; i < (main ? 1 : panes); i++) {
    await page.evaluate((i) => (document.querySelectorAll('.set-nav-item')[i] as HTMLElement)?.click(), i);
    await sleep(300);
    await check(`settings page ${i + 1}`, '.modal');
  }
  await escape();
  if (main) return;

  // the menus of the bar: versions, help, more, and the format's choices
  for (const [name, sel] of [['versions', '[data-tour=versions]'], ['help', '[data-tour=help]'], ['more options', '.more-btn'], ['format', '[data-tour=format] .field'], ['frame rate', '[data-tour=format] > div:nth-child(2) .field']] as const) {
    if (!(await page.evaluate((s) => { const el = document.querySelector(s) as HTMLElement | null; if (!el || !el.getBoundingClientRect().width) return false; el.click(); return true; }, sel))) continue;
    await sleep(400);
    const scope = await page.evaluate(() => (document.querySelector('[role=menu]') ? '[role=menu]' : document.querySelector('[role=listbox]') ? '[role=listbox]' : document.querySelector('.pop, .popover') ? '.pop, .popover' : 'body'));
    await check(`menu ${name}`, scope);
    await escape();
  }
  // the command menu
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('/');
  await sleep(400);
  await check('command menu');
  await escape();
}
