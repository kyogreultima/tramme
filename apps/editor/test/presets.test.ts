import { describe, expect, it } from 'vitest';
import { addLayer, applyOps, validate } from '@tramme/core';
import { newProject } from '@tramme/project';
import { editorRegistry } from '../src/vocabulary.ts';

describe('presets', () => {
  const reg = editorRegistry();

  it('each one is a valid layer of a composition', () => {
    let { doc } = newProject({ name: 'Presets', width: 1080, height: 1080, fps: 30, duration: 4 });
    for (const { preset } of reg.listPresets().filter(({ preset }) => preset.layer)) {
      doc = applyOps(doc, addLayer(doc, 'main', preset.name, { ...preset.layer!, transform: { position: [540, 540], ...preset.layer!.transform } })).doc;
    }
    expect(Object.keys(doc.compositions.main.layers)).toEqual(['neon-title', 'frosted-card', 'light-leak', 'spotlight']);
    expect(validate(doc, reg)).toEqual([]);
  });

  it('come from plugins too, and a malformed one is refused', () => {
    const more = reg.clone().use({ presets: [{ name: 'dot', layer: { type: 'shape.ellipse' } }] }, 'mine');
    expect(more.listPresets().at(-1)).toMatchObject({ from: 'mine', preset: { name: 'dot' } });
    expect(() => reg.clone().use({ presets: [{ name: 'bad', layer: {} as never }] }, 'mine')).toThrow(/malformed preset/);
    expect(() => reg.clone().use({ presets: [{ name: 'bad' }] }, 'mine')).toThrow(/malformed preset/);
    expect(() => reg.clone().use({ presets: [{ name: 'bad', effects: [{ props: {} }] as never }] }, 'mine')).toThrow(/malformed preset/);
  });

  it('stack effects on the selected layers at once', () => {
    let { doc } = newProject({ name: 'Presets', width: 1080, height: 1080, fps: 30, duration: 4 });
    doc = applyOps(doc, addLayer(doc, 'main', 'text', { type: 'text', props: { text: 'Hi', size: 80 } })).doc;
    doc = applyOps(doc, addLayer(doc, 'main', 'rect', { type: 'shape.rect', props: { size: [400, 300] } })).doc;
    const [textId, rectId] = Object.keys(doc.compositions.main.layers);
    const stack = reg.listPresets().find(({ preset }) => preset.name === 'readable-title')!.preset;
    const ops = [textId, rectId].flatMap((id) => {
      const base = `/compositions/main/layers/${id}`;
      return [{ op: 'add' as const, path: `${base}/effects`, value: stack.effects!.map((e, i) => ({ id: `${e.type.split('.').pop()}-${i + 1}`, type: e.type, ...(e.props ? { props: e.props } : {}) })) }];
    });
    doc = applyOps(doc, ops).doc;
    expect(doc.compositions.main.layers[textId].effects).toHaveLength(2);
    expect(doc.compositions.main.layers[rectId].effects).toHaveLength(2);
    expect(doc.compositions.main.layers[textId].effects![0]).toMatchObject({ type: 'fx.shadow', props: { blur: 18 } });
    expect(validate(doc, reg)).toEqual([]);
    // the four built-in stacks only use effects the registry knows, with props it takes
    for (const { preset } of reg.listPresets().filter(({ preset }) => preset.effects)) {
      expect(preset.effects!.length).toBeGreaterThan(0);
      for (const e of preset.effects!) expect(reg.hasEffect(e.type)).toBe(true);
    }
  });

  it('give the rectangle a corner radius handle on its top edge', () => {
    const rect = reg.node('shape.rect');
    expect(rect.handles!({ size: [200, 100], radius: 20 })).toEqual([{ prop: 'radius', kind: 'distance', at: [80, -50], from: [100, -50] }]);
  });
});

describe('an effect stack applied', () => {
  const reg = editorRegistry();
  const stacks = reg.listPresets().filter(({ preset }) => !preset.layer && preset.effects?.length).map(({ preset }) => preset);
  const project = () => {
    let { doc } = newProject({ name: 'Stacks', width: 1080, height: 1080, fps: 30, duration: 4 });
    doc = applyOps(doc, addLayer(doc, 'main', 'box', { type: 'shape.rect', transform: { position: [540, 540] }, props: { size: [400, 400], fill: '#FF0000' } })).doc;
    return doc;
  };

  it('lands on the selected layer twice in a row, alone or after another, each effect its own', async () => {
    const { stackOps } = await import('../src/presets.ts');
    expect(stacks.length).toBeGreaterThan(3);
    for (const p of stacks) {
      for (const before of [null, ...stacks.filter((x) => x !== p).slice(0, 1)]) {
        let doc = project();
        for (const q of [before, p, p]) {
          if (!q) continue;
          const out = stackOps(doc, 'main', ['box'], reg, q);
          expect(out, q.name).not.toBe('needs-selection');
          doc = applyOps(doc, (out as unknown as { ops: never[] }).ops).doc;
          expect(validate(doc, reg), `${before?.name ?? 'alone'} then ${p.name}`).toEqual([]);
        }
        const effects = [...(doc.compositions.main.layers.box.effects ?? []), ...(doc.compositions.main.effects ?? [])];
        expect(new Set(effects.map((e) => e.id)).size, p.name).toBe(effects.length);
        expect(effects.every((e) => typeof e.type === 'string'), p.name).toBe(true);
      }
    }
  });

  it('puts its finishing effects on the composition, and needs no selection when it has nothing else', async () => {
    const { stackOps } = await import('../src/presets.ts');
    const finishing = (type: string) => reg.hasEffect(type) && reg.effect(type).stage === 'finish';
    const onlyFinish = stacks.find((p) => p.effects!.every((e) => finishing(e.type)));
    if (onlyFinish) {
      const out = stackOps(project(), 'main', [], reg, onlyFinish);
      expect(out).toMatchObject({ onLayers: 0, onFrame: onlyFinish.effects!.length });
    }
    const layerOnes = stacks.find((p) => p.effects!.some((e) => !finishing(e.type)))!;
    expect(stackOps(project(), 'main', [], reg, layerOnes)).toBe('needs-selection');
    // a finishing effect never lands on a layer
    for (const p of stacks) {
      const out = stackOps(project(), 'main', ['box'], reg, p) as { ops: { path: string; value: unknown }[] };
      for (const op of out.ops) {
        const list = (Array.isArray(op.value) ? op.value : [op.value]) as { type: string }[];
        if (op.path.includes('/layers/')) for (const e of list) expect(finishing(e.type), `${p.name}: ${e.type} on a layer`).toBe(false);
      }
    }
  });
});
