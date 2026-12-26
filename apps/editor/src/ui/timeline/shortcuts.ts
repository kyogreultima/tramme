// The editing keys of the timeline and what each does to the document: a key
// is matched to a command, a command is planned as the operations of one
// commit (one undo). Pure: the keyboard handler runs the plan (edit-keys.ts).

import { applyOps, isLocked, linkOps, pasteAttributesOps, pasteOps, pointer, rippleDeleteOps, rippleTrimOps, splitAtOps, trimInOps, unlinkOps, type Layer, type Op, type Registry, type TrammeDoc } from '@tramme/core';
import { t } from '../../i18n/index.ts';
import { fragmentOf, pasteFragmentOps, type Fragment } from '../../layer-clipboard.ts';
import { digitOf } from '../../keyboard.ts';

export type EditCommand = 'insertSource' | 'overwriteSource' | 'defaultTransition' | 'split' | 'trimIn' | 'trimOut' | 'rippleDelete' | 'copy' | 'paste' | 'pasteInPlace' | 'pasteAttributes' | 'link' | 'unlink';

/** a key and the modifiers it needs, no others (mod is Ctrl, or Cmd on a Mac); `anyShift`: with Shift or without, as a keyboard asks (plan K20) */
interface Chord { key: string; mod?: boolean; shift?: boolean; alt?: boolean; anyShift?: boolean }

/** every editing key, in one place */
export const KEYMAP: Record<EditCommand, Chord> = {
  // , and . mean nothing else with Shift: a French keyboard types . with Shift (plan K20)
  insertSource: { key: ',', anyShift: true },
  overwriteSource: { key: '.', anyShift: true },
  // the default transition on the cut nearest the playhead (plan G4): T alone is the text tool's, Ctrl+T the browser's
  defaultTransition: { key: 't', shift: true },
  split: { key: 'b', mod: true },
  trimIn: { key: 'q' },
  trimOut: { key: 'w' },
  rippleDelete: { key: 'delete', shift: true },
  copy: { key: 'c', mod: true },
  paste: { key: 'v', mod: true },
  pasteInPlace: { key: 'v', mod: true, shift: true },
  pasteAttributes: { key: 'v', mod: true, alt: true },
  link: { key: 'l' },
  unlink: { key: 'l', mod: true, shift: true },
};

/** second keys, for keyboards where the first one is awkward to reach (plan K20) */
export const ALSO: Partial<Record<EditCommand, Chord[]>> = { insertSource: [{ key: 'f9' }], overwriteSource: [{ key: 'f10' }] };

/**
 * The marker a number key jumps to (1 to 9), read by the key's place, so a French or BÉPO keyboard needs no Shift
 * (plan K20); none with Shift (the view's keys), Alt, Ctrl or Cmd (the cameras of a multicam, the browser).
 */
export function markerJump(e: { key: string; code?: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey?: boolean }): number | null {
  return !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey ? digitOf(e) : null;
}

export function commandFor(e: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }): EditCommand | null {
  const key = e.key.toLowerCase() === 'backspace' ? 'delete' : e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
  const fits = (ch: Chord) => ch.key === key && !!ch.mod === mod && (ch.anyShift || !!ch.shift === e.shiftKey) && !!ch.alt === e.altKey;
  for (const [cmd, ch] of Object.entries(KEYMAP) as [EditCommand, Chord][]) if (fits(ch) || ALSO[cmd]?.some(fits)) return cmd;
  return null;
}

/** clips copied: where they came from and what they were */
/** what a copy holds: the clips for the timeline's paste, and the layers with what they hold (plan K13) */
export interface Clipboard { compId: string; ids: string[]; layers: Layer[]; fragment?: Fragment }

export interface EditEnv {
  doc: TrammeDoc;
  compId: string;
  selection: string[];
  /** the playhead, s */
  time: number;
  clipboard: Clipboard | null;
  /** a video's length when the preview has it open */
  fileLength?: (asset: string) => number | undefined;
  /** the vocabulary, for a paste of layers that name others (plan K13) */
  reg?: Pick<Registry, 'hasNode' | 'node' | 'hasEffect' | 'effect'>;
  /** a paste about this point of the picture (Paste here), and the box the copied layers made there */
  at?: [number, number];
  box?: Fragment['box'];
}

export interface EditPlan {
  label: string;
  ops: Op[];
  /** the layers to select once it is done */
  select?: string[];
  /** what a copy puts on the clipboard */
  copied?: Clipboard;
}

/** the operations a command comes to here, or null when it does nothing (nothing selected, a locked track, the playhead outside the clip) */
export function editPlan(cmd: EditCommand, env: EditEnv): EditPlan | null {
  const { doc, compId, time } = env, c = doc.compositions[compId], half = 0.5 / c.fps;
  const clips = env.selection.filter((id) => c.layers[id] && !c.layers[id].children && !isLocked(c, id));
  const inside = (id: string) => (c.layers[id].in ?? 0) + half < time && time < (c.layers[id].out ?? c.duration) - half;
  const magnetic = (id: string) => !!c.tracks?.find((x) => x.id === c.layers[id].track)?.magnetic;
  const plan = (label: string, ops: Op[], extra: Partial<EditPlan> = {}): EditPlan | null => (ops.length ? { label, ops, ...extra } : null);

  // the asset chosen in the media panel is read from its file, the default transition may wait for its pack: run by edit-keys.ts, not planned here
  if (cmd === 'insertSource' || cmd === 'overwriteSource' || cmd === 'defaultTransition') return null;
  if (cmd === 'split') {
    const r = splitAtOps(doc, compId, clips.length || env.selection.length ? clips : [], time);
    return plan(t('timeline.split'), r.ops, { select: r.ids });
  }
  if (cmd === 'trimIn' || cmd === 'trimOut') {
    const ops: Op[] = [];
    let d = doc;
    for (const id of clips.filter(inside)) {
      const one = cmd === 'trimIn'
        ? (magnetic(id) ? rippleTrimOps(d, compId, id, 'in', time, env.fileLength) : trimInOps(d, compId, id, time))
        : (magnetic(id) ? rippleTrimOps(d, compId, id, 'out', time, env.fileLength) : [{ op: 'add', path: pointer('compositions', compId, 'layers', id, 'out'), value: time } as Op]);
      ops.push(...one);
      d = applyAll(d, one);
    }
    return plan(cmd === 'trimIn' ? t('timeline.trimStartToPlayhead') : t('timeline.trimEndToPlayhead'), ops);
  }
  if (cmd === 'rippleDelete') return clips.length === env.selection.length ? plan(t('timeline.rippleDelete'), rippleDeleteOps(doc, compId, clips)) : null;
  if (cmd === 'copy') {
    // the clips for the timeline, and the layers chosen with what they hold, groups included (plan K13)
    const ids = env.selection.filter((id) => c.layers[id] && !c.layers[id].children), fragment = fragmentOf(doc, compId, env.selection, env.box) ?? undefined;
    if (!ids.length && !fragment) return null;
    return { label: t('timeline.copyClips'), ops: [], copied: { compId, ids, layers: ids.map((id) => structuredClone(c.layers[id])), ...(fragment ? { fragment } : {}) } };
  }
  if (cmd === 'paste' || cmd === 'pasteInPlace') {
    const clip = env.clipboard;
    if (!clip) return null;
    // layers (a group among them, or a composition without tracks): copies at the same place, at the playhead (Paste in place: at their own times too)
    const f = clip.fragment;
    if (f && env.reg && (!c.tracks || cmd === 'pasteInPlace' || f.tops.some((id) => f.layers[id].children))) {
      const r = pasteFragmentOps(doc, compId, f, env.reg, { ...(cmd === 'paste' ? { time } : {}), ...(env.at ? { at: env.at } : {}) });
      return plan(cmd === 'pasteInPlace' ? t('timeline.pasteInPlace') : t('timeline.pasteClips'), r.ops, { select: r.copies });
    }
    if (!clip.layers.length) return null;
    const track = c.tracks?.find((x) => x.id === clip.layers[0]?.track && !x.locked) ?? c.tracks?.find((x) => x.kind === 'video' && !x.locked);
    if (c.tracks && !track) return null;
    return plan(t('timeline.pasteClips'), pasteOps(doc, compId, clip.layers, track?.id ?? null, time, track?.magnetic ? 'insert' : 'overwrite'));
  }
  if (cmd === 'pasteAttributes') {
    const from = env.clipboard?.compId === compId ? env.clipboard.ids[0] : undefined;
    return from && c.layers[from] ? plan(t('timeline.pasteAttributes'), pasteAttributesOps(doc, compId, from, clips, ['transform', 'effects', 'masks', 'blend', 'speed'])) : null;
  }
  if (cmd === 'link') return plan(t('timeline.linkClips'), linkOps(doc, compId, clips));
  return plan(t('timeline.unlinkClips'), unlinkOps(doc, compId, clips));
}

const applyAll = (d: TrammeDoc, ops: Op[]) => (ops.length ? applyOps(d, ops).doc : d);
