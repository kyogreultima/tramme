import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyOps, validate, type ToolContext, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { CAPTION_STYLES, captionStyleOps, captionTargets } from '../src/caption-styles.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();
const catalogue = JSON.parse(readFileSync(new URL('../data/typefaces.json', import.meta.url), 'utf8')) as { fonts: { family: string; weights: number[]; variable: boolean }[] };
function film(): TrammeDoc {
  const doc = newProject({ name: 'Captions', width: 1080, height: 1920, fps: 30, duration: 6 }).doc;
  doc.assets.words = { type: 'json', name: 'Words', src: 'assets/words.json' } as never;
  doc.compositions.main.layers.a = { type: 'captions', name: 'Captions', transform: { position: [540, 1400] }, props: { transcript: 'words', size: 80, maxWords: 3, highlight: 'box', box: '#000000' }, effects: [{ id: 'mine', type: 'fx.blur', props: {} }] } as never;
  doc.compositions.main.layers.b = { type: 'captions', name: 'Second', props: { transcript: 'words', size: 60 } } as never;
  doc.compositions.main.order.push('a', 'b');
  doc.compositions.other = { name: 'Other', width: 1080, height: 1920, fps: 30, duration: 6, layers: { c: { type: 'captions', props: { transcript: 'words' } } }, order: ['c'] } as never;
  return doc;
}

describe('caption styles (plan F8)', () => {
  it('names twenty styles once, each family in the catalogue with its weight', () => {
    expect(CAPTION_STYLES.length).toBe(20);
    expect(new Set(CAPTION_STYLES.map((s) => s.id)).size).toBe(20);
    for (const s of CAPTION_STYLES) if (s.font) {
      const f = catalogue.fonts.find((x) => x.family === s.font);
      expect(f, `${s.id}: ${s.font}`).toBeDefined();
      if (!f!.variable && s.weight) expect(f!.weights, `${s.id}`).toContain(s.weight);
    }
  });
  it('goes on the chosen captions layer, or on every captions layer of the film', () => {
    const doc = film();
    expect(captionTargets(doc, 'main', ['a'])).toEqual([{ compId: 'main', id: 'a' }]);
    expect(captionTargets(doc, 'main', [])).toEqual([{ compId: 'main', id: 'a' }, { compId: 'main', id: 'b' }, { compId: 'other', id: 'c' }]);
    expect(captionTargets(doc, 'main', ['a'], 'film')).toHaveLength(3);
    expect(captionTargets(doc, 'main', [], 'selection')).toEqual([]);
  });
  it('lays each style in one change: valid, the words, size and rhythm kept, another style\'s settings gone, undone in one', () => {
    for (const s of CAPTION_STYLES) {
      const doc = film(), targets = captionTargets(doc, 'main', []);
      const r = applyOps(doc, captionStyleOps(doc, targets, s));
      expect(validate(r.doc, reg), s.id).toEqual([]);
      const a = r.doc.compositions.main.layers.a, p = a.props as Record<string, unknown>;
      expect(p).toMatchObject({ transcript: 'words', size: 80, maxWords: 3 });
      expect(a.effects![0].id).toBe('mine');
      // the box the layer had goes unless the style gives one
      expect('box' in p).toBe('box' in s.props((x) => x, { accent: '', accent2: '', ink: '', plate: '' }));
      expect((r.doc.compositions.other.layers.c.props as { highlight?: string }).highlight).toBe(p.highlight);
      expect(applyOps(r.doc, r.inverse).doc).toEqual(doc);
    }
    // lengths follow the size: the bubble's padding at 80 px
    const bubble = applyOps(film(), captionStyleOps(film(), [{ compId: 'main', id: 'a' }], CAPTION_STYLES.find((s) => s.id === 'bubble')!)).doc.compositions.main.layers;
    expect((bubble.a.props as { boxPadding: number[] }).boxPadding).toEqual([36, 20]);
    expect((bubble.b.props as { box?: unknown }).box).toBeUndefined();
  });

  describe('the caption-style tool', () => {
    const realFetch = globalThis.fetch;
    beforeAll(() => {
      globalThis.fetch = (async (input: string | URL | Request) => String(input).endsWith('/typefaces/catalogue.json') ? new Response(readFileSync(new URL('../data/typefaces.json', import.meta.url)), { status: 200 }) : new Response(new Blob([new Uint8Array([0x77, 0x4f, 0x46, 0x32])]), { status: 200 })) as typeof fetch;
    });
    afterAll(() => { globalThis.fetch = realFetch; });
    it('brings the family once and styles the film or the chosen layer; says when there are no captions', async () => {
      const doc = film();
      const ctx = { doc, compId: 'main', time: 0, selection: ['a'], registry: reg, writeFile: async (p: string) => p, readText: async () => null } as unknown as ToolContext;
      const run = async (input: Record<string, unknown>, c: ToolContext = ctx) => await reg.tool('caption-style').tool.run(input, c) as { ops: never[]; text: string };
      const one = applyOps(doc, (await run({ style: 'cinema' })).ops).doc;
      const font = (one.compositions.main.layers.a.props as { font: string }).font;
      expect(one.assets[font]).toMatchObject({ type: 'font', family: 'Cormorant Garamond' });
      expect((one.compositions.main.layers.b.props as { font?: string }).font).toBeUndefined();
      expect(validate(one, reg)).toEqual([]);
      const all = applyOps(doc, (await run({ style: 'cinema', scope: 'film' })).ops).doc;
      expect(['a', 'b'].map((id) => (all.compositions.main.layers[id].props as { font?: string }).font)).toEqual([font, font]);
      const bare = newProject({ name: 'x', width: 640, height: 360, fps: 30, duration: 2 }).doc;
      expect((await run({ style: 'cinema' }, { ...ctx, doc: bare, selection: [] } as ToolContext)).text).toMatch(/no captions yet/);
    });
  });
});
