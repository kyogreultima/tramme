// A music brought into the key of another (plan M7): each one's key read
// from its analysis (made here when the beats tool has not saved one), the
// smallest move between them, and the layer's pitch voice set to it (its
// length kept).

import { isAudioAnalysis, keyName, keyOf, keyShift, parseKey, pointer, staticValue, ToolError, type MusicKey, type Op, type ToolContext, type ToolType } from '@tramme/core';
import { analyses, decodeMono, RATE } from './perception.ts';
import { t } from './i18n/index.ts';

/** a sound layer's file and its key: the saved analysis's, or read now */
async function layerKey(ctx: ToolContext, id: string, read: (id: string) => unknown): Promise<{ asset: string; key: MusicKey | null }> {
  const l = ctx.doc.compositions[ctx.compId].layers[id];
  if (!l || (l.type !== 'audio' && l.type !== 'video')) throw new ToolError('needs-sound', `${id} is not a sound layer`);
  const asset = staticValue(l.props?.[l.type]);
  if (typeof asset !== 'string') throw new Error(`${id} plays no file`);
  const saved = read(`analysis-${asset}`.slice(0, 64));
  if (isAudioAnalysis(saved) && saved.key !== undefined) return { asset, key: saved.key ?? null };
  return { asset, key: keyOf(await decodeMono(ctx.assetUrl(asset), ctx.signal ?? new AbortController().signal), RATE) };
}

export const matchKeyTool: ToolType<{ layer: string; to: string }> = {
  name: 'match_key', title: 'Bring a music into a key',
  description: 'moves a music up or down in semitones, its length kept, into the key of another music (a layer) or a key named ("A minor"): the smallest move, onto the relative key when the modes differ',
  input: {
    type: 'object', required: ['layer', 'to'],
    properties: {
      layer: { type: 'string', format: 'layer', title: 'Music', description: 'the sound layer to move' },
      to: { type: 'string', title: 'Into', description: 'another sound layer whose key it takes, or a key: "C major", "F# minor", "Bbm"' },
    },
  },
  ai: { when: 'two musics or a music and a sung or melodic sound play together, or follow one another, in keys that clash', avoid: 'speech; a move of more than three semitones, which changes the music' },
  async run({ layer: id, to }, ctx) {
    const read = await analyses(ctx), c = ctx.doc.compositions[ctx.compId], l = c.layers[id];
    const { key: from } = await layerKey(ctx, id, read);
    if (!from) throw new Error(`no clear key heard in ${id} (a sound with no steady harmony): it cannot be moved into a key`);
    // a layer first: a layer named b is not the key of B
    const target = c.layers[to] ? (await layerKey(ctx, to, read)).key : parseKey(to);
    if (!target) throw new Error(c.layers[to] ? `no clear key heard in ${to}` : `${to} is neither a sound layer nor a key ("C major", "F# minor")`);
    const voice = String(staticValue(l.props?.voice) ?? 'none');
    if (voice !== 'none' && voice !== 'pitch') throw new Error(`${id} already has the ${voice} voice: the pitch voice would take its place`);
    const st = keyShift(from, target), base = pointer('compositions', ctx.compId, 'layers', id, 'props');
    const now = Number(staticValue(l.props?.semitones) ?? 0) || 0;
    const ops: Op[] = st === 0 && !now ? [] : [
      { op: 'add', path: `${base}/voice`, value: st === 0 ? 'none' : 'pitch' },
      { op: 'add', path: `${base}/semitones`, value: st },
    ];
    return {
      ops, label: t('musicKey.label'),
      text: ops.length ? `${id} (${keyName(from)}) moved ${st > 0 ? '+' : ''}${st} semitone(s) into ${keyName(target)}, its length kept.` : `${id} is already in ${keyName(from)}, which goes with ${keyName(target)}: nothing to move.`,
      notice: t('musicKey.done', { from: keyName(from), to: keyName(target), n: st }),
    };
  },
};
