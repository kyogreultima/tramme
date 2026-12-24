// The progress bar and the end card are tools of the editor (plan C20): offered in the "/" menu like
// the title or the lower third, not only to the assistant and the shorts.
import { describe, expect, it } from 'vitest';
import { applyOps, type TrammeDoc, type ToolContext } from '@tramme/core';
import { newProject } from '@tramme/project';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();
const ctx = (doc: TrammeDoc) => ({ doc, compId: doc.root, time: 1, selection: [] }) as unknown as ToolContext;

describe('the dressings in the "/" menu', () => {
  it('offers the progress bar and the end card', async () => {
    const doc = newProject({ name: 'T', width: 1280, height: 720, fps: 30, duration: 8 }).doc as TrammeDoc;
    const progress = await reg.tool('progress').tool.run({}, ctx(doc)) as { ops: never[] };
    const withBar = applyOps(doc, progress.ops).doc;
    expect(Object.values(withBar.compositions[doc.root].layers).some((l) => l.type === 'shape.rect' && l.in === 1)).toBe(true);
    const card = await reg.tool('end-card').tool.run({ text: 'Merci' }, ctx(withBar)) as { label: string; ops: never[] };
    const after = applyOps(withBar, card.ops).doc;
    expect(Object.values(after.compositions[doc.root].layers).some((l) => l.type === 'comp')).toBe(true);
    expect(reg.tool('end-card').tool.input?.required).toEqual(['text']);
  });
});
