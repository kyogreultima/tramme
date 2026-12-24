// @vitest-environment happy-dom
// Files from the desktop dropped on the editor (plan C16): on the picture, the layer goes under the
// pointer; on a track, the clips go at the time pointed at, one after another; anywhere else, into
// the resources; the browser never opens the file instead, and a veil says what will happen.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { newProject } from '@tramme/project';
import type { TrammeDoc } from '@tramme/core';
import * as perception from '../src/perception.ts';

const imported = vi.hoisted(() => ({ ids: [] as string[], calls: 0 }));
vi.mock('../src/ui/LeftPanel.tsx', async (orig) => ({
  ...(await orig<typeof import('../src/ui/LeftPanel.tsx')>()),
  importFiles: vi.fn(async () => { imported.calls++; return imported.ids; }),
}));

const { S, load } = await import('../src/state.ts');
const { dropHint, dropOnPicture, dropOnTrack, takeDrag, useFileDrops } = await import('../src/ui/file-drop.tsx');
const { placeAssetsInRow } = await import('../src/ui/timeline/place.ts');

const files = (n = 1) => ({ types: ['Files'], items: Array.from({ length: n }, () => ({})), files: [], dropEffect: 'none' }) as unknown as DataTransfer;
const drag = (type: string, dt: DataTransfer) => { const e = new Event(type, { bubbles: true, cancelable: true }); Object.defineProperty(e, 'dataTransfer', { value: dt }); return e as DragEvent; };

let previous: { project: unknown; docUrl: string; doc: TrammeDoc; compId: string };
beforeEach(() => {
  previous = { project: S.project.peek(), docUrl: S.docUrl.peek(), doc: S.doc.peek(), compId: S.compId.peek() };
  const p = newProject({ name: 'Drop', width: 640, height: 360, fps: 30, duration: 10 });
  p.doc.assets.one = { type: 'video', src: 'assets/one.mp4', name: 'one' };
  p.doc.assets.two = { type: 'video', src: 'assets/two.mp4', name: 'two' };
  p.doc.assets.pic = { type: 'image', src: 'assets/pic.png', name: 'pic' };
  p.doc.compositions.seq = { name: 'Seq', kind: 'sequence', width: 640, height: 360, fps: 30, duration: 10, background: null, tracks: [{ id: 'V1', kind: 'video' }, { id: 'A1', kind: 'audio' }], layers: {}, order: [] };
  load(p.doc as TrammeDoc, p.manifest, 'https://tramme.test/projects/drop/document.tramme.json', '');
  vi.spyOn(perception, 'mediaDuration').mockResolvedValue(2);
  vi.spyOn(perception, 'hasSound').mockResolvedValue(false);
  imported.ids = []; imported.calls = 0;
});
afterEach(() => {
  vi.restoreAllMocks();
  S.project.value = previous.project as never; S.docUrl.value = previous.docUrl; S.doc.value = previous.doc; S.compId.value = previous.compId;
  dropHint.value = null;
});

describe('files dropped on a track', () => {
  it('go at the time pointed at, one after another', async () => {
    S.compId.value = 'seq';
    const ids = await placeAssetsInRow(['one', 'two'], 1, 'V1', 'overwrite');
    const layers = S.doc.peek().compositions.seq.layers;
    expect(ids.map((id) => [layers[id].track, layers[id].in, layers[id].out])).toEqual([['V1', 1, 3], ['V1', 3, 5]]);
  });

  it('are imported first, then placed', async () => {
    S.compId.value = 'seq';
    imported.ids = ['one', 'two'];
    await dropOnTrack(files(2), 0, 'V1', 'insert');
    expect(imported.calls).toBe(1);
    expect(Object.values(S.doc.peek().compositions.seq.layers).filter((l) => l.type === 'video').map((l) => [l.in, l.out])).toEqual([[0, 2], [2, 4]]);
  });
});

describe('files dropped on the picture', () => {
  it('make layers whose middle is under the pointer', async () => {
    imported.ids = ['pic'];
    await dropOnPicture(files(), [100, 50]);
    const c = S.doc.peek().compositions[S.doc.peek().root];
    const layer = Object.values(c.layers).find((l) => l.type === 'image')!;
    expect(layer.transform!.position).toEqual([100, 50]);
  });
});

describe('files dropped anywhere else', () => {
  let host: HTMLElement;
  beforeEach(() => { host = document.createElement('div'); document.body.append(host); act(() => { render(h(() => { useFileDrops(); return h('p', { id: 'spot' }, 'x'); }, null), host); }); });
  afterEach(() => { act(() => { render(null, host); }); host.remove(); });

  it('are taken by the editor, the veil saying they go into the resources', async () => {
    const over = drag('dragover', files(3));
    document.getElementById('spot')!.dispatchEvent(over);
    expect(over.defaultPrevented).toBe(true);
    expect(dropHint.value).toMatch(/3/);
    const drop = drag('drop', files(3));
    document.getElementById('spot')!.dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(true);
    expect(dropHint.value).toBeNull();
    await vi.waitFor(() => expect(imported.calls).toBe(1));
  });

  it('leave a place that takes them its own veil, and one with its own look none', () => {
    const spot = document.getElementById('spot')!;
    const zone = (e: Event) => takeDrag(e as DragEvent, 'here');
    spot.addEventListener('dragover', zone);
    spot.dispatchEvent(drag('dragover', files()));
    expect(dropHint.value).toBe('here');
    spot.removeEventListener('dragover', zone);
    const own = (e: Event) => e.preventDefault();
    spot.addEventListener('dragover', own);
    spot.dispatchEvent(drag('dragover', files()));
    expect(dropHint.value).toBeNull();
    const drop = drag('drop', files());
    spot.addEventListener('drop', own);
    spot.dispatchEvent(drop);
    expect(imported.calls).toBe(0);
  });
});
