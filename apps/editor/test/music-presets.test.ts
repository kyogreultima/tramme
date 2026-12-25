// The music presets (plan H14): the selected layers moved by the composition's first sound.

import { describe, expect, it } from 'vitest';
import { addLayer, applyOps, validate, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { EDITOR_PRESETS, styleOps } from '../src/presets.ts';
import { presetProblems } from '../src/preset-check.ts';
import { presetEntry } from '../src/shelf.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();
const preset = (name: string) => EDITOR_PRESETS.find((p) => p.name === name)!;

function film(): TrammeDoc {
  let { doc } = newProject({ name: 'Music', width: 1080, height: 1080, fps: 30, duration: 4 });
  doc = { ...doc, assets: { ...doc.assets, song: { type: 'audio', src: 'song.mp3' } } };
  doc = applyOps(doc, addLayer(doc, 'main', 'music', { type: 'audio', props: { audio: 'song' } })).doc;
  doc = applyOps(doc, addLayer(doc, 'main', 'logo', { type: 'shape.rect', transform: { position: [540, 540], scale: [1.5, 1.5] }, props: { size: [200, 200] } })).doc;
  return doc;
}

describe('the music presets', () => {
  it('are in the library under animations, and pass the preset checks', async () => {
    for (const name of ['music-kick-pulse', 'music-highs-glow', 'music-impact-shake']) {
      expect(presetEntry(reg, preset(name))?.category, name).toBe('animations');
      expect(await presetProblems(preset(name), reg), name).toEqual([]);
    }
  });

  it('move the selected layer with the composition\'s sound: its scale, a glow\'s strength, its turn and place', () => {
    const doc = film();
    const logo = () => (applied as TrammeDoc).compositions.main.layers.logo;
    let applied: TrammeDoc = applyOps(doc, styleOps(doc, 'main', ['logo'], reg, preset('music-kick-pulse')) as never).doc;
    expect(logo().transform?.scale).toEqual({ $v: [1.5, 1.5], $mod: [{ type: 'react', source: 'music', signal: 'band', low: 40, high: 120, amount: 0.08, threshold: 0.45, release: 0.15 }] });
    applied = applyOps(applied, styleOps(applied, 'main', ['logo'], reg, preset('music-highs-glow')) as never).doc;
    const glow = logo().effects!.find((e) => e.type === 'fx.glow')!;
    expect((glow.props!.strength as { $mod: { source: string; low: number }[] }).$mod[0]).toMatchObject({ type: 'react', source: 'music', low: 4000 });
    applied = applyOps(applied, styleOps(applied, 'main', ['logo'], reg, preset('music-impact-shake')) as never).doc;
    expect(logo().transform?.rotation).toMatchObject({ $v: 0, $mod: [{ type: 'react', signal: 'hit', amount: 3 }] });
    expect(logo().transform?.position).toMatchObject({ $v: [540, 540], $mod: [{ type: 'react', signal: 'hit' }] });
    // the pulse kept: a second preset adds to what is there
    expect((logo().transform?.scale as { $mod: unknown[] }).$mod).toHaveLength(1);
    expect(validate(applied, reg)).toEqual([]);
  });

  it('ask for a selection first', () => {
    expect(styleOps(film(), 'main', [], reg, preset('music-kick-pulse'))).toBe('needs-selection');
  });
});
