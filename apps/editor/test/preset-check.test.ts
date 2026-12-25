// Plan F16: a broken preset cannot be delivered. Every preset of the editor and of the packs passes the check
// (known types and settings within their bounds, a thumbnail, effects where they belong, files under licence,
// texts in French), and each way of being broken is caught.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { PluginModule, PresetType } from '@tramme/core';
import { editorRegistry } from '../src/vocabulary.ts';
import { EDITOR_PRESETS } from '../src/presets.ts';
import { checkPresets, pluginPresetProblems, presetProblems } from '../src/preset-check.ts';

const root = new URL('../../../', import.meta.url);
const frJson = JSON.parse(readFileSync(new URL('apps/editor/src/i18n/fr.json', root), 'utf8'));
const content: Record<string, string> = frJson.content;
/** the French of a text as the editor finds it: an English text the content block translates, or a key of the messages */
const french = (more: Record<string, string> = {}) => (s: string): string | undefined => {
  if (more[s] ?? content[s]) return more[s] ?? content[s];
  const v = s.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), frJson);
  return typeof v === 'string' ? v : undefined;
};
const index: { file: string }[] = JSON.parse(readFileSync(new URL('plugins/index.json', root), 'utf8'));

describe('the presets Tramme delivers', () => {
  it('the editor\'s own pass the check', async () => {
    const reg = editorRegistry();
    expect(await checkPresets(EDITOR_PRESETS, reg, { french: french() })).toEqual([]);
  }, 120_000);

  it('each pack\'s pass the check', async () => {
    const problems: string[] = [];
    for (const { file } of index) {
      const mod = await import(new URL(`plugins/${file}`, root).href) as PluginModule & { presets?: PresetType[]; messages?: { fr?: Record<string, string> } };
      if (!mod.presets?.length) continue;
      const reg = editorRegistry().use(mod, file);
      for (const x of await checkPresets(mod.presets, reg, { french: french(mod.messages?.fr) })) problems.push(`${file} ${x.preset}: ${x.problem}`);
    }
    expect(problems).toEqual([]);
  }, 240_000);
});

describe('a broken preset', () => {
  const reg = editorRegistry();
  const fr = { 'Box': 'Boîte', 'a box': 'une boîte' };
  const check = (p: Partial<PresetType>) => presetProblems({ name: 'box', title: 'Box', description: 'a box', ...p } as PresetType, reg, { french: (s) => fr[s as keyof typeof fr] });
  const box = { type: 'shape.rect', props: { size: [200, 100], fill: '#2EC4B6' } };

  it('a sound one passes', async () => {
    expect(await check({ layer: box })).toEqual([]);
    expect(await check({ effects: [{ type: 'fx.blur', props: { radius: 4 } }] })).toEqual([]);
  });
  it('an unknown type, effect or animation is caught', async () => {
    expect((await check({ layer: { type: 'shape.nope', props: {} } })).join()).toContain('unknown type "shape.nope"');
    expect((await check({ effects: [{ type: 'fx.nope' }] })).join()).toContain('unknown effect "fx.nope"');
    expect((await check({ motion: [{ role: 'in', kind: 'teleport' }] })).join()).toContain('unknown animation "teleport"');
  });
  it('an unknown setting, or a number out of its bounds, is caught', async () => {
    expect((await check({ layer: { ...box, props: { ...box.props, sparkle: 3 } } })).join()).toContain('unknown setting "sparkle"');
    expect((await check({ effects: [{ type: 'fx.blur', props: { radius: -5 } }] })).join()).toContain('below its least value');
    expect((await check({ text: { glitter: 1 } })).join()).toContain('unknown setting "glitter"');
  });
  it('a finishing pass laid on a layer is caught (plan A14)', async () => {
    const finish = reg.listEffects().find((e) => e.stage === 'finish')!;
    expect((await check({ layer: { ...box, effects: [{ id: 'f', type: finish.type, props: {} }] } })).join()).toContain('does not go on a layer');
  });
  it('a text with no French is caught', async () => {
    expect((await check({ title: 'Crate', layer: box })).join()).toContain('"Crate" has no French');
  });
  it('a file not carried, or carried without its licence, is caught', async () => {
    const text = { type: 'text', props: { text: 'Hi', font: 'font-mine' } };
    expect((await check({ layer: text })).join()).toContain('uses the file "font-mine"');
    expect((await check({ layer: text, files: { 'font-mine': { path: 'files/mine.woff2', type: 'font' } } })).join()).toContain('file "font-mine": no licence');
    expect(await check({ layer: text, files: { 'font-mine': { path: 'files/mine.woff2', type: 'font', licence: 'OFL-1.1' } } })).toEqual([]);
  });
  it('one that does nothing has no thumbnail and is caught', async () => {
    expect((await check({ text: {} })).join()).toContain('no thumbnail');
  });
});

describe('a plugin bound for the marketplace', () => {
  const decl = (presets: PresetType[], nodes: unknown[] = []) => ({ id: 'publish:mine.js', meta: { name: 'mine' }, tools: [], checks: [], nodes, effects: [], modifiers: [], tours: [], messages: {}, presets }) as never;

  it('passes with sound presets, in its author\'s own words, on its own nodes too', async () => {
    const reg = editorRegistry();
    expect(await pluginPresetProblems(decl([{ name: 'my-card', title: 'Ma carte', layer: { type: 'shape.rect', props: { size: [300, 200], fill: '#FF4F79' } } }]), reg)).toEqual([]);
    const node = { type: 'mine.star', title: 'Star', category: 'Shapes', props: { size: { type: 'number', default: 100, min: 1 } } };
    expect(await pluginPresetProblems(decl([{ name: 'my-star', layer: { type: 'mine.star', props: { size: 80 } } }], [node]), reg)).toEqual([]);
  });

  it('is held back by a broken one, each problem named', async () => {
    const problems = await pluginPresetProblems(decl([{ name: 'my-glow', effects: [{ type: 'fx.glow', props: { radiance: 2 } }] }, { name: 'my-font', layer: { type: 'text', props: { text: 'Hi', font: 'font-x' } }, files: { 'font-x': { path: 'files/x.woff2', type: 'font' } } }]), editorRegistry());
    expect(problems).toEqual(expect.arrayContaining([
      { preset: 'my-glow', problem: 'fx.glow: unknown setting "radiance"' },
      { preset: 'my-font', problem: 'file "font-x": no licence' },
    ]));
  });
});
