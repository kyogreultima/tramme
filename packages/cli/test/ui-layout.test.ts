// No control runs past its panel (plan C18): the studio, the atelier with a text layer selected, the
// export panel, the settings (with a long setting name, as German will bring) and the home screen are
// opened at 1600, 1280, 820 and 360 px wide; every button, field and choice must sit inside the box
// that clips it (a bar made to scroll sideways excepted), and a word shortened with "…" must have its
// tooltip. The settings must stay above a guided tour.
// It needs the editor running (`pnpm dev:local`, then TRAMME_EDITOR_URL=http://127.0.0.1:8787) and
// Chrome (CHROME_PATH); without them it is skipped.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME, launch } from '../src/browser.ts';

const URL_ = process.env.TRAMME_EDITOR_URL;
const WIDTHS = [1600, 1280, 820, 360];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** in the page: the controls outside the box that clips them, and the shortened words with no tooltip */
function overflowIn(scope: string): string[] {
  const bad: string[] = [];
  const root = document.querySelector(scope) ?? document.body;
  // the timeline and the wide tables scroll both ways on purpose
  const SCROLLING = '.tl-tracks, .tl-content, .json-table-wrap';
  // a row made to scroll sideways (tabs, chips): it scrolls that way only; a panel that scrolls down must not run sideways
  const sideways = (box: HTMLElement) => { const s = getComputedStyle(box); return (s.overflowX === 'auto' || s.overflowX === 'scroll') && box.scrollHeight <= box.clientHeight + 1; };
  const shown = (el: Element) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && !el.closest('[inert], [aria-hidden=true]'); };
  const say = (el: Element) => `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} "${(el.getAttribute('title') ?? el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 32)}"`;
  for (const el of root.querySelectorAll<HTMLElement>('button, input, select, textarea, [role=button], .btn')) {
    if (!shown(el)) continue;
    const r = el.getBoundingClientRect();
    let box = el.parentElement;
    while (box && box !== document.body && getComputedStyle(box).overflowX === 'visible') box = box.parentElement;
    const b = !box || box === document.body ? { left: 0, right: innerWidth } : box.getBoundingClientRect();
    if (box && box !== document.body && (box.closest(SCROLLING) || sideways(box))) continue;
    if (r.right > b.right + 0.5 || r.left < b.left - 0.5) bad.push(`${say(el)} ${Math.round(r.left)}..${Math.round(r.right)} past ${Math.round(b.left)}..${Math.round(b.right)}`);
  }
  for (const el of root.querySelectorAll<HTMLElement>('*')) {
    if (el.children.length || !shown(el)) continue;
    if (getComputedStyle(el).textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1 && !el.closest('[title]')) bad.push(`cut with no tooltip: ${say(el)}`);
  }
  return bad;
}

describe.skipIf(!CHROME || !URL_)('the editor\'s panels at four widths', () => {
  let page: Awaited<ReturnType<typeof launch>>['page'], close: () => Promise<void>, id = '';
  const found: string[] = [];
  const look = async (where: string, scope = 'body') => { for (const x of await page.evaluate(overflowIn, scope)) found.push(`${where}: ${x}`); };
  const press = (label: string) => page.evaluate((label) => { [...document.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent?.trim() === label)?.click(); }, label);

  beforeAll(async () => {
    const post = await fetch(`${URL_}/api/projects`, { method: 'POST', headers: { 'content-type': 'application/json', origin: URL_! }, body: JSON.stringify({ name: 'Mise en page', width: 1280, height: 720, fps: 30, duration: 8 }) });
    ({ id } = await post.json() as { id: string });
    const b = await launch({ quiet: true });
    page = b.page;
    close = async () => { await b.browser.close(); await fetch(`${URL_}/api/projects/${id}`, { method: 'DELETE', headers: { origin: URL_! } }).catch(() => {}); };
    await page.evaluateOnNewDocument(() => { try { localStorage.setItem('tramme.tours', JSON.stringify({ seen: {}, auto: false })); } catch { /* not the editor */ } });
  }, 120_000);
  afterAll(async () => { await close?.(); });

  it('keeps every control inside its panel', async () => {
    for (const w of WIDTHS) {
      await page.setViewport({ width: w, height: w < 500 ? 780 : 900 });
      await page.goto(`${URL_}/`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => document.querySelector('.home-main'), { timeout: 30_000 });
      await sleep(600);
      await look(`${w} home`);
      await page.goto(`${URL_}/p/${id}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => (window as any).__tramme?.S.doc.value && document.querySelector('canvas'), { timeout: 30_000 });
      await sleep(800);
      for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');
      await page.evaluate(() => { (window as any).__tramme.S.toasts.value = []; });
      await look(`${w} studio`);
      await press('Atelier');
      await page.evaluate(() => {
        const e = (window as any).__tramme, c = e.S.compId.value;
        if (!e.S.doc.value.compositions[c].layers.word) e.commit('text', [{ op: 'add', path: `/compositions/${c}/layers/word`, value: { type: 'text', transform: { position: [640, 360] }, props: { text: 'Bonjour', size: 90 } } }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'word' }]);
        e.select(['word']);
        e.S.toasts.value = [];
      });
      await sleep(600);
      for (const tab of w < 760 ? ['viewport', 'layers', 'timeline', 'inspector', 'effects', 'ai'] : ['']) {
        if (tab) { await page.evaluate((tab) => { (window as any).__tramme.S.mobileTab.value = tab; }, tab); await sleep(300); }
        await look(`${w} atelier${tab ? ` (${tab})` : ''}`);
      }
      await page.evaluate(() => { (window as any).__tramme.select([]); });
      await sleep(300);
      await look(`${w} atelier, composition`);
      await press('Export');
      await sleep(700);
      await look(`${w} export`, '.export-pop');
      await page.keyboard.press('Escape');
      await page.keyboard.down('Control'); await page.keyboard.press(','); await page.keyboard.up('Control');
      await sleep(600);
      // a setting with a long name, as German will bring one
      await page.evaluate(() => { const l = document.querySelector('.set-label > span'); if (l) l.textContent = 'Hardwarebeschleunigungseinstellungen der Vorschauwiedergabe'; });
      await sleep(100);
      await look(`${w} settings`, '.modal');
      await page.keyboard.press('Escape');
      await sleep(200);
    }
    expect(found).toEqual([]);
  }, 600_000);

  it('keeps the settings above a guided tour', async () => {
    await page.setViewport({ width: 1280, height: 900 });
    await page.evaluate(() => (window as any).tramme?.tours?.start?.('editor'));
    await sleep(800);
    await page.keyboard.down('Control'); await page.keyboard.press(','); await page.keyboard.up('Control');
    await sleep(600);
    const top = await page.evaluate(() => { const m = document.querySelector('.modal')!.getBoundingClientRect(); return !!document.elementFromPoint(m.left + m.width / 2, m.top + 40)?.closest('.modal'); });
    expect(top).toBe(true);
  }, 60_000);
});
