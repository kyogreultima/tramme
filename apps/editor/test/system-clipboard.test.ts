// Layers on the system's clipboard (plan K13.2): the copy with the files, tokens and styles its layers use, read back,
// and made another project's own (its files brought in, its tokens added, the layers naming the new files).

import { describe, expect, it } from 'vitest';
import type { TrammeDoc } from '@tramme/core';
import { editorRegistry } from '../src/vocabulary.ts';
import { fragmentOf } from '../src/layer-clipboard.ts';
import { adoptEnvelope, envelopeOf, readEnvelope } from '../src/system-clipboard.ts';

const reg = editorRegistry(), known = (type: string) => reg.hasNode(type);
const from = (): TrammeDoc => ({ schema: 'tramme/1', meta: { title: 'a' }, root: 'm', tokens: { accent: { type: 'color', value: '#FF4F79' }, other: { type: 'color', value: '#000000' } }, assets: { pic: { type: 'image', src: 'assets/pic.png', hash: 'h1' }, inter: { type: 'font', src: 'assets/Inter.woff2', family: 'Inter' } }, styles: { glow: { effects: [] } as never }, compositions: { m: { name: 'M', width: 400, height: 300, fps: 10, duration: 4, order: ['g'], layers: {
  g: { type: 'group', children: ['i', 't'] },
  i: { type: 'image', props: { image: 'pic', size: [100, 100] } },
  t: { type: 'text', styles: [{ style: 'glow' }], props: { text: 'Hi', font: 'inter', color: '@accent' } },
} } } } as unknown as TrammeDoc);

describe('layers on the system\'s clipboard (plan K13.2)', () => {
  it('carries the files, tokens and styles the layers use, files by their address', () => {
    const d = from(), env = envelopeOf(d, fragmentOf(d, 'm', ['g'])!, reg, 'http://ed.test/api/projects/a/document.json', known);
    expect(Object.keys(env.assets).sort()).toEqual(['inter', 'pic']);
    expect(env.assets.pic.url).toBe('http://ed.test/api/projects/a/assets/pic.png');
    expect(Object.keys(env.tokens)).toEqual(['accent']);
    expect(Object.keys(env.styles)).toEqual(['glow']);
    expect(env.plugins).toEqual([]);
    expect(readEnvelope(JSON.stringify(env))?.fragment.tops).toEqual(['g']);
    expect(readEnvelope('hello')).toBeNull();
    expect(readEnvelope('{"tramme":"clip/1"}')).toBeNull();
  });
  it('is pasted as it is in the same project', async () => {
    const d = from(), env = envelopeOf(d, fragmentOf(d, 'm', ['g'])!, reg, 'http://ed.test/api/projects/a/document.json', known);
    const got = await adoptEnvelope(d, env, reg, 'http://ed.test/api/projects/a/document.json', async () => { throw new Error('not asked'); });
    expect(got.fragment.layers.i.props!.image).toBe('pic');
    expect(got.tokens).toEqual({});
  });
  it('is made another project\'s own: its files brought in, the tokens it lacks added', async () => {
    const d = from(), env = envelopeOf(d, fragmentOf(d, 'm', ['g'])!, reg, 'http://ed.test/api/projects/a/document.json', known);
    const target = { ...from(), tokens: { accent: { type: 'color', value: '#00FF00' } }, assets: {}, styles: {} } as unknown as TrammeDoc;
    const asked: string[] = [];
    const got = await adoptEnvelope(target, env, reg, 'http://ed.test/api/projects/b/document.json', async (a, id) => { asked.push(a.url); return `${id}-b`; });
    expect(asked.sort()).toEqual(['http://ed.test/api/projects/a/assets/Inter.woff2', 'http://ed.test/api/projects/a/assets/pic.png']);
    expect(got.fragment.layers.i.props!.image).toBe('pic-b');
    expect(got.fragment.layers.t.props!.font).toBe('inter-b');
    // its own accent kept
    expect(got.tokens).toEqual({});
    expect(Object.keys(got.styles)).toEqual(['glow']);
    // pasted as from another composition: into no group of this one
    expect(got.fragment.compId).not.toBe('m');
  });
});

describe('pasting from elsewhere (plan K13.3)', async () => {
  const { pastedOf, pastedName } = await import('../src/system-clipboard.ts');
  it('tells files, drawings, links and words apart', () => {
    expect(pastedOf({ files: 1, text: 'x' })).toEqual({ kind: 'files' });
    expect(pastedOf({ files: 0, text: '<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>\n' }).kind).toBe('svg');
    expect(pastedOf({ files: 0, text: '<svg><rect/>' }).kind).toBe('text');
    expect(pastedOf({ files: 0, text: ' https://example.com/a?b=1 ' })).toEqual({ kind: 'link', url: 'https://example.com/a?b=1' });
    expect(pastedOf({ files: 0, text: 'see https://example.com' }).kind).toBe('text');
    expect(pastedOf({ files: 0, text: 'Two\r\nlines\n\n' })).toEqual({ kind: 'text', text: 'Two\nlines' });
    expect(pastedOf({ files: 0, text: '   ' })).toEqual({ kind: 'none' });
  });
  it('names a pasted text by its first words, a link by its site', () => {
    expect(pastedName({ kind: 'link', url: 'https://www.example.com/x' })).toBe('example.com');
    expect(pastedName({ kind: 'text', text: 'Hello there\nsecond' })).toBe('Hello there');
    expect(pastedName({ kind: 'text', text: 'a'.repeat(40) }).length).toBe(32);
  });
});
