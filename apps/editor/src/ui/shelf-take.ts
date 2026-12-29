// What a Library entry does once taken, by a click, a drop or a long hover (plan F1.3, F1.4): one
// place for the three, so a drop on the picture or on a clip does exactly what a click does. A
// layer entry is put where it is dropped; what acts on layers (effects, looks, animations,
// transitions) goes on the layer or the clip it is dropped on, and a long hover tries it on the
// chosen layers as a draft (S.draft), written nowhere until taken.

import { prefs } from '../settings.ts';
import { signal } from '@preact/signals';
import type { Vec2 } from '@tramme/core';
import { listCommands } from '../ai/commands.ts';
import { decide, runCommand } from '../ai/conversation.ts';
import { t, tr } from '../i18n/index.ts';
import { pointer, type PresetType } from '@tramme/core';
import { markUsed, pairedSound, presetEntry, shelfOps, type ShelfEntry } from '../shelf.ts';
import { installed } from '../installed.ts';
import { cancelDraft, commit, draft, S, select, setTime, toast } from '../state.ts';
import { addNodeLayer, importFiles } from './LeftPanel.tsx';
import { followShots, shortFilesChoice } from './timeline/transition-actions.ts';
import { linkSfxOps } from '../transitions.ts';

/** the drag data type of a Library entry (its id; the entry itself is in `shelfDragged`) */
export const SHELF_MIME = 'application/x-tramme-shelf';
/** the entry dragged from the Library, while it is */
export const shelfDragged = signal<ShelfEntry | null>(null);
/** the entry whose words the panel asks for, and what was typed */
export const shelfAsking = signal<{ e: ShelfEntry; fields: string[]; values: Record<string, string> } | null>(null);

/** the tools that write into the project (a sound's file, a kit's font, a photo, an icon or emoji of the Media tab) go the way of the / menu */
const WRITES = new Set(['sfx', 'kit', 'stock', 'icon', 'emoji', 'text-style', 'caption-style']);

/** where a tool of the Media tab puts what it keeps, dropped at a point of the picture (plan F17.2): an icon or an emoji there */
const placedAt = (tool: string, at: Vec2 | undefined): Record<string, unknown> => (!at ? {} : tool === 'icon' ? { at: [Math.round(at[0]), Math.round(at[1])] } : tool === 'emoji' ? { place: [Math.round(at[0]), Math.round(at[1])] } : {});

/** entries that act on layers already there, rather than add one */
export const actsOnLayers = (e: ShelfEntry) => e.action.kind === 'stack' || e.action.kind === 'style' || e.action.kind === 'motion' || e.action.kind === 'textAnimation' || e.action.kind === 'transition' || e.category === 'effects' || e.category === 'colours' || e.category === 'animations' || e.category === 'transitions';

/** where the entry goes: dropped at a point of the picture, or onto a layer (which becomes the chosen one) */
export interface TakeAt { at?: Vec2; on?: string }

/** takes an entry: its operations as one change (one undo), or the question of what it still needs */
export async function takeShelf(e: ShelfEntry, input: Record<string, unknown> = {}, where: TakeAt = {}): Promise<boolean> {
  try { e = await withFiles(e); } catch (err) { toast((err as Error).message, 'error', 8000); return false; }
  const a = e.action, reg = S.registry.peek();
  if (where.on) select([where.on]);
  if (a.kind === 'layer' && a.node && Object.values(a.node.props).some((d) => d.packFile)) { await addNodeLayer(a.node); markUsed(e.id); return true; }
  if (a.kind === 'tool' && WRITES.has(a.tool)) {
    const cmd = listCommands(reg).find((c) => c.name === a.tool);
    if (!cmd) return false;
    markUsed(e.id);
    void runCommand(cmd, { ...a.input, ...placedAt(a.tool, where.at), ...input });
    return true;
  }
  const ctx = { doc: S.doc.peek(), compId: S.compId.peek(), selection: S.selection.peek(), time: S.time.peek(), reg, at: where.at };
  const r = await shelfOps(e, ctx, input);
  if ('needs' in r) {
    if (r.needs === 'input' && a.kind === 'tool') { shelfAsking.value = { e, fields: a.required, values: {} }; return false; }
    if (r.needs === 'handles' && a.kind === 'transition') { shortFilesChoice(S.compId.peek(), S.selection.peek()[0], a.transition, 0.5, undefined, tr(e.title), r.missing ?? 0); return false; }
    toast(r.said ?? (r.needs === 'selection' ? t('shelf.needsSelection') : r.needs === 'cut' ? t('shelf.needsCut') : t('shelf.nothingHere')), 'info');
    return false;
  }
  if (!commit(r.label, r.ops)) return false;
  // a moving transition takes the shots' own movement (plan G11)
  if (a.kind === 'transition' && ctx.selection[0]) void followShots(ctx.compId, [ctx.selection[0]]);
  if (r.select) select(r.select);
  markUsed(e.id);
  // its sound, when the box says so (plan F13.2): placed the way of the / menu, as a change of its own that can be undone alone
  // a transition's is read once it is laid: at its cut, the middle of an entrance (plan G7)
  const now = a.kind === 'transition' ? { ...ctx, doc: S.doc.peek() } : ctx;
  const pair = prefs.peek().pairSounds ? pairedSound(e, now) : null, sfx = pair && listCommands(reg).find((c) => c.name === 'sfx');
  if (pair && sfx) {
    // the box ticked is the person's yes: the sound's change is applied as soon as it is proposed
    const compId = S.compId.peek(), had = new Set(Object.keys(S.doc.peek().compositions[compId]?.layers ?? {}));
    void runAccepted(sfx, { sound: pair.sound, at: pair.times.join(', '), align: 'peak', vary: false, tune: false }, t('shelf.pairedSaid', { name: tr(e.title) }))
      .then(() => {
        // a transition's sound effect linked to it: it goes when the transition goes (plan G7)
        const id = now.selection[0], doc = S.doc.peek(), laid = Object.keys(doc.compositions[compId]?.layers ?? {}).find((x) => !had.has(x) && doc.compositions[compId].layers[x].type === 'audio');
        if (a.kind === 'transition' && id && laid) { const ops = linkSfxOps(doc, compId, id, laid); if (ops.length) commit(t('shelf.pairedSaid', { name: tr(e.title) }), ops); }
      });
  }
  shelfAsking.value = null;
  if (S.mobileTab.peek() === 'effects') S.mobileTab.value = 'viewport';
  return true;
}

/** a tool run the person already said yes to (a box ticked, a list chosen): its change applied as soon as it is proposed */
export async function runAccepted(cmd: Parameters<typeof runCommand>[0], input: Record<string, unknown>, said?: string): Promise<void> {
  const before = S.proposal.peek()?.id;
  await runCommand(cmd, input, said);
  const p = S.proposal.peek();
  if (p && p.id !== before && p.status === 'pending') decide(true);
}

/** a drop on the picture: on a layer, what acts on layers goes on it; elsewhere a new layer is put at the point */
export function dropShelf(e: ShelfEntry, at: Vec2, layerUnder: string | null) {
  shelfDragged.value = null;
  if (actsOnLayers(e)) return takeShelf(e, {}, layerUnder ? { on: layerUnder } : {});
  return takeShelf(e, {}, { at });
}

/** a tile of the Media tab dropped on the timeline: the playhead goes to that moment and what it keeps starts there (plan F17.2) */
export function takeAtMoment(e: ShelfEntry, time: number) {
  setTime(time);
  const a = e.action;
  if (a.kind !== 'tool') return takeShelf(e);
  return takeShelf(e, a.tool === 'stock' ? { at: time } : a.tool === 'emoji' ? { at: [time] } : {});
}

// the try of a long hover: one draft at a time, taken back when the pointer leaves
let tried: string | null = null;

/** tries an entry that acts on layers on the chosen ones, as a draft; false when there is nothing to try it on */
export async function tryShelf(e: ShelfEntry): Promise<boolean> {
  if (!actsOnLayers(e) || !S.selection.peek().length || S.draft.peek() || S.playing.peek()) return false;
  if (e.action.kind === 'tool' && WRITES.has(e.action.tool)) return false;
  const r = await shelfOps(e, { doc: S.doc.peek(), compId: S.compId.peek(), selection: S.selection.peek(), time: S.time.peek(), reg: S.registry.peek() });
  if ('needs' in r || !r.ops.length) return false;
  draft(r.ops);
  if (!S.draft.peek()) return false;
  tried = e.id;
  return true;
}

/** takes back the try of this entry, if it is still on screen */
export function untryShelf(e: ShelfEntry) {
  if (tried !== e.id) return;
  tried = null;
  cancelDraft();
}

/** the preset an entry applies, if it is one */
const presetOf = (e: ShelfEntry): PresetType | undefined => (e.action.kind === 'layer' ? e.action.preset : e.action.kind === 'tree' || e.action.kind === 'style' || e.action.kind === 'stack' ? e.action.preset : undefined);

/**
 * A preset that uses files this project lacks (a picture, a font: plan F3.3): each brought into the
 * project from the preset's package, with its licence, and the preset made to name them, so the
 * layers it adds show them. A preset of this project names the project's own: nothing to bring.
 */
export async function withFiles(e: ShelfEntry): Promise<ShelfEntry> {
  const p = presetOf(e);
  if (!p?.files) return e;
  const missing = Object.entries(p.files).filter(([id]) => !S.doc.peek().assets[id]);
  if (!missing.length) return e;
  const plugin = installed.peek().find((x) => `installed:${x.file}` === e.from);
  let json = JSON.stringify(p);
  const licences: [string, string][] = [];
  for (const [id, f] of missing) {
    const bytes = plugin?.files.get(f.path);
    if (!bytes) throw new Error(t('myPresets.fileMissing', { name: f.name ?? f.path }));
    const file = f.path.split('/').pop()!, name = file.startsWith(`${id}-`) ? file.slice(id.length + 1) : file;
    const [made] = await importFiles([new File([bytes as Uint8Array<ArrayBuffer>], name)]);
    if (!made) throw new Error(t('myPresets.fileMissing', { name }));
    json = json.split(JSON.stringify(id)).join(JSON.stringify(made));
    const licence = f.licence ?? p.licence;
    if (licence && !S.doc.peek().assets[made]?.licence) licences.push([made, licence]);
  }
  if (licences.length) commit(t('myPresets.licenceKept'), licences.map(([id, licence]) => ({ op: 'add' as const, path: pointer('assets', id, 'licence'), value: licence })));
  const brought = JSON.parse(json) as PresetType;
  return presetEntry(S.registry.peek(), { ...brought, files: undefined }, e.from) ?? e;
}
