import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyOps, TEXT_ANIMATIONS, validate, type ToolContext, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { TEXT_STYLES, textStyleOps } from '../src/text-styles.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();
const catalogue = JSON.parse(readFileSync(new URL('../data/typefaces.json', import.meta.url), 'utf8')) as { fonts: { family: string; weights: number[]; italic: boolean; variable: boolean }[] };
function film(): TrammeDoc {
  const doc = newProject({ name: 'Styles', width: 1280, height: 720, fps: 30, duration: 4 }).doc;
  doc.compositions.main.layers.t = { type: 'text', name: 'Title', transform: { position: [640, 360] }, props: { text: 'Make it move', size: 100 }, effects: [{ id: 'mine', type: 'fx.blur', props: {} }] } as never;
  doc.compositions.main.order.push('t');
  return doc;
}

describe('text styles (plan F4)', () => {
  it('names each style once, in a family of the catalogue that has its weight, with an entrance that exists', () => {
    expect(TEXT_STYLES.length).toBeGreaterThanOrEqual(21);
    expect(new Set(TEXT_STYLES.map((s) => s.id)).size).toBe(TEXT_STYLES.length);
    for (const s of TEXT_STYLES) {
      if (s.font) {
        const f = catalogue.fonts.find((x) => x.family === s.font);
        expect(f, `${s.id}: ${s.font}`).toBeDefined();
        if (!f!.variable && s.weight) expect(f!.weights, `${s.id}: weight ${s.weight}`).toContain(s.weight);
        if (s.italic) expect(f!.italic, `${s.id}: italic`).toBe(true);
      }
      if (s.entrance) expect(TEXT_ANIMATIONS.some((a) => a.id === s.entrance && a.role === 'in'), `${s.id}: ${s.entrance}`).toBe(true);
    }
  });
  it('lays each style on a text in one change: valid, scaled to its size, its effects in place of another style\'s, undone in one', () => {
    for (const s of TEXT_STYLES) {
      const doc = film();
      const ops = textStyleOps(doc, 'main', ['t'], s, reg);
      const r = applyOps(doc, ops), after = r.doc;
      expect(validate(after, reg), s.id).toEqual([]);
      const l = after.compositions.main.layers.t;
      expect((l.props as { text: string }).text).toBe('Make it move');
      // the person's own effect kept, the style's after it
      expect(l.effects![0].id).toBe('mine');
      expect(applyOps(after, r.inverse).doc).toEqual(doc);
      // another style laid after it takes its effects and its settings away
      const next = TEXT_STYLES.find((x) => x.id === (s.id === 'swiss' ? 'neon' : 'swiss'))!;
      const again = applyOps(after, textStyleOps(after, 'main', ['t'], next, reg)).doc.compositions.main.layers.t;
      expect(again.effects!.filter((e) => e.id.startsWith('style-')).length).toBe(next.effects?.(() => 0, { accent: '', accent2: '', ink: '', plate: '' }).length ?? 0);
    }
    // lengths follow the type size: the label's padding at 100 px is 18 px
    const label = applyOps(film(), textStyleOps(film(), 'main', ['t'], TEXT_STYLES.find((x) => x.id === 'label')!, reg)).doc.compositions.main.layers.t;
    expect((label.props as { padding: number }).padding).toBe(18);
  });

  describe('the text-style tool', () => {
    const realFetch = globalThis.fetch, asked: string[] = [];
    beforeAll(() => {
      globalThis.fetch = (async (input: string | URL | Request) => {
        const url = String(input);
        if (url.endsWith('/typefaces/catalogue.json')) return new Response(readFileSync(new URL('../data/typefaces.json', import.meta.url)), { status: 200 });
        asked.push(url);
        return new Response(new Blob([new Uint8Array([0x77, 0x4f, 0x46, 0x32])]), { status: 200 });
      }) as typeof fetch;
    });
    afterAll(() => { globalThis.fetch = realFetch; });
    it('brings the style\'s family into the project and sets it, all in one change', async () => {
      const doc = film(), written: string[] = [];
      const ctx = { doc, compId: 'main', time: 0, selection: ['t'], registry: reg, writeFile: async (p: string) => { written.push(p); return p; }, readText: async () => null } as unknown as ToolContext;
      const r = await reg.tool('text-style').tool.run({ style: 'neon' }, ctx) as { ops: never[]; text: string };
      const after = applyOps(doc, r.ops).doc, font = (after.compositions.main.layers.t.props as { font: string }).font;
      expect(after.assets[font]).toMatchObject({ type: 'font', family: 'Tilt Neon' });
      expect(asked.some((u) => u.includes('tilt-neon'))).toBe(true);
      expect(validate(after, reg)).toEqual([]);
      // a second time, the family is already there: nothing fetched
      const n = asked.length;
      const r2 = await reg.tool('text-style').tool.run({ style: 'neon' }, { ...ctx, doc: after } as ToolContext) as { ops: never[] };
      expect(asked.length).toBe(n);
      expect((applyOps(after, r2.ops).doc.compositions.main.layers.t.props as { font: string }).font).toBe(font);
      // nothing chosen: said so
      expect((await reg.tool('text-style').tool.run({ style: 'neon' }, { ...ctx, selection: [] } as ToolContext) as { text: string }).text).toMatch(/Choose one or more text layers/);
    });
  });
});

describe('styles with a layer beside the text (plan F4.2)', () => {
  const style = (id: string) => TEXT_STYLES.find((s) => s.id === id)!;
  it('fills the letters with the project\'s picture, the text hidden as its matte, and takes it all back for another style', () => {
    const doc = film();
    doc.assets.beach = { type: 'image', src: 'assets/beach.jpg', name: 'Beach' } as never;
    const r = applyOps(doc, textStyleOps(doc, 'main', ['t'], style('media-fill'), reg));
    const c = r.doc.compositions.main;
    expect(validate(r.doc, reg)).toEqual([]);
    expect(c.order).toEqual(['t', 't-style-fill']);
    expect(c.layers.t.visible).toBe(false);
    expect(c.layers['t-style-fill']).toMatchObject({ type: 'image', props: { image: 'beach', size: [1280, 720], fit: 'cover' }, effects: [{ type: 'fx.matte', props: { source: 't', mode: 'alpha' } }] });
    expect(applyOps(r.doc, r.inverse).doc).toEqual(doc);
    // laid again: one fill, not two; another style: none, and the text shows
    const again = applyOps(r.doc, textStyleOps(r.doc, 'main', ['t'], style('media-fill'), reg)).doc.compositions.main;
    expect(again.order).toEqual(['t', 't-style-fill']);
    const plain = applyOps(r.doc, textStyleOps(r.doc, 'main', ['t'], style('swiss'), reg)).doc.compositions.main;
    expect(plain.order).toEqual(['t']);
    expect(plain.layers.t.visible).toBeUndefined();
    expect(plain.layers['t-style-fill']).toBeUndefined();
  });
  it('fills with flowing colour when the project has no picture, and with the footage asked', () => {
    const doc = film();
    expect(applyOps(doc, textStyleOps(doc, 'main', ['t'], style('media-fill'), reg)).doc.compositions.main.layers['t-style-fill'].type).toBe('shader');
    doc.assets.clip = { type: 'video', src: 'assets/clip.mp4', name: 'Clip' } as never;
    doc.assets.pic = { type: 'image', src: 'assets/pic.jpg', name: 'Pic' } as never;
    expect(applyOps(doc, textStyleOps(doc, 'main', ['t'], style('media-fill'), reg, null, 'clip')).doc.compositions.main.layers['t-style-fill']).toMatchObject({ type: 'video', props: { video: 'clip', muted: true } });
  });
  it('cuts the letters out of a plate through a hidden copy of them that follows the text', () => {
    const doc = film();
    const r = applyOps(doc, textStyleOps(doc, 'main', ['t'], style('knockout'), reg));
    const c = r.doc.compositions.main, copy = c.layers['t-style-cut'];
    expect(validate(r.doc, reg)).toEqual([]);
    expect(c.order).toEqual(['t', 't-style-cut']);
    expect(copy).toMatchObject({ type: 'text', visible: false, props: { text: { $link: 't.text' }, size: { $link: 't.size' }, weight: { $link: 't.weight' } }, transform: { position: { $link: 't.transform.position' } } });
    expect(c.layers.t.effects!.at(-1)).toMatchObject({ type: 'fx.matte', props: { source: 't-style-cut', mode: 'alpha-inverted' } });
    expect((c.layers.t.props as { box: string }).box).toBeTruthy();
    expect(applyOps(r.doc, r.inverse).doc).toEqual(doc);
    const plain = applyOps(r.doc, textStyleOps(r.doc, 'main', ['t'], style('neon'), reg)).doc.compositions.main;
    expect(plain.order).toEqual(['t']);
    expect(plain.layers.t.effects!.some((e) => e.type === 'fx.matte')).toBe(false);
  });
});
