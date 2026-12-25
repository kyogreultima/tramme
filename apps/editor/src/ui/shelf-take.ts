// What a Library entry does once taken, by a click, a drop or a long hover (plan F1.3, F1.4): one
// place for the three, so a drop on the picture or on a clip does exactly what a click does. A
// layer entry is put where it is dropped; what acts on layers (effects, looks, animations,
// transitions) goes on the layer or the clip it is dropped on, and a long hover tries it on the
// chosen layers as a draft (S.draft), written nowhere until taken.

import { signal } from '@preact/signals';
import type { Vec2 } from '@tramme/core';
import { listCommands } from '../ai/commands.ts';
import { runCommand } from '../ai/conversation.ts';
import { t } from '../i18n/index.ts';
import { markUsed, shelfOps, type ShelfEntry } from '../shelf.ts';
import { cancelDraft, commit, draft, S, select, toast } from '../state.ts';
import { addNodeLayer } from './LeftPanel.tsx';

/** the drag data type of a Library entry (its id; the entry itself is in `shelfDragged`) */
export const SHELF_MIME = 'application/x-tramme-shelf';
/** the entry dragged from the Library, while it is */
export const shelfDragged = signal<ShelfEntry | null>(null);
/** the entry whose words the panel asks for, and what was typed */
export const shelfAsking = signal<{ e: ShelfEntry; fields: string[]; values: Record<string, string> } | null>(null);

/** the tools that write into the project (a sound's file, a kit's font) go the way of the / menu */
const WRITES = new Set(['sfx', 'kit']);

/** entries that act on layers already there, rather than add one */
export const actsOnLayers = (e: ShelfEntry) => e.action.kind === 'stack' || e.action.kind === 'style' || e.action.kind === 'motion' || e.action.kind === 'transition' || e.category === 'effects' || e.category === 'colours' || e.category === 'animations' || e.category === 'transitions';

/** where the entry goes: dropped at a point of the picture, or onto a layer (which becomes the chosen one) */
export interface TakeAt { at?: Vec2; on?: string }

/** takes an entry: its operations as one change (one undo), or the question of what it still needs */
export async function takeShelf(e: ShelfEntry, input: Record<string, unknown> = {}, where: TakeAt = {}): Promise<boolean> {
  const a = e.action, reg = S.registry.peek();
  if (where.on) select([where.on]);
  if (a.kind === 'layer' && a.node && Object.values(a.node.props).some((d) => d.packFile)) { await addNodeLayer(a.node); markUsed(e.id); return true; }
  if (a.kind === 'tool' && WRITES.has(a.tool)) {
    const cmd = listCommands(reg).find((c) => c.name === a.tool);
    if (!cmd) return false;
    markUsed(e.id);
    void runCommand(cmd, { ...a.input, ...input });
    return true;
  }
  const r = await shelfOps(e, { doc: S.doc.peek(), compId: S.compId.peek(), selection: S.selection.peek(), time: S.time.peek(), reg, at: where.at }, input);
  if ('needs' in r) {
    if (r.needs === 'input' && a.kind === 'tool') { shelfAsking.value = { e, fields: a.required, values: {} }; return false; }
    toast(r.said ?? (r.needs === 'selection' ? t('shelf.needsSelection') : r.needs === 'cut' ? t('shelf.needsCut') : t('shelf.nothingHere')), 'info');
    return false;
  }
  if (!commit(r.label, r.ops)) return false;
  if (r.select) select(r.select);
  markUsed(e.id);
  shelfAsking.value = null;
  if (S.mobileTab.peek() === 'effects') S.mobileTab.value = 'viewport';
  return true;
}

/** a drop on the picture: on a layer, what acts on layers goes on it; elsewhere a new layer is put at the point */
export function dropShelf(e: ShelfEntry, at: Vec2, layerUnder: string | null) {
  shelfDragged.value = null;
  if (actsOnLayers(e)) return takeShelf(e, {}, layerUnder ? { on: layerUnder } : {});
  return takeShelf(e, {}, { at });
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
