// Cutting the silences of a talking video: the quiet gaps where nothing is
// said (hesitations, breaths) are shortened in place. Where someone speaks is
// heard in the sound by the voice detector the fillers use (Silero VAD, the
// sound's energy without it): a transcript's word timings stretch a word over
// the pause after it, so they alone miss most silences; they are the fallback.
// The video layer is split into the spans where something is said, laid back
// to back — the piece tightens, and the rest of the timeline is left alone.

import { isLocked, linkedIds, pointer, shiftKeysOps, shiftLayerOps, shiftLayerValues, subtree, ToolError, transcriptIdOf, type Op, type Span, type ToolContext, type ToolType, type Transcript } from '@tramme/core';
import { editTranscript, speechOf } from './fillers.ts';
import { freshId } from './model.ts';
import { spliceLinked } from './splice.ts';
import { t } from './i18n/index.ts';

const r = (x: number) => Math.round(x * 1000) / 1000;

/**
 * A video layer cut into spans of its file (file seconds), laid back to back
 * from its in point: the first span keeps the layer (its transform, its
 * effects), the next ones are copies right after it in the stack. The clips
 * linked to it (its sound) are cut with it.
 * Shared by the silences and the takes chosen against a script.
 */
export function spliceLayer(ctx: ToolContext, lid: string, spans: { from: number; to: number }[]): { ops: Op[]; end: number; added: string[] } {
  const comp = ctx.doc.compositions[ctx.compId], layer = comp.layers[lid];
  // a locked track (the layer's or a clip linked to it) is not cut
  if (isLocked(comp, lid)) throw new Error(`"${layer.name ?? lid}" is on a locked track (or linked to a clip that is): unlock it first`);
  const start = Number(layer.props?.start) || 0, rate = Number(layer.props?.rate) || 1, lin = layer.in ?? 0;
  const ops: Op[] = [];
  const taken: Record<string, unknown> = { ...comp.layers };
  const name = layer.name ?? lid;
  const added: string[] = [];
  let cursorC = lin;
  spans.forEach((s, i) => {
    const outC = r(cursorC + (s.to - s.from) / rate);
    // how far this span moves: its keyframes move with it (an expression keeps its own clock)
    const shift = r(cursorC - (lin + (s.from - start) / rate));
    if (i === 0) {
      ops.push({ op: 'replace', path: pointer('compositions', ctx.compId, 'layers', lid, 'out'), value: outC });
      if (s.from !== start) ops.push({ op: 'replace', path: pointer('compositions', ctx.compId, 'layers', lid, 'props', 'start'), value: r(s.from) });
      if (shift) ops.push(...shiftKeysOps(ctx.doc, ctx.compId, lid, shift));
    } else {
      const id = freshId(taken, `${lid}-${i + 1}`);
      taken[id] = 1;
      added.push(id);
      const moved = shiftLayerValues(layer, shift);
      ops.push({ op: 'add', path: pointer('compositions', ctx.compId, 'layers', id), value: { ...structuredClone(moved), name: `${name} · ${i + 1}`, in: r(cursorC), out: outC, props: { ...moved.props, start: r(s.from) } } });
    }
    cursorC = outC;
  });
  const linked = spliceLinked(ctx, lid, spans, [lid, ...added]);
  ops.push(...linked.ops);
  const order = comp.order.flatMap((id) => [id, ...(id === lid ? added : linked.after[id] ?? [])]);
  if (order.length > comp.order.length) ops.push({ op: 'replace', path: pointer('compositions', ctx.compId, 'order'), value: order });
  return { ops, end: cursorC, added };
}

/**
 * The layers that started after `from` (the cut piece's old end), moved `dt` earlier: the gap a
 * tightened piece leaves, closed. Its own pieces and the clips linked to it are left out.
 */
export function closeGapOps(ctx: ToolContext, from: number, dt: number, except: readonly string[]): Op[] {
  const comp = ctx.doc.compositions[ctx.compId], skip = new Set(except.flatMap((id) => subtree(comp, id)));
  return dt > 0 ? comp.order.filter((id) => !skip.has(id) && (comp.layers[id]?.in ?? 0) >= from - 1e-3 && !isLocked(comp, id)).flatMap((id) => shiftLayerOps(ctx.doc, ctx.compId, id, -dt)) : [];
}

/** the captions of a file kept in step with its cut: its transcript remapped to the spans kept, when it has one and plays at its own speed */
export async function captionsFollow(ctx: ToolContext, asset: string, spans: Span[], at: number, rate: number): Promise<Op[]> {
  if (rate !== 1 || !ctx.doc.assets[transcriptIdOf(asset)]) return [];
  const tr = await ctx.transcript(asset, { ask: false }).catch(() => null) as Transcript | null;
  return tr?.words?.length ? editTranscript(ctx, asset, tr, spans, at) : [];
}

export const CUTS_TOOLS: ToolType[] = [
  {
    name: 'silences',
    title: 'Cut the silences',
    description: 'shortens the quiet gaps of a talking video (hesitations, breaths): the layer is split into the spans where something is said, laid back to back',
    input: {
      type: 'object',
      properties: {
        video: { type: 'string', format: 'asset', assetType: 'video', title: 'Video' },
        min: { type: 'number', minimum: 0.2, title: 'Gaps longer than (s)', description: 'a quiet stretch longer than this is shortened' },
        keep: { type: 'number', minimum: 0, title: 'Pause kept (s)', description: 'what remains around each cut, so it breathes' },
        close: { type: 'boolean', title: 'Close the gap', description: 'the layers after the piece move earlier by the time saved' },
      },
    },
    ai: { when: 'a talking head or a voice-over full of hesitations; gaps over 0.5 s shortened with 0.12 s kept read naturally', avoid: 'music-led edits, or a take already tight: the cuts would eat the rhythm' },
    async run({ video: wanted, min = 0.5, keep = 0.12, close = false }, ctx: ToolContext) {
      const vids = Object.entries(ctx.doc.assets).filter(([, a]) => a.type === 'video');
      const asset = wanted ?? vids.find(([aid]) => ctx.selection.includes(aid))?.[0] ?? vids.at(-1)?.[0];
      if (!asset) throw new ToolError('needs-video', 'the project has no video: bring one in first');
      const comp = ctx.doc.compositions[ctx.compId];
      const lid = comp.order.find((id) => comp.layers[id]?.type === 'video' && comp.layers[id]?.props?.video === asset);
      if (!lid) throw new Error(`${asset} is not placed in this composition: place it first`);
      const layer = comp.layers[lid];
      // the layer shows the file from props.start at the layer's in, at its rate
      const start = Number(layer.props?.start) || 0, rate = Number(layer.props?.rate) || 1;
      const lin = layer.in ?? 0, lout = Math.min(layer.out ?? comp.duration, comp.duration);
      const fileT = (c: number) => start + (c - lin) * rate;
      const usedFrom = fileT(lin), usedTo = fileT(lout);
      // where something is said: heard in the sound, else the transcript's words
      const heard = await speechOf(ctx, asset).catch(() => null);
      let said: Span[], by: string, voiceless = false;
      if (heard?.spans.length) ({ spans: said, by } = heard);
      // the detector heard no voice: the cut follows the sound's level, and says so (no transcript asked for)
      else if (heard?.level?.length) { said = heard.level; by = 'the sound level (no voice was heard)'; voiceless = true; }
      else if (heard) throw new Error(t('cuts.noVoice'));
      else {
        const tr = await ctx.transcript(asset);
        const words = tr.words.filter((w) => Number.isFinite(w.s) && Number.isFinite(w.e)).sort((a, b) => a.s - b.s);
        if (words.length < 2) throw new Error(`${asset}: its transcript has too few words to find the silences (transcribe it first)`);
        said = words.map((w) => ({ from: w.s, to: w.e }));
        by = 'the transcript';
      }
      // only the part of the file the layer shows: the file is heard, or transcribed, past it on both sides
      said = said.filter((w) => w.to > usedFrom && w.from < usedTo).sort((a, b) => a.from - b.from);
      if (!said.length) throw new Error(`${asset}: nothing is said in the part of the file "${lid}" shows`);
      // the quiet gaps between what is said, inside the span the layer shows
      const gaps: { from: number; to: number }[] = [];
      if (said[0].from - usedFrom > min) gaps.push({ from: usedFrom, to: said[0].from });
      for (let i = 1; i < said.length; i++) if (said[i].from - said[i - 1].to > min) gaps.push({ from: said[i - 1].to, to: said[i].from });
      if (usedTo - said[said.length - 1].to > min) gaps.push({ from: said[said.length - 1].to, to: usedTo });
      // the spans to keep: each gap is taken out but for `keep` on both sides, the breath around the words
      const spans: { from: number; to: number }[] = [];
      let cursor = usedFrom, cutCount = 0;
      for (const g of gaps) {
        const cut = g.to - g.from - keep * 2;
        if (cut <= 0.04) continue;
        spans.push({ from: cursor, to: g.from + keep });
        cursor = g.to - keep;
        cutCount++;
      }
      spans.push({ from: cursor, to: usedTo });
      const removed = usedTo - usedFrom - spans.reduce((d, s) => d + (s.to - s.from), 0);
      if (removed < 0.2) throw new Error(`${asset}: no silence worth cutting (its gaps are all under ${min} s)`);
      const { ops, end: cursorC, added } = spliceLayer(ctx, lid, spans);
      ops.push(...await captionsFollow(ctx, asset, spans, lin, rate));
      if (close) ops.push(...closeGapOps(ctx, lout, removed / rate, [lid, ...added, ...linkedOf(ctx, lid)]));
      const name = layer.name ?? asset;
      const saved = `${removed.toFixed(2)} s`;
      const said0 = voiceless ? t('cuts.doneByLevel', { name, saved }) : t('cuts.done', { name, saved });
      return {
        ops, label: said0, notice: said0,
        text: [
          `${cutCount} silence(s) cut from "${asset}": ${saved} saved, ${keep} s kept around each cut so it breathes.`,
          `The layer "${lid}" is now ${spans.length} span(s) laid back to back, ending at ${cursorC.toFixed(2)} s. ${close ? 'The layers after it moved earlier by the time saved.' : 'The layers after it stay where they are: a gap may remain at the end (run it again with close to close it).'}`,
          `The silences were found in ${by}. Check the result (check) and look at the joins with the motion tool.`,
        ].join('\n'),
      };
    },
  },
];

/** the clips linked to a layer (its sound), itself left out */
const linkedOf = (ctx: ToolContext, lid: string) => linkedIds(ctx.doc.compositions[ctx.compId], lid).filter((id) => id !== lid);
