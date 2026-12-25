// Everything one click adds (plan E4): each layer of the "Add a layer" menu (the editor's and the
// packs'), each ready-made layer and effect stack, each recipe, dressing, kit and transition, in
// 16:9, 1:1, 4:5 and 9:16, with a short text and a long one. The document stays valid, what was
// added shows (not transparent, not off the frame), its text stays in the frame and readable, no
// check fails, and one undo gives back exactly the document of before. This part needs no Chrome;
// the pictures of the same pieces are E1's sheet and E2's references.

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { applyOps, presetLayerOf, runChecks, sampleComposition, validate, Evaluator, type NodeType, type Op, type PresetType, type Registry, type ToolContext, type TrammeDoc } from '@tramme/core';
import { addLayer } from '@tramme/core';
import { newProject } from '@tramme/project';
import { newLayer } from '../src/model.ts';
import { stackOps } from '../src/presets.ts';
import { TEMPLATES } from '../src/templates.ts';
import { BUILTIN_KITS } from '../src/recipes.ts';
import { editorRegistry } from '../src/vocabulary.ts';
import { cardWords, DRESSINGS, FORMATS, RECIPES } from './one-click-inputs.ts';
import { CARDS, cardOps } from '../src/title-cards.ts';
import { INTROS, introOps } from '../src/intros.ts';
import { END_SCREENS, endScreenOps } from '../src/end-screens.ts';

const PLUGINS = path.resolve(import.meta.dirname, '../../../plugins');
const TEXT = { short: 'Tramme', long: 'A short film about making things move with care, good taste and Pneumonoultramicroscopicsilicovolcanoconi' };

/** the packs shipped with the editor, each as a registry of its own (the editor loads one per project) */
const packs = await Promise.all(fs.readdirSync(PLUGINS).filter((f) => f.endsWith('.js')).sort().map(async (f) => ({ file: f, mod: await import(pathToFileURL(path.join(PLUGINS, f)).href) })));
const base = editorRegistry();
const regOf = (pack?: { file: string; mod: unknown }) => (pack ? editorRegistry().use(pack.mod as never, pack.file) : base);

/** a new project of a format, a pack added when the piece comes from one */
function project([w, h]: [number, number], pack?: string): TrammeDoc {
  const d = newProject({ name: 'One click', width: w, height: h, fps: 30, duration: 4 }).doc;
  d.assets.logo = { type: 'image', src: 'assets/logo.png' };
  if (pack) { d.assets.pack = { type: 'module', src: `plugins/${pack}` } as never; d.plugins = ['pack']; }
  return d;
}
const ctxOf = (doc: TrammeDoc, reg: Registry, selection: string[] = []): ToolContext => ({ doc, compId: doc.root, time: 1, selection, registry: reg, writeFile: async (p: string) => p } as unknown as ToolContext);

/** a node's layer as the menu adds it, its text (when it has one) the text tried */
function nodeLayerOps(doc: TrammeDoc, node: NodeType, text: string): Op[] {
  const layer = newLayer(doc, doc.root, node);
  if (layer.props && typeof layer.props.text === 'string') layer.props.text = text;
  return addLayer(doc, doc.root, 'added', layer);
}

/** the pieces one click adds, each with its ops on a new project */
interface Piece { name: string; pack?: string; ops: (doc: TrammeDoc, reg: Registry, text: string) => Promise<Op[] | null> }
const pieces: Piece[] = [];
// "Add a layer": every node, the editor's and the packs' (those needing a file or code of their own aside: they show their placeholder)
const NEEDS = new Set(['model.3d', 'webscene', 'shader', 'video', 'audio', 'image', 'code']);
for (const n of base.listNodes()) if (!NEEDS.has(n.type)) pieces.push({ name: `layer ${n.type}`, ops: async (doc, _r, text) => nodeLayerOps(doc, n, text) });
for (const p of packs) for (const n of (p.mod as { nodes?: NodeType[] }).nodes ?? []) if (!NEEDS.has(n.type)) pieces.push({ name: `layer ${n.type} (${p.file})`, pack: p.file, ops: async (doc, reg, text) => nodeLayerOps(doc, reg.node(n.type), text) });
// ready-made layers and effect stacks, the editor's and the packs'
const presetOps = (preset: PresetType) => async (doc: TrammeDoc, reg: Registry): Promise<Op[] | null> => {
  const c = doc.compositions[doc.root];
  if (preset.layer) return reg.hasNode(preset.layer.type) ? addLayer(doc, doc.root, 'added', presetLayerOf(preset, c, reg) as never) : null;
  // a stack goes on a selected layer
  const target = addLayer(doc, doc.root, 'target', newLayer(doc, doc.root, reg.node('shape.rect')));
  const withTarget = applyOps(doc, target).doc, r = stackOps(withTarget, doc.root, ['target'], reg, preset);
  return r === 'needs-selection' ? null : [...target, ...r.ops];
};
for (const { preset } of base.listPresets()) pieces.push({ name: `preset ${preset.name}`, ops: presetOps(preset) });
for (const p of packs) for (const preset of (p.mod as { presets?: PresetType[] }).presets ?? []) pieces.push({ name: `preset ${preset.name} (${p.file})`, pack: p.file, ops: presetOps(preset) });
// recipes, dressings, kits and the transitions of the "/" menu
for (const [name, make] of Object.entries(RECIPES)) pieces.push({ name: `recipe ${name}`, ops: async (doc, reg, text) => ((await reg.tool(name).tool.run(make(text), ctxOf(doc, reg))) as { ops: Op[] }).ops });
for (const [name, make] of Object.entries(DRESSINGS)) pieces.push({ name: `dressing ${name}`, ops: async (doc, _r, text) => TEMPLATES[name].build(doc, doc.root, { at: 1, ...make(text) }).ops });
pieces.push({ name: 'dressing progress', ops: async (doc) => TEMPLATES.progress.build(doc, doc.root, { at: 0 }).ops });
for (const style of ['wipe', 'circle', 'bars', 'flash']) pieces.push({ name: `transition ${style}`, ops: async (doc, reg) => ((await reg.tool('transition').tool.run({ at: 2, style }, ctxOf(doc, reg))) as { ops: Op[] }).ops });
// the title cards (plan F5)
for (const card of CARDS) pieces.push({ name: `card ${card.id}`, ops: async (doc, reg, text) => cardOps(doc, doc.root, reg, card.id, cardWords(card.kind, text), 1).ops });
// the introductions (plan F12.1), with the logo the project has
for (const x of INTROS) pieces.push({ name: `intro ${x.id}`, ops: async (doc, reg, text) => introOps(doc, doc.root, reg, x.id, { text: text.replace(/\n/g, ' '), subtitle: text.replace(/\n/g, ' '), kicker: 'Episode one', logo: 'logo' }, 0).ops });
// the end screens (plan F12.2)
for (const x of END_SCREENS) pieces.push({ name: `end ${x.id}`, ops: async (doc, reg, text) => endScreenOps(doc, doc.root, reg, x.id, { text: text.replace(/\n/g, ' '), subtitle: '@' + text.replace(/\s+/g, '').slice(0, 20), items: `${text.replace(/\n/g, ' ')}\n@tramme\ntramme.app`, logo: 'logo' }, 0, 4).ops });
// each kit, in each of its versions, with a title laid after it: the title reads on the kit's plate (plan F15.2)
for (const k of BUILTIN_KITS) for (const scheme of ['light', 'dark'] as const) pieces.push({ name: `kit ${k.name} ${scheme}`, ops: async (doc, reg, text) => {
  const kitOps = ((await reg.tool('kit').tool.run({ kit: k.name, scheme }, ctxOf(doc, reg))) as { ops: Op[] }).ops, next = applyOps(doc, kitOps).doc;
  return [...kitOps, ...((await reg.tool('kinetic-title').tool.run({ text: text.replace(/\n/g, ' ').slice(0, 60), at: 0.2 }, ctxOf(next, reg))) as { ops: Op[] }).ops];
} });

/** what is wrong with a document after one click: invalid, a check failing, an added layer that does not show, text out of the frame or unreadable */
async function problems(before: TrammeDoc, after: TrammeDoc, reg: Registry): Promise<string[]> {
  const out = validate(after, reg).map((i) => `invalid: ${i.path} ${i.message}`);
  if (out.length) return out;
  const issues = await runChecks(after, reg, after.root, { only: ['safe-zone', 'text-size', 'text-contrast'], step: 0.5 });
  out.push(...issues.filter((i) => i.message.startsWith('the check') || i.check === 'safe-zone' || i.check === 'text-size' || i.check === 'text-contrast').map((i) => `${i.check}: ${i.message}`));
  // what was added shows at some moment: some opacity, a box that meets the frame
  const c = after.compositions[after.root], added = Object.keys(c.layers).filter((id) => !before.compositions[before.root].layers[id]);
  const samples = sampleComposition(new Evaluator(after, reg), after.root, 0.5);
  for (const id of added) {
    const placed = samples.flatMap((s) => s.layers.filter((p) => p.id === id));
    if (!placed.length || placed.every((p) => p.box === null)) continue;
    const shows = placed.some((p) => p.opacity > 0.05 && p.box && p.box.w > 0.5 && p.box.h > 0.5 && p.box.x < c.width && p.box.y < c.height && p.box.x + p.box.w > 0 && p.box.y + p.box.h > 0);
    if (!shows) out.push(`${id} never shows: transparent, empty or off the frame`);
  }
  return out;
}

/** what waits on a later case of the plan, said here so it is not forgotten: the plain text layer has no block width to wrap a long text in until lot I gives it one */
const AWAITS: Record<string, { text: keyof typeof TEXT; why: string }> = { 'layer text': { text: 'long', why: 'a long text in a plain text layer wraps once it has a block width (plan, lot I)' } };

describe('everything one click adds', () => {
  for (const piece of pieces) {
    it(piece.name, async () => {
      const reg = regOf(piece.pack ? packs.find((p) => p.file === piece.pack) : undefined);
      const bad: string[] = [];
      for (const f of FORMATS) for (const [k, text] of Object.entries(TEXT)) {
        if (AWAITS[piece.name]?.text === k) continue;
        const start = project(f, piece.pack), frozen = structuredClone(start);
        let ops: Op[] | null;
        try { ops = await piece.ops(start, reg, text); } catch (e) { bad.push(`${f.join('x')} ${k}: ${(e as Error).message}`); continue; }
        if (!ops) continue;
        expect(start, 'the ops are made without changing the document').toEqual(frozen);
        const { doc, inverse } = applyOps(start, ops);
        for (const p of await problems(start, doc, reg)) bad.push(`${f.join('x')} ${k}: ${p}`);
        // one undo: exactly the document of before
        expect(applyOps(doc, inverse).doc, `${f.join('x')} ${k}: one undo`).toEqual(frozen);
      }
      expect(bad).toEqual([]);
    }, 60_000);
  }
});
