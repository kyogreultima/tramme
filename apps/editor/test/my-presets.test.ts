// @vitest-environment happy-dom
// My presets (plan F3.1): a layer, a group, an effect stack, an animation, a text style and a colour
// each kept from a layer, listed under My presets with their folder, and applied on another film of
// another size: added (a group with what it holds, under fresh ids) or set on the chosen layers.

import { describe, expect, it } from 'vitest';
import { applyOps, motionOf, presetFrom, presetKindsOf, validate, type PresetKind, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { editorRegistry } from '../src/vocabulary.ts';
import { animateOps } from '../src/motion-tool.ts';
import { shelfEntries, shelfOps } from '../src/shelf.ts';

const base = editorRegistry();

/** a film where a title has its type, a colour, effects and an entrance, and a group holds two shapes */
function source(): TrammeDoc {
  let doc = newProject({ name: 'Source', width: 1280, height: 720, fps: 30, duration: 4 }).doc;
  const c = doc.compositions[doc.root];
  c.layers.title = { type: 'text', name: 'Title', transform: { position: [640, 200] }, props: { text: 'Bonjour', size: 96, weight: 800, tracking: 0.02, color: '#FFC857' }, effects: [{ id: 'glow-1', type: 'fx.glow', props: { radius: 12 } }] };
  c.layers.a = { type: 'shape.rect', name: 'A', transform: { position: [-100, 0] }, props: { size: [160, 160], fill: '#5B8CFF' } };
  c.layers.b = { type: 'shape.ellipse', name: 'B', transform: { position: [100, 0] }, props: { size: [160, 160], fill: '#2EC4B6' } };
  c.layers.pair = { type: 'group', name: 'Pair', transform: { position: [640, 500] }, children: ['a', 'b'] };
  c.order = ['pair', 'title'];
  doc = applyOps(doc, animateOps(doc, doc.root, ['title'], { role: 'in', kind: 'rise', settings: { duration: 0.7 } }, base)).doc;
  return doc;
}

/** another film, square, with a shape and a text chosen to receive the styles */
function target(): TrammeDoc {
  const doc = newProject({ name: 'Target', width: 1080, height: 1080, fps: 25, duration: 6 }).doc;
  const c = doc.compositions[doc.root];
  c.layers.words = { type: 'text', name: 'Words', props: { text: 'Salut', size: 40 } };
  c.layers.box = { type: 'shape.rect', name: 'Box', props: { size: [100, 100], fill: '#FFFFFF' } };
  c.order = ['box', 'words'];
  return doc;
}

describe('my presets', () => {
  const src = source();
  const kinds: [PresetKind, string][] = [['layer', 'title'], ['group', 'pair'], ['effects', 'title'], ['motion', 'title'], ['text', 'title'], ['color', 'title']];
  const presets = kinds.map(([kind, id]) => presetFrom(kind, src, src.root, id, base, { name: `mine-${kind}`, title: `My ${kind}`, folder: 'Brand' }));
  const reg = base.clone();
  reg.use({ presets }, 'me/presets');
  const mine = shelfEntries(reg).filter((e) => e.category === 'mine');

  it('knows what each layer can give', () => {
    expect(presetKindsOf(src.compositions[src.root].layers.title, base)).toEqual(['layer', 'effects', 'motion', 'text', 'color']);
    expect(presetKindsOf(src.compositions[src.root].layers.pair, base)).toEqual(['group']);
  });

  it('lists every kind under My presets, with its folder', () => {
    expect(mine.map((e) => e.id).sort()).toEqual(kinds.map(([k]) => `preset:mine-${k}`).sort());
    for (const e of mine) expect(e.detail).toBe('Brand');
  });

  it('applies each one on another film', async () => {
    const run = async (kind: PresetKind, selection: string[]) => {
      const doc = target(), e = mine.find((x) => x.id === `preset:mine-${kind}`)!;
      const r = await shelfOps(e, { doc, compId: doc.root, selection, time: 0, reg });
      if ('needs' in r) throw new Error(`${kind}: needs ${r.needs}`);
      const out = applyOps(doc, r.ops).doc;
      expect(validate(out, reg), kind).toEqual([]);
      return { out, c: out.compositions[out.root], select: r.select };
    };
    // a layer: the title, placed by its share of the picture
    { const { c, select } = await run('layer', []); const l = c.layers[select![0]]; expect(l.props!.text).toBe('Bonjour'); const pos = l.transform!.position as unknown as { $v: number[] }; expect(pos.$v[0]).toBeCloseTo(540, 0); expect(motionOf(l).in?.kind).toBe('rise'); }
    // a group: the group and its two shapes under fresh ids, only the group in the order
    {
      const { c, select } = await run('group', []);
      const g = c.layers[select![0]];
      expect(g.type).toBe('group');
      expect(g.children!.map((k) => c.layers[k].type)).toEqual(['shape.rect', 'shape.ellipse']);
      expect(c.order).toContain(select![0]);
      for (const k of g.children!) expect(c.order).not.toContain(k);
      const gp = g.transform!.position as number[];
      expect(gp[0]).toBeCloseTo(540, 0);
      expect(gp[1]).toBeCloseTo(750, 0);
    }
    // effects, an animation, a text style, a colour: on the chosen layers
    { const { c } = await run('effects', ['box']); expect(c.layers.box.effects!.map((x) => x.type)).toEqual(['fx.glow']); }
    { const { c } = await run('motion', ['box', 'words']); expect(motionOf(c.layers.box).in?.kind).toBe('rise'); expect(motionOf(c.layers.words).in?.settings.duration).toBe(0.7); }
    { const { c } = await run('text', ['words', 'box']); expect(c.layers.words.props).toMatchObject({ text: 'Salut', size: 96, weight: 800, tracking: 0.02, color: '#FFC857' }); expect(c.layers.box.props!.size).toEqual([100, 100]); }
    { const { c } = await run('color', ['box', 'words']); expect(c.layers.box.props!.fill).toBe('#FFC857'); expect(c.layers.words.props!.color).toBe('#FFC857'); }
    // a style needs a chosen layer
    const doc = target(), e = mine.find((x) => x.id === 'preset:mine-color')!;
    expect(await shelfOps(e, { doc, compId: doc.root, selection: [], time: 0, reg })).toEqual({ needs: 'selection' });
  });
});

describe('saving a preset (F3.2)', () => {
  it('writes a project\'s preset as a module of data, added to the document, and reads it back', async () => {
    const { savePreset, readPresetModule, presetModule } = await import('../src/my-presets.ts');
    const doc = source(), written = new Map<string, string>();
    const r = await savePreset({ layer: 'title', kind: 'text', name: 'Big title', folder: 'Brand', where: 'project' }, {
      doc, compId: doc.root, selection: [], registry: base,
      writeFile: async (path, data) => { written.set(path, data); return path; },
    });
    const [path, code] = [...written][0];
    expect(path).toBe('plugins/preset-big-title.js');
    const read = readPresetModule(code)!;
    expect(read.meta.name).toBe('Big title');
    expect(read.presets[0]).toMatchObject({ name: 'my-big-title', kept: true, folder: 'Brand', text: { size: 96, weight: 800 } });
    const after = applyOps(doc, r.ops).doc;
    expect(after.plugins).toContain('preset-big-title');
    expect(after.assets['preset-big-title']).toMatchObject({ type: 'module', src: path });
    // anything but data is refused as a preset
    expect(readPresetModule(`${presetModule({ name: 'x' }, read.presets)}console.log(1);\n`)).toBeNull();
    expect(readPresetModule('export const meta = {"name":"x"};\nexport const presets = [];\n')).toBeNull();
    await expect(savePreset({ layer: 'pair', kind: 'text' }, { doc, compId: doc.root, selection: [], registry: base, writeFile: async (p) => p })).rejects.toThrow(/no text to keep/);
  });
});

describe('a preset as a file (F3.3)', () => {
  it('packs a project\'s preset with the files it names and their licence, as data', async () => {
    const { presetFile, readPresetModule, removeProjectPresetOps } = await import('../src/my-presets.ts');
    const { readPluginPackage } = await import('@tramme/project');
    const doc = source();
    doc.assets.stamp = { type: 'image', src: 'assets/stamp.png', licence: 'CC0-1.0' };
    doc.assets['preset-seal'] = { type: 'module', src: 'plugins/preset-seal.js', name: 'preset-seal' };
    doc.plugins = ['preset-seal'];
    const preset = { name: 'my-seal', title: 'Seal', kept: true, layer: { type: 'image', props: { image: 'stamp' } } };
    const f = await presetFile(preset, 'preset-seal', doc, async () => new Blob([new Uint8Array([137, 80, 78, 71])]));
    expect(f.name).toBe('seal.tramme-preset');
    const pack = readPluginPackage(new Uint8Array(await f.arrayBuffer()));
    const read = readPresetModule(pack.module)!;
    expect(read.presets[0].files).toEqual({ stamp: { path: 'files/stamp-stamp.png', type: 'image', licence: 'CC0-1.0' } });
    expect([...pack.files.get('files/stamp-stamp.png')!]).toEqual([137, 80, 78, 71]);
    // taken out of the project: its module and its place among the plugins
    const out = applyOps(doc, removeProjectPresetOps(doc, 'preset-seal')).doc;
    expect(out.plugins).toBeUndefined();
    expect(out.assets['preset-seal']).toBeUndefined();
    await expect(presetFile(preset, 'nobody', doc, async () => null)).rejects.toThrow(/not one of my presets/);
  });
});
