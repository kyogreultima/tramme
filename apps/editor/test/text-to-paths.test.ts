import { describe, expect, it } from 'vitest';
import { newProject } from '@tramme/project';
import { editorRegistry } from '../src/vocabulary.ts';
import { textToPathsOps } from '../src/text-to-paths.ts';

const reg = editorRegistry();

describe('convert to paths (plan I7)', () => {
  it('says why a text cannot be converted: no font file, a file that cannot be read', async () => {
    const doc = newProject({ name: 'p', width: 640, height: 360, fps: 30, duration: 2 }).doc;
    const c = doc.compositions[doc.root];
    c.layers.t = { type: 'text', name: 'T', props: { text: 'Hi', size: 60 } };
    c.layers.r = { type: 'shape.rect', name: 'R', props: { size: [10, 10] } };
    c.order = ['t', 'r'];
    expect(await textToPathsOps(doc, doc.root, 't', 0, reg, 'one', async () => null)).toEqual({ error: 'font' });
    c.layers.t.props!.font = 'f';
    doc.assets.f = { type: 'font', src: 'data:font/ttf;base64,AAAA' } as never;
    expect(await textToPathsOps(doc, doc.root, 't', 0, reg, 'one', async () => null)).toEqual({ error: 'unreadable' });
    expect(await textToPathsOps(doc, doc.root, 'r', 0, reg, 'one', async () => null)).toEqual({ error: 'empty' });
  });
});
