// plan F15.1: a kit's light and dark versions, and what goes with it (its transition, background, cut sound, bed)
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyOps, type ToolContext, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { BUILTIN_KITS, kitTokens } from '../src/recipes.ts';
import { SURFACES, surfaceLayer } from '../src/surfaces.ts';
import { SOUND_PRESETS } from '../src/sound-presets.ts';
import { pairedSound, shelfEntries } from '../src/shelf.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();
const project = () => newProject({ name: 'K', width: 1920, height: 1080, fps: 30, duration: 8 }).doc;
const use = async (doc: TrammeDoc, name: string, input: Record<string, unknown>) =>
  applyOps(doc, ((await reg.tool(name).tool.run(input, { doc, compId: doc.root, time: 1, selection: [], registry: reg, writeFile: async (p: string) => p } as unknown as ToolContext)) as { ops: never[] }).ops).doc;
const catalog = (JSON.parse(readFileSync(new URL('../../../sounds/catalog.json', import.meta.url), 'utf8')) as { sounds: { id: string }[] }).sounds;
const sounds = new Set([...catalog.map((s) => s.id), ...SOUND_PRESETS.map((s) => s.id)]);

describe('the versions of a kit', () => {
  it('put the dark version on asked, keeping the curves and the pace', async () => {
    const light = await use(project(), 'kit', { kit: 'editorial', font: false });
    const dark = await use(project(), 'kit', { kit: 'editorial', font: false, scheme: 'dark' });
    expect(light.tokens.plate.value).toBe('#F4EFE6');
    expect(dark.tokens.plate.value).toBe('#1B1A17');
    expect(dark.tokens.ink.value).toBe('#F4EFE6');
    expect(dark.tokens.enter).toEqual(light.tokens.enter);
    expect(dark.tokens.pace).toEqual(light.tokens.pace);
    // a dark kit's own version is its dark one: light is the other
    expect((await use(project(), 'kit', { kit: 'neon', font: false, scheme: 'light' })).tokens.plate.value).toBe('#F4F2FF');
    expect(kitTokens(BUILTIN_KITS.find((k) => k.name === 'neon')!, 'dark').plate.value).toBe('#07060F');
  });

  it('bring what goes with the kit, and the tools take it by default', async () => {
    let doc = await use(project(), 'kit', { kit: 'calm', font: false });
    expect(doc.tokens.kitTransition).toEqual({ type: 'string', value: 'circle' });
    doc = await use(doc, 'transition', { at: 3 });
    expect(Object.values(doc.compositions.main.layers).some((l) => l.name === 'Transition · circle')).toBe(true);
    // the cut sound of a transition taken from the gallery with its sound
    const e = shelfEntries(reg).find((x) => x.action.kind === 'transition')!;
    const film = applyOps(doc, [{ op: 'add', path: '/compositions/main/layers/clip', value: { type: 'shape.rect', in: 2, out: 6, props: { size: [10, 10] } } }]).doc;
    expect(pairedSound(e, { doc: film, compId: 'main', selection: ['clip'] })?.sound).toBe('synth-swell');
    // a backdrop when asked: the kit's surface, at the bottom
    const backed = await use(project(), 'kit', { kit: 'calm', font: false, backdrop: true });
    expect(backed.compositions.main.order[0]).toBe('kit-backdrop');
    const aurora = surfaceLayer('aurora', backed.compositions.main, ['@plate', '@accent']) as { props: { code: string } };
    expect((backed.compositions.main.layers['kit-backdrop'].props as { code: string }).code).toBe(aurora.props.code);
    // another kit without a companion takes the earlier one away
    const replaced = await use(doc, 'kit', { kit: 'editorial', font: false });
    expect(replaced.tokens.kitTransition.value).toBe('wipe');
  });

  it('are twenty, one per kind of film (plan F15.2)', () => {
    expect(BUILTIN_KITS.map((k) => k.name)).toEqual(['editorial', 'hairline', 'punchy', 'calm', 'neon', 'tech', 'wellness', 'sport', 'luxury', 'kids', 'food', 'finance', 'education', 'fashion', 'gaming', 'nonprofit', 'real-estate', 'travel', 'music', 'news']);
    for (const k of BUILTIN_KITS) expect(k.font?.family, k.name).toBeTruthy();
  });

  it('are complete for every kit: two readable versions, companions that exist', () => {
    const lum = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    for (const k of BUILTIN_KITS) {
      for (const scheme of ['light', 'dark'] as const) {
        const t = kitTokens(k, scheme), plate = String(t.plate.value), ink = String(t.ink.value);
        expect(contrast(plate, ink), `${k.name} ${scheme}: ink on plate`).toBeGreaterThan(7);
        expect(lum(plate) > 0.4, `${k.name} ${scheme}: a ${scheme} plate`).toBe(scheme === 'light');
      }
      expect(['wipe', 'circle', 'bars', 'flash'], k.name).toContain(k.with?.transition);
      expect(k.with?.background && k.with.background in SURFACES, `${k.name}: its background`).toBe(true);
      expect(sounds.has(k.with?.cut ?? ''), `${k.name}: its cut`).toBe(true);
      expect(sounds.has(k.with?.bed ?? ''), `${k.name}: its bed`).toBe(true);
    }
  });
});

// plan F15.4: another kit re-dresses a film already made: its colours, its font in place, its backdrop
describe('a change of kit', () => {
  it('re-dresses a film: the tokens, the texts in the new font, the backdrop', async () => {
    const was = globalThis.fetch;
    globalThis.fetch = (async () => new Response(new Blob([new Uint8Array([1, 2, 3])]), { status: 200 })) as typeof fetch;
    try {
      let doc = await use(project(), 'kit', { kit: 'calm', backdrop: true });
      doc = await use(doc, 'kinetic-title', { text: 'Hello there', at: 0.5 });
      const texts = (d: TrammeDoc) => Object.values(d.compositions.main.layers).filter((l) => l.type === 'text');
      expect(texts(doc).every((l) => l.props!.font === 'font-karla')).toBe(true);
      doc = await use(doc, 'kit', { kit: 'luxury' });
      expect(doc.tokens.accent.value).toBe('#C9A961');
      expect(texts(doc).length).toBeGreaterThan(0);
      expect(texts(doc).every((l) => l.props!.font === 'font-playfair-display')).toBe(true);
      expect(doc.assets['font-karla']).toBeUndefined();
      // the backdrop where it stood, in the new kit's surface; the words in the kit's colours by their tokens
      const soft = surfaceLayer('softNoise', doc.compositions.main, ['@plate', '@accent']) as { props: { code: string } };
      expect((doc.compositions.main.layers['kit-backdrop'].props as { code: string }).code).toBe(soft.props.code);
      expect(doc.compositions.main.order[0]).toBe('kit-backdrop');
      expect(texts(doc).map((l) => l.props!.color)).toContain('@ink');
    } finally { globalThis.fetch = was; }
  });
});
