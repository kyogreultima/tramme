// Undo put to the test (plan E12): 500 sequences of changes drawn from a seed, on a project with
// layers, links, tracks, tokens and keyframes. Each change is either one of the editor's own (split,
// ripple delete, link, unlink, a track added, reorder, duplicate, group, ungroup, arrange, lock, shift,
// trim) or a JSON patch drawn anywhere in the document. After each one, undoing gives back the document
// as it was, byte for byte as it is saved, and redoing gives back the changed one; at the end, undoing
// everything gives the first document and redoing everything the last.

import { describe, expect, it } from 'vitest';
import { applyOps, History, rng, stringifyDoc, type Op, type TrammeDoc } from '@tramme/core';
import { addTrackOps, linkOps, reorderOps, rippleDeleteOps, splitAtOps, toSequenceOps, unlinkOps } from '@tramme/core';
import { shiftKeysOps, shiftLayerOps, trimInOps } from '@tramme/core';
import { newProject } from '@tramme/project';
import { arrangeOps, groupOps, lockOps, ungroupOps } from '../src/layer-ops.ts';
import { duplicateOps } from '../src/model.ts';
import { TEMPLATES } from '../src/templates.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();
const bytes = (d: unknown) => stringifyDoc(d);

/** a project with something of everything undo must give back */
function start(): TrammeDoc {
  let doc = newProject({ name: 'Undo', width: 1280, height: 720, fps: 30, duration: 10 }).doc;
  for (const [name, at] of [['title', 0.5], ['lower-third', 3], ['keyword', 5]] as const) doc = applyOps(doc, TEMPLATES[name].build(doc, doc.root, { at, text: 'Annuler, rétablir' }).ops).doc;
  doc = applyOps(doc, toSequenceOps(doc, doc.root)).doc;
  doc = applyOps(doc, [
    { op: 'add', path: '/tokens/brand', value: { type: 'color', value: '#e4572e' } },
    { op: 'add', path: '/tokens/gap', value: { type: 'number', value: 24, description: 'space' } },
  ]).doc;
  const c = doc.compositions[doc.root];
  doc = applyOps(doc, linkOps(doc, doc.root, c.order.slice(0, 2))).doc;
  return doc;
}

const pick = <T>(r: () => number, list: T[]): T => list[Math.floor(r() * list.length)];
const esc = (k: string) => k.replace(/~/g, '~0').replace(/\//g, '~1');

/** every container of the document, with its path (not the root) */
function containers(v: any, path = '', out: [string, any][] = []): [string, any][] {
  if (!v || typeof v !== 'object') return out;
  if (path) out.push([path, v]);
  for (const [k, x] of Object.entries(v)) containers(x, `${path}/${esc(k)}`, out);
  return out;
}
/** a small value of any JSON kind */
const value = (r: () => number): unknown => pick(r, [() => Math.round(r() * 1000) / 10, () => `v${Math.floor(r() * 99)}`, () => r() > 0.5, () => null, () => [1, 'a'], () => ({ k: r() > 0.5 ? 1 : 'x' })])();

/** a patch drawn anywhere: a key added, removed or replaced, an item inserted, removed or moved */
function patch(doc: TrammeDoc, r: () => number): Op[] {
  const [path, node] = pick(r, containers(doc));
  if (Array.isArray(node)) {
    const n = node.length, i = Math.floor(r() * (n + 1));
    const kind = n ? pick(r, ['add', 'remove', 'replace', 'move']) : 'add';
    if (kind === 'add') return [{ op: 'add', path: `${path}/${r() > 0.8 ? '-' : i}`, value: value(r) }];
    const j = Math.floor(r() * n);
    if (kind === 'remove') return [{ op: 'remove', path: `${path}/${j}` }];
    if (kind === 'replace') return [{ op: 'replace', path: `${path}/${j}`, value: value(r) }];
    return [{ op: 'move', from: `${path}/${j}`, path: `${path}/${Math.floor(r() * n)}` }];
  }
  const keys = Object.keys(node);
  const kind = keys.length ? pick(r, ['add', 'remove', 'replace', 'move', 'add-existing']) : 'add';
  if (kind === 'add') return [{ op: 'add', path: `${path}/new${Math.floor(r() * 1e6)}`, value: value(r) }];
  const k = esc(pick(r, keys));
  if (kind === 'remove') return [{ op: 'remove', path: `${path}/${k}` }];
  if (kind === 'replace') return [{ op: 'replace', path: `${path}/${k}`, value: value(r) }];
  if (kind === 'add-existing') return [{ op: 'add', path: `${path}/${k}`, value: value(r) }];
  return [{ op: 'move', from: `${path}/${k}`, path: `${path}/moved${Math.floor(r() * 1e6)}` }];
}

/** one of the editor's own changes, on what the document holds now */
function edit(doc: TrammeDoc, r: () => number): Op[] | null {
  const comp = doc.compositions[doc.root];
  const ids = comp?.order?.filter((id) => comp.layers?.[id]) ?? [];
  if (!ids.length) return null;
  const one = pick(r, ids), some = ids.filter(() => r() > 0.6).slice(0, 3);
  const at = Math.round(r() * comp.duration * 30) / 30;
  const moves: (() => Op[] | null)[] = [
    () => splitAtOps(doc, doc.root, [one], at).ops,
    () => rippleDeleteOps(doc, doc.root, [one]),
    () => linkOps(doc, doc.root, some.length > 1 ? some : ids.slice(0, 2)),
    () => unlinkOps(doc, doc.root, [one]),
    () => addTrackOps(comp, doc.root, r() > 0.5 ? 'video' : 'audio').ops,
    () => reorderOps(doc, doc.root, one, at),
    () => duplicateOps(doc, doc.root, [one], reg, (n) => `${n} copy`).ops,
    () => groupOps(doc, doc.root, some.length ? some : [one], 'Group')?.ops ?? null,
    () => ungroupOps(doc, doc.root, one)?.ops ?? null,
    () => arrangeOps(doc, doc.root, [one], pick(r, ['front', 'back', 'forward', 'backward'] as any)),
    () => lockOps(doc, doc.root, [one]),
    () => shiftLayerOps(doc, doc.root, one, Math.round((r() - 0.5) * 60) / 30),
    () => shiftKeysOps(doc, doc.root, one, Math.round((r() - 0.5) * 30) / 30),
    () => trimInOps(doc, doc.root, one, at),
  ];
  return pick(r, moves)();
}

describe('undo and redo give back the document byte for byte (plan E12)', () => {
  const first = start();

  for (let block = 0; block < 10; block++) {
    it(`sequences ${block * 50 + 1} to ${block * 50 + 50}`, () => {
      const bad: string[] = [];
      for (let s = block * 50; s < block * 50 + 50 && bad.length < 5; s++) {
        const r = rng(1000 + s);
        const h = new History<TrammeDoc>(first);
        const states = [bytes(first)];
        const steps = 1 + Math.floor(r() * 10);
        for (let i = 0; i < steps && bad.length < 5; i++) {
          let ops: Op[] | null = null;
          try { ops = r() < 0.5 ? edit(h.doc, r) : patch(h.doc, r); } catch { ops = null; }
          if (!ops?.length) continue;
          const before = bytes(h.doc);
          try { h.apply({ label: `step ${i}`, ops }); } catch { continue; /* a patch that does not apply here */ }
          const after = bytes(h.doc);
          if (bytes(h.undo()) !== before) bad.push(`seed ${1000 + s}, step ${i}: undo differs (${JSON.stringify(ops).slice(0, 160)})`);
          if (bytes(h.redo()) !== after) bad.push(`seed ${1000 + s}, step ${i}: redo differs (${JSON.stringify(ops).slice(0, 160)})`);
          states.push(after);
        }
        const last = bytes(h.doc);
        while (h.canUndo) h.undo();
        if (bytes(h.doc) !== states[0]) bad.push(`seed ${1000 + s}: undoing everything does not give the first document`);
        while (h.canRedo) h.redo();
        if (bytes(h.doc) !== last) bad.push(`seed ${1000 + s}: redoing everything does not give the last document`);
      }
      expect(bad).toEqual([]);
    });
  }
});
