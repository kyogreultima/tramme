// The sounds of the gallery (plan F13.1), in the real editor: a sound's tile shows its length and its kind,
// the pointer resting on it plays it and leaving stops it, and the keyboard's focus does the same.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('the sounds of the gallery', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('show their length and kind, and play while hovered or focused', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720 });
    try {
      const { page } = p;
      // every sound started or stopped, counted
      await page.evaluateOnNewDocument(() => {
        const w = window as any; w.__heard = { started: 0, stopped: 0 };
        const proto = AudioBufferSourceNode.prototype, start = proto.start, stop = proto.stop;
        // only what is heard: a sound written as code is first rendered offline, with sources of its own
        const live = (node: AudioBufferSourceNode) => node.context instanceof AudioContext;
        proto.start = function (...a: any[]) { if (live(this)) w.__heard.started++; return start.apply(this, a as never); };
        proto.stop = function (...a: any[]) { if (live(this)) w.__heard.stopped++; return stop.apply(this, a as never); };
      });
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.left-head [role=tab]')].at(-1)?.click(); });
      await page.waitForSelector('.shelf-pick', { timeout: 20_000 });
      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.shelf-tabs [role=tab]')].find((x) => x.textContent?.trim() === 'Sounds')?.click(); });
      await page.type('.shelf-head input', 'Reverse swell');
      await page.waitForFunction(() => [...document.querySelectorAll('.shelf-name')].some((x) => x.textContent === 'Reverse swell'), { timeout: 30_000 });
      const shown = await page.evaluate(() => { const b = [...document.querySelectorAll<HTMLElement>('.shelf-pick')].find((x) => x.querySelector('.shelf-name')?.textContent === 'Reverse swell')!; return { seconds: b.querySelector('.shelf-seconds')?.textContent, kind: b.querySelector('.shelf-sub')?.textContent, title: b.title }; });
      expect(shown).toEqual({ seconds: '1.6 s', kind: 'Riser', title: expect.stringContaining('reverse') });
      // hovered: it plays; left: it stops
      const box = await page.evaluate(() => { const b = [...document.querySelectorAll<HTMLElement>('.shelf-pick')].find((x) => x.querySelector('.shelf-name')?.textContent === 'Reverse swell')!; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
      await page.mouse.move(box.x, box.y);
      await page.waitForFunction(() => (window as any).__heard.started >= 1, { timeout: 15_000 });
      await page.mouse.move(2, 2);
      await page.waitForFunction(() => (window as any).__heard.stopped >= 1, { timeout: 5000 });
      // the keyboard: focus plays it, blur stops it
      const before = await page.evaluate(() => ({ ...(window as any).__heard }));
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.shelf-pick')].find((x) => x.querySelector('.shelf-name')?.textContent === 'Reverse swell')!.focus());
      await page.waitForFunction((n) => (window as any).__heard.started > n, { timeout: 15_000 }, before.started);
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());
      await page.waitForFunction((n) => (window as any).__heard.stopped > n, { timeout: 5000 }, before.stopped);
    } finally { await p.close(); }
  }, 240_000);

  // plan F13.2: the box ticked, an entrance taken from the gallery also places its sound, at the middle of the slide
  it('place the sound of an animation when the box is ticked, and none when it is not', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      const audio = () => page.evaluate(() => { const d = (window as any).__tramme.S.doc.peek(); return Object.values(d.compositions[d.root].layers as Record<string, any>).filter((l) => l.type === 'audio').map((l) => ({ in: l.in, asset: l.props?.src ?? l.props?.asset })); });
      const id = await page.evaluate(() => { const T = (window as any).__tramme, d = T.S.doc.peek(); T.commit('rect', [{ op: 'add', path: `/compositions/${d.root}/layers/box`, value: { type: 'shape.rect', in: 1, out: 4, props: { size: [200, 200], fill: '#ffffff' }, transform: { position: [640, 360] } } }, { op: 'add', path: `/compositions/${d.root}/order/-`, value: 'box' }]); T.select(['box']); return 'box'; });
      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.left-head [role=tab]')].at(-1)?.click(); });
      await page.waitForSelector('.shelf-pick', { timeout: 20_000 });
      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.shelf-tabs [role=tab]')].find((x) => x.textContent?.trim() === 'Animations')?.click(); });
      await page.waitForSelector('.shelf-pair input', { timeout: 5000 });
      const take = (name: string) => page.evaluate((n) => { const b = [...document.querySelectorAll<HTMLElement>('.shelf-pick')].find((x) => x.querySelector('.shelf-name')?.textContent === n); b?.scrollIntoView({ block: 'center' }); b?.click(); return !!b; }, name);
      // not ticked: the slide alone
      expect(await page.$eval('.shelf-pair input', (x) => (x as HTMLInputElement).checked)).toBe(false);
      await page.evaluate((i) => (window as any).__tramme.select([i]), id);
      expect(await take('Slide · Entrance')).toBe(true);
      await sleep(800);
      expect(await audio()).toEqual([]);
      // ticked: the rise and its swoosh, its peak in the middle of the rise
      await page.click('.shelf-pair input');
      await page.evaluate((i) => (window as any).__tramme.select([i]), id);
      expect(await take('Rise · Entrance')).toBe(true);
      await page.waitForFunction(() => { const d = (window as any).__tramme.S.doc.peek(); return Object.values(d.compositions[d.root].layers as Record<string, any>).some((l) => l.type === 'audio'); }, { timeout: 30_000 });
      const placed = await audio();
      expect(placed).toHaveLength(1);
      expect(placed[0].in).toBeGreaterThan(0.8);
      expect(placed[0].in).toBeLessThan(1.6);
      // the sound is a change of its own: one undo takes it away and leaves the rise
      await page.evaluate(() => (window as any).__tramme.undo?.());
      await page.waitForFunction(() => { const d = (window as any).__tramme.S.doc.peek(); return !Object.values(d.compositions[d.root].layers as Record<string, any>).some((l) => l.type === 'audio'); }, { timeout: 5000 });
      expect(await page.evaluate(() => JSON.stringify((window as any).__tramme.S.doc.peek().compositions.main.layers.box))).toContain('rise');
      // the box stays ticked for the next time
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}').pairSounds)).toBe(true);
    } finally { await p.close(); }
  }, 240_000);

  it('lay a transition\'s sound effect at its cut, linked to it, and take it away with it (plan G7)', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en', pairSounds: true })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        const rect = (fill: string, t0: number, t1: number) => ({ type: 'shape.rect', in: t0, out: t1, transform: { position: [640, 360] }, props: { size: [1280, 720], fill } });
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/one`, value: rect('#2EC4B6', 0, 2) }, { op: 'add', path: `/compositions/${c}/layers/two`, value: rect('#FF4F79', 2, 4) },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'one' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'two' },
        ]);
        T.select(['two']);
      });
      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.left-head [role=tab]')].at(-1)?.click(); });
      await page.waitForSelector('.shelf-pick', { timeout: 20_000 });
      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.shelf-tabs [role=tab]')].find((x) => x.textContent?.trim() === 'Transitions')?.click(); });
      await page.waitForFunction(() => [...document.querySelectorAll('.shelf-name')].some((x) => x.textContent === 'Push'), { timeout: 20_000 });
      await page.evaluate(() => { const b = [...document.querySelectorAll<HTMLElement>('.shelf-pick')].find((x) => x.querySelector('.shelf-name')?.textContent === 'Push')!; b.scrollIntoView({ block: 'center' }); b.click(); });
      // the transition, then its sound linked to it
      await page.waitForFunction(() => { const T = (window as any).__tramme; return !!T.S.doc.peek().compositions[T.S.compId.peek()].layers.two.effects?.[0]?.props?.sfx; }, { timeout: 30_000 });
      const { sfx, sound } = await page.evaluate(() => { const T = (window as any).__tramme, l = T.S.doc.peek().compositions[T.S.compId.peek()].layers, sfx = l.two.effects[0].props.sfx; return { sfx, sound: l[sfx] }; });
      expect(sound.type).toBe('audio');
      // its peak at the cut (2 s): it starts before it
      expect(sound.in).toBeLessThan(2);
      expect(sound.in).toBeGreaterThan(1);
      // the transition taken off from its band: its sound goes too
      const band = await page.waitForSelector('.timeline [data-layer="two"] .tr-band');
      const bb = (await band!.boundingBox())!;
      await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2, { button: 'right' });
      await page.waitForFunction(() => [...document.querySelectorAll('.menu .menu-item')].some((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === 'Remove the transition'), { timeout: 10_000 });
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === 'Remove the transition')!.click());
      await page.waitForFunction((id) => { const T = (window as any).__tramme, l = T.S.doc.peek().compositions[T.S.compId.peek()].layers; return !l[id] && !l.two.effects?.length; }, { timeout: 10_000 }, sfx);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 240_000);
});
