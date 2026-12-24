// An export stopped by one layer can be made again without it (plan B18): the layer is hidden in a
// copy, the document left as it is; the message says which layer, when and why.

import { describe, expect, it } from 'vitest';
import { newProject } from '@tramme/project';
import { LayerExportError, withoutLayer } from '../src/webexport.ts';

describe('an export without the layer that stopped it', () => {
  const doc = () => {
    const d = newProject({ name: 'Film', width: 64, height: 64, fps: 1, duration: 1 }).doc;
    d.compositions.main.layers.badge = { type: 'shape.rect', name: 'Badge', props: {}, transform: {} } as never;
    d.compositions.main.order = ['badge'];
    d.compositions.inner = { ...structuredClone(d.compositions.main), layers: { deep: { type: 'shape.rect', props: {}, transform: {} } as never }, order: ['deep'] };
    return d;
  };

  it('hides the layer in a copy', () => {
    const d = doc(), out = withoutLayer(d, { id: 'badge', compId: 'main' }, 'main');
    expect(out.compositions.main.layers.badge.visible).toBe(false);
    expect(d.compositions.main.layers.badge.visible).toBeUndefined();
  });

  it('finds the composition of a layer that failed while drawing', () => {
    const out = withoutLayer(doc(), { id: 'deep', compId: '' }, 'main');
    expect(out.compositions.inner.layers.deep.visible).toBe(false);
  });

  it('says the layer, the instant and the cause', () => {
    const e = new LayerExportError({ id: 'badge', name: 'Badge', compId: 'main', t: 1.5, reason: 'nowhere is not defined' });
    expect(e.message).toMatch(/Badge.*1\.50.*nowhere is not defined/);
    expect(e.layer.id).toBe('badge');
  });

  it('leaves out a file that cannot be read, with every layer that uses it (plan D12)', () => {
    const d = doc();
    d.assets.pic = { type: 'image', src: 'assets/gone.png' } as never;
    d.compositions.main.layers.a = { type: 'image', props: { image: 'pic' }, transform: {} } as never;
    d.compositions.inner.layers.b = { type: 'image', props: { image: 'pic' }, transform: {} } as never;
    const out = withoutLayer(d, { id: 'a', compId: 'main', asset: 'pic' }, 'main');
    expect(out.assets.pic).toBeUndefined();
    expect([out.compositions.main.layers.a.visible, out.compositions.inner.layers.b.visible]).toEqual([false, false]);
    expect(out.compositions.main.layers.a.props).toEqual({ image: null });
    expect(out.compositions.main.layers.badge.visible).toBeUndefined();
    expect(d.assets.pic).toBeDefined();
  });
});
