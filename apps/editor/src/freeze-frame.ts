// A freeze frame with a title (plan F14.3): a video stops on the picture at a moment, a title card (F5) is laid
// over the still, then the video plays on from where it stopped. The clip is cut at the moment (the same cut as
// the timeline's), the still is a copy of it held on that frame (speed 0, silent), and the rest of the clip,
// keys and all, moves later by the hold; the film grows by the hold when the clip ran to its end.

import { applyOps, pointer, shiftLayerValues, splitLayerOps, staticValue, ToolError, type Layer, type Op, type Registry, type ToolType, type TrammeDoc } from '@tramme/core';
import { m, t } from './i18n/index.ts';
import { CARDS, cardOps } from './title-cards.ts';

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;

export interface FreezeResult { ops: Op[]; still: string; rest: string; title?: string }

/** the freeze of a video layer at `at` for `hold` seconds, with a title card when there are words */
export function freezeOps(doc: TrammeDoc, compId: string, id: string, at: number, hold: number, reg: Registry, title?: { text: string; subtitle?: string; card?: string }): FreezeResult {
  const c = doc.compositions[compId], l = c?.layers[id];
  if (!l || l.type !== 'video') throw new ToolError('needs-video', 'choose a video to freeze');
  if (typeof staticValue(l.props?.rate) !== 'number' && l.props?.rate !== undefined) throw new Error('this video changes speed: freeze it where it plays at one speed');
  const cut = splitLayerOps(doc, compId, id, at);
  if (!cut) throw new ToolError('not-playing', `the video does not play at ${at} s`, { at });
  const ops: Op[] = [...cut.ops];
  let d = applyOps(doc, cut.ops).doc;
  const rest = d.compositions[compId].layers[cut.id], end = r4((rest.out ?? c.duration) + hold);
  // the still: the rest's first frame held, without its sound
  const taken = d.compositions[compId].layers, stem = `${id.replace(/-\d+$/, '')}-freeze`;
  let stillId = stem;
  for (let n = 2; taken[stillId]; n++) stillId = `${stem}-${n}`;
  const still: Layer = { ...structuredClone(rest), name: `${rest.name ?? id} · ${t('freeze.still')}`, in: r4(at), out: r4(at + hold), props: { ...rest.props, rate: 0, muted: true } };
  const moved: Layer = { ...shiftLayerValues(rest, hold), in: r4(at + hold), out: end };
  const order = d.compositions[compId].order, i = order.indexOf(cut.id);
  const more: Op[] = [
    { op: 'replace', path: pointer('compositions', compId, 'layers', cut.id), value: moved },
    { op: 'add', path: pointer('compositions', compId, 'layers', stillId), value: still },
    ...(i >= 0 ? [{ op: 'replace', path: pointer('compositions', compId, 'order'), value: [...order.slice(0, i), stillId, ...order.slice(i)] } as Op] : []),
    ...(end > c.duration ? [{ op: 'replace', path: pointer('compositions', compId, 'duration'), value: end } as Op] : []),
  ];
  ops.push(...more);
  d = applyOps(d, more).doc;
  let group: string | undefined;
  if (title?.text.trim()) {
    const card = CARDS.some((x) => x.id === title.card) ? title.card! : 'open-left', laid = cardOps(d, compId, reg, card, { text: title.text, subtitle: title.subtitle }, at, hold);
    ops.push(...laid.ops);
    group = laid.group;
  }
  return { ops, still: stillId, rest: cut.id, title: group };
}

interface Input { layer?: string; at?: number; hold?: number; text?: string; subtitle?: string; card?: string }

const freezeFrame: ToolType<Input> = {
  name: 'freeze-frame', title: 'Freeze frame',
  description: 'stops a video on its picture at a moment, lays a title card over the still (a name, a word), then plays on: the rest of the clip moves later by the hold',
  input: {
    type: 'object',
    properties: {
      layer: { type: 'string', title: 'Video', description: 'the selected video by default' },
      at: { type: 'number', minimum: 0, title: 'At (s)', description: 'the playhead by default' },
      hold: { type: 'number', minimum: 0.3, maximum: 10, title: 'Hold (s)', description: '2 by default' },
      text: { type: 'string', title: 'Title', description: 'the words over the still (none: the still alone)' },
      subtitle: { type: 'string', title: 'Subtitle' },
      card: { enum: CARDS.map((x) => x.id), title: 'Card', description: 'the title card (open-left by default)' },
    },
  },
  ai: { when: 'introducing a person or a thing with a beat (« That\'s me »), a comic pause, a key moment named', avoid: 'more than one or two in a film; a freeze on a shot that already holds still' },
  run(a, ctx) {
    const c = ctx.doc.compositions[ctx.compId], id = a.layer ?? ctx.selection.find((x) => c.layers[x]?.type === 'video');
    if (!id) throw new ToolError('needs-video', 'freeze-frame: choose a video');
    const at = a.at ?? ctx.time, hold = a.hold ?? 2;
    const { ops, still } = freezeOps(ctx.doc, ctx.compId, id, at, hold, ctx.registry, a.text ? { text: a.text, subtitle: a.subtitle, card: a.card } : undefined);
    return { ops, label: t('freeze.done'), text: `"${id}" freezes at ${at} s for ${hold} s (the still is "${still}")${a.text ? `, "${a.text}" over it` : ''}, then plays on; what followed in the clip now starts ${hold} s later. Other layers after it have not moved: move them if they went with the clip.` };
  },
};

export const FREEZE_TOOLS: ToolType[] = [freezeFrame as unknown as ToolType];
export const FREEZE_NAME = m('freeze.done');
