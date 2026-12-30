import { describe, expect, it } from 'vitest';
import { applyOps, validate, type Op, type TrammeDoc } from '@tramme/core';
import { familyOf, linkedOps } from '../src/format-links.ts';
import { formatOps } from '../src/film-formats.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();
const film = (): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'Film' }, root: 'main', assets: {}, tokens: {},
  compositions: {
    main: {
      name: 'Film', width: 1920, height: 1080, fps: 30, duration: 4, background: '#101418', order: ['title', 'box'],
      layers: {
        title: { type: 'text', transform: { position: [960, 400] }, props: { text: 'Hello', size: 90 } },
        box: { type: 'shape.rect', transform: { position: [960, 700] }, props: { size: [400, 80], fill: '#3366ff' } },
      },
    },
  },
} as TrammeDoc);

/** the film with its vertical and square formats */
function withFormats() {
  let doc = film();
  for (const [W, H] of [[1080, 1920], [1080, 1080]]) doc = applyOps(doc, formatOps(doc, reg, 'main', W, H).ops).doc;
  return doc;
}
/** a change and what the link adds to it, applied as one step */
const change = (doc: TrammeDoc, ops: Op[]) => applyOps(doc, [...ops, ...linkedOps(doc, ops)]).doc;

describe('linked formats (plan S5.2)', () => {
  it('links each format to the film, and validates the link', () => {
    const doc = withFormats();
    expect(familyOf(doc, 'main')).toEqual(['main', 'main-9x16', 'main-1x1']);
    expect(familyOf(doc, 'main-1x1')).toEqual(['main', 'main-9x16', 'main-1x1']);
    expect(validate(doc, reg)).toEqual([]);
    const bad = structuredClone(doc);
    bad.compositions['main-1x1'].linked = 'main-9x16';
    expect(validate(bad, reg).map((x) => x.path)).toEqual(['/compositions/main-1x1/linked']);
    bad.compositions['main-1x1'].linked = 'nowhere';
    expect(validate(bad, reg)[0].message).toMatch(/unknown composition/);
  });

  it('changes a text and a colour everywhere, from any format', () => {
    let doc = withFormats();
    doc = change(doc, [{ op: 'replace', path: '/compositions/main/layers/title/props/text', value: 'Bonjour' }]);
    for (const c of ['main', 'main-9x16', 'main-1x1']) expect(doc.compositions[c].layers.title.props!.text).toBe('Bonjour');
    doc = change(doc, [{ op: 'replace', path: '/compositions/main-9x16/layers/box/props/fill', value: '#ff0000' }]);
    for (const c of ['main', 'main-9x16', 'main-1x1']) expect(doc.compositions[c].layers.box.props!.fill).toBe('#ff0000');
  });

  it('keeps a place, a scale and a size to the format they were changed in', () => {
    let doc = withFormats();
    const square = structuredClone(doc.compositions['main-1x1'].layers.box);
    doc = change(doc, [
      { op: 'replace', path: '/compositions/main-9x16/layers/box/transform/position', value: [100, 100] },
      { op: 'replace', path: '/compositions/main-9x16/layers/box/props/size', value: [900, 80] },
    ]);
    expect(doc.compositions['main-9x16'].layers.box.transform!.position).toEqual([100, 100]);
    expect(doc.compositions['main-1x1'].layers.box).toEqual(square);
    expect(doc.compositions.main.layers.box.transform!.position).toEqual([960, 700]);
    // an animation of the opacity is content: carried, the place still each one's
    doc = change(doc, [{ op: 'add', path: '/compositions/main/layers/box/transform/opacity', value: { $k: [{ t: 0, v: 0 }, { t: 1, v: 1 }] } }]);
    expect(doc.compositions['main-1x1'].layers.box.transform!.opacity).toEqual({ $k: [{ t: 0, v: 0 }, { t: 1, v: 1 }] });
    expect(doc.compositions['main-1x1'].layers.box.transform!.position).toEqual(square.transform!.position);
  });

  it('adds and removes a layer everywhere, in the same order, and carries the length and the markers', () => {
    let doc = withFormats();
    doc = change(doc, [
      { op: 'add', path: '/compositions/main/layers/logo', value: { type: 'shape.ellipse', transform: { position: [1760, 160] }, props: { size: [80, 80], fill: '#fff' } } },
      { op: 'add', path: '/compositions/main/order/-', value: 'logo' },
      { op: 'replace', path: '/compositions/main/duration', value: 6 },
      { op: 'add', path: '/compositions/main/markers', value: [{ id: 'm1', t: 2, label: 'Two' }] },
    ]);
    for (const c of ['main-9x16', 'main-1x1']) {
      const x = doc.compositions[c];
      expect(x.order).toEqual(['title', 'box', 'logo']);
      expect(x.duration).toBe(6);
      expect(x.markers).toEqual([{ id: 'm1', t: 2, label: 'Two' }]);
      const [px, py] = x.layers.logo.transform!.position as number[];
      expect(px).toBeGreaterThan(x.width / 2);
      expect(py).toBeLessThan(x.height / 2);
    }
    expect(validate(doc, reg)).toEqual([]);
    doc = change(doc, [{ op: 'remove', path: '/compositions/main-1x1/layers/title' }, { op: 'replace', path: '/compositions/main-1x1/order', value: ['box', 'logo'] }]);
    for (const c of ['main', 'main-9x16', 'main-1x1']) {
      expect('title' in doc.compositions[c].layers).toBe(false);
      expect(doc.compositions[c].order).toEqual(['box', 'logo']);
    }
  });

  it('keeps the formats linked to one another when the film itself is removed', () => {
    let doc = withFormats();
    doc.root = 'main-9x16';
    doc = change(doc, [{ op: 'remove', path: '/compositions/main' }]);
    expect(doc.compositions['main-9x16'].linked).toBeUndefined();
    expect(doc.compositions['main-1x1'].linked).toBe('main-9x16');
    expect(validate(doc, reg)).toEqual([]);
  });

  it('adds nothing to a change in a composition without formats', () => {
    const doc = film();
    expect(linkedOps(doc, [{ op: 'replace', path: '/compositions/main/layers/title/props/text', value: 'Bonjour' }])).toEqual([]);
  });
});
