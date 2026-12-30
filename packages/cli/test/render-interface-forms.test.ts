// The interface pack's form pieces (plan P11.1) drawn by Chrome: a field's text typed so far and its border in the
// state's colour, a drop-down list unfolded over what is below it, a search bar's results under it. Then the
// navigation pieces (plan P11.2): tabs, a menu, a window over a dimmed screen, settings. And the contents (plan P11.3),
// and the animated states in both themes (plan P11.4). Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

describe.skipIf(!CHROME)('the form pieces drawn', () => {
  let page: AuditPage, units: typeof import('../../../scripts/audit/units.ts');
  beforeAll(async () => { units = await import('../../../scripts/audit/units.ts'); page = await units.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const W = 960, H = 540;

  const pictureOf = async (type: string, props: Record<string, unknown>, background = '#F4F5F8') => {
    const doc: any = units.docOf(units.units.find((x) => x.name === type)!, { width: 400, accent: '#2E6BFF', ...props });
    doc.compositions.main.layers.a.transform = { position: [W / 2, 60] };
    doc.compositions.main.background = background;
    await page.call('open', doc, { raster: 'cpu' });
    const r = await page.call('still', 0.25);
    expect(r.errors).toEqual([]);
    if (process.env.LOOK) (await import('node:fs')).appendFileSync('/tmp/look-ui.txt', r.url + '\n');
    return page.pixels(r.url, W, H);
  };
  const count = (px: Uint8Array | number[], test: (r: number, g: number, b: number) => boolean, y0 = 0, y1 = H) => { let n = 0; for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 3; if (test(px[i], px[i + 1], px[i + 2])) n++; } return n; };
  const red = (r: number, g: number, b: number) => r > 180 && g < 110 && b < 110;
  const blue = (r: number, g: number, b: number) => b > 200 && r < 110 && g < 160;
  const ink = (r: number, g: number, b: number) => r < 80 && g < 80 && b < 80;

  it('types a field letter by letter, its border red in error (plan P11.1)', async () => {
    const half = await pictureOf('ui.field', { value: 'ada@example.com', typed: 0.3, state: 'focus' });
    const full = await pictureOf('ui.field', { value: 'ada@example.com', typed: 1, state: 'focus' });
    expect(count(full, ink)).toBeGreaterThan(count(half, ink) * 1.5);
    expect(count(full, blue)).toBeGreaterThan(300);
    const wrong = await pictureOf('ui.field', { value: 'ada@', state: 'error', message: 'Not an email' });
    expect(count(wrong, red)).toBeGreaterThan(300);
  }, 60_000);

  it('unfolds a drop-down list, and brings a search\'s results under its bar (plan P11.1)', async () => {
    const closed = await pictureOf('ui.select', { open: 0 }), open = await pictureOf('ui.select', { open: 1, highlight: 1 });
    // the list's options below the box: ink there only once it is open
    expect(count(closed, ink, 150, 330)).toBe(0);
    expect(count(open, ink, 150, 330)).toBeGreaterThan(200);
    const bare = await pictureOf('ui.search', { typed: 0.5 }), found = await pictureOf('ui.search', { typed: 1 });
    expect(count(bare, ink, 130, 260)).toBe(0);
    expect(count(found, ink, 130, 260)).toBeGreaterThan(200);
  }, 60_000);

  it('slides the tabs\' mark, dims the screen behind a window, draws settings with their switches (plan P11.2)', async () => {
    const blueX = (px: Uint8Array | number[]) => { let s = 0, n = 0; for (let y = 0; y < 120; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 3; if (blue(px[i], px[i + 1], px[i + 2])) { s += x; n++; } } return n ? s / n : -1; };
    const t0 = await pictureOf('ui.tabs', { active: 0 }), t1 = await pictureOf('ui.tabs', { active: 2 });
    expect(blueX(t1) - blueX(t0)).toBeGreaterThan(150);
    const dim = await pictureOf('ui.dialog', { open: 1 });
    // the corner of the frame darkened behind the window
    expect(dim[(530 * W + 10) * 3]).toBeLessThan(160);
    const set = await pictureOf('ui.settings', {});
    expect(count(set, blue)).toBeGreaterThan(200);
    const menu = await pictureOf('ui.menu', { open: 1, highlight: 2 });
    expect(count(menu, red)).toBeGreaterThan(40);
  }, 60_000);

  it('draws the contents: the chosen day, the player\'s progress, the card, the dashboard\'s curve (plan P11.3)', async () => {
    const blueX = (px: Uint8Array | number[]) => { let s = 0, n = 0; for (let i = 0; i < W * H; i++) if (blue(px[i * 3], px[i * 3 + 1], px[i * 3 + 2])) { s += i % W; n++; } return n ? s / n : -1; };
    const d5 = await pictureOf('ui.calendar', { selected: 2, events: [] }), d8 = await pictureOf('ui.calendar', { selected: 8, events: [] });
    expect(blueX(d8) - blueX(d5)).toBeGreaterThan(200);
    const early = await pictureOf('ui.player', { progress: 0.1 }), late = await pictureOf('ui.player', { progress: 0.9 });
    expect(count(late, blue)).toBeGreaterThan(count(early, blue));
    const card = await pictureOf('ui.payment', {});
    expect(count(card, blue)).toBeGreaterThan(2000);
    for (const theme of ['light', 'dark']) {
      const dash = await pictureOf('ui.dashboard', { theme }, theme === 'dark' ? '#0D1014' : '#F4F5F8');
      expect(count(dash, blue), theme).toBeGreaterThan(300);
    }
  }, 60_000);

  it('runs a button through loading to its result, in both themes, and darkens a pressed row (plan P11.4)', async () => {
    const green = (r: number, g: number, b: number) => g > 120 && r < 110 && b < 150 && g - r > 40;
    for (const [theme, bg] of [['light', '#F4F5F8'], ['dark', '#0D1014']] as const) {
      const idle = await pictureOf('ui.button', { theme, phase: 0 }, bg), loading = await pictureOf('ui.button', { theme, phase: 1.5 }, bg), done = await pictureOf('ui.button', { theme, phase: 3, doneLabel: 'Paid' }, bg);
      expect(count(idle, blue), theme).toBeGreaterThan(5000);
      expect(count(loading, blue), theme).toBeGreaterThan(5000);
      expect(count(done, green), theme).toBeGreaterThan(5000);
      expect(count(done, blue), theme).toBeLessThan(200);
    }
    const lum = (px: Uint8Array | number[]) => { let s = 0; for (let y = 70; y < 100; y++) for (let x = 300; x < 600; x++) s += px[(y * W + x) * 3]; return s; };
    const up = await pictureOf('ui.row', {}), down = await pictureOf('ui.row', { press: 1 });
    expect(lum(down)).toBeLessThan(lum(up));
  }, 60_000);
});
