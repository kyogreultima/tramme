// A music fitted to the length of the film (plan M6): its bars and its
// sections read from its analysis (the one the beats tool saved, or made
// here), three versions planned by fitMusicPlans, and the one chosen laid
// as pieces of the same sound, joined on bars.

import { analyseAudio, fitMusicPlans, isAudioAnalysis, placements, planLength, pointer, staticValue, ToolError, type FitPlan, type FitSource, type Layer, type Op, type ToolType, type TrammeDoc } from '@tramme/core';
import { decodeMono, RATE } from './perception.ts';
import { freshId } from './model.ts';
import { m, t } from './i18n/index.ts';

/** the music's bars and sections: its saved analysis (the beats tool's), or one made now; `urlOf` gives an asset's address */
export async function musicSource(doc: TrammeDoc, asset: string, urlOf: (asset: string) => string, signal: AbortSignal): Promise<FitSource> {
  const savedId = `analysis-${asset}`.slice(0, 64);
  if (doc.assets[savedId]) {
    try { const saved = await (await fetch(urlOf(savedId), { signal })).json(); if (isAudioAnalysis(saved)) return saved; } catch { /* unreadable: made again */ }
  }
  return analyseAudio(await decodeMono(urlOf(asset), signal), RATE);
}

/** the sound layer to fit, and how long the film runs from where it starts */
export function fitTarget(doc: TrammeDoc, compId: string, id: string, length?: number): { layer: Layer; asset: string; target: number } {
  const c = doc.compositions[compId], layer = c?.layers[id];
  if (!layer || (layer.type !== 'audio' && layer.type !== 'video')) throw new ToolError('needs-sound', `${id} is not a sound layer`);
  const asset = staticValue(layer.props?.[layer.type]);
  if (typeof asset !== 'string') throw new Error(`${id} plays no file`);
  const rate = Number(staticValue(layer.props?.rate) ?? 1);
  if (rate !== 1) throw new Error('a music played at another speed: set its speed back to 100 % before fitting it');
  return { layer, asset, target: +(length ?? c.duration - (layer.in ?? 0)).toFixed(4) };
}

/**
 * The layer replaced by the plan's pieces, laid end to end from its in point
 * (the first piece keeps it): crossed at each join by their fades, at equal
 * power, unless they share a sequence track (which crosses them itself).
 */
export function fitOps(doc: TrammeDoc, compId: string, id: string, plan: FitPlan): Op[] {
  const c = doc.compositions[compId], layer = c.layers[id], lin = layer.in ?? 0, at = placements(plan);
  const onTrack = c.kind === 'sequence' && !!layer.track, taken: Record<string, unknown> = { ...c.layers };
  const ownIn = Number(staticValue(layer.props?.fadeIn) ?? 0) || 0, ownOut = Number(staticValue(layer.props?.fadeOut) ?? 0) || 0;
  const base = pointer('compositions', compId, 'layers');
  const ops: Op[] = [];
  const order = c.order.indexOf(id);
  plan.pieces.forEach((p, i) => {
    const first = i === 0, last = i === plan.pieces.length - 1, joinFade = onTrack ? 0 : plan.cross;
    const fadeIn = first ? Math.max(ownIn, plan.fadeIn) : joinFade, fadeOut = last ? Math.max(ownOut, plan.fadeOut) : joinFade;
    const piece: Layer = {
      ...layer, in: +(lin + at[i]).toFixed(4), out: +(lin + at[i] + p.to - p.from).toFixed(4),
      props: { ...layer.props, start: +p.from.toFixed(4), fadeIn: +fadeIn.toFixed(3), fadeOut: +fadeOut.toFixed(3), ...(plan.pieces.length > 1 && !onTrack ? { fadeCurve: 'equalPower' } : {}) },
    };
    if (first) { ops.push({ op: 'replace', path: `${base}/${pointer(id).slice(1)}`, value: piece }); return; }
    const nid = freshId(taken, `${id}-${i + 1}`);
    taken[nid] = piece;
    ops.push({ op: 'add', path: `${base}/${pointer(nid).slice(1)}`, value: piece });
    if (order >= 0) ops.push({ op: 'add', path: pointer('compositions', compId, 'order', order + i), value: nid });
  });
  return ops;
}

const KIND_NAME = { cut: m('musicFit.cut'), loop: m('musicFit.loop'), edges: m('musicFit.edges'), end: m('musicFit.end') };
/** a version in a few words: what was done to the music */
export function planSummary(p: FitPlan): string {
  const bits = [t(KIND_NAME[p.kind])];
  if (p.removed > 0.01) bits.push(t('musicFit.removed', { seconds: +p.removed.toFixed(1) }));
  if (p.repeats) bits.push(t('musicFit.repeats', { n: p.repeats }));
  if (p.pieces.length > 1) bits.push(t('musicFit.joins', { n: p.pieces.length - 1 }));
  return bits.join(' · ');
}
const planText = (p: FitPlan, i: number) => `${i + 1}. ${p.kind}: ${p.pieces.map((x) => `${x.from.toFixed(2)}–${x.to.toFixed(2)} s`).join(' + ')} (${planLength(p).toFixed(2)} s${p.removed ? `, ${p.removed.toFixed(1)} s left out` : ''}${p.repeats ? `, a part played ${p.repeats} more time(s)` : ''})`;

export const fitMusicTool: ToolType<{ layer: string; version?: number; length?: number }> = {
  name: 'fit_music', title: 'Fit the music to the film',
  description: 'makes a music layer last the film (or a length): three versions, cut at its bars, a part looped or its ending at a bar, its intro and ending kept; each join on the first beat of a bar, crossed; the version chosen is laid as pieces of the same sound',
  input: {
    type: 'object', required: ['layer'],
    properties: {
      layer: { type: 'string', format: 'layer', title: 'Music', description: 'the sound layer of the music' },
      version: { type: 'integer', minimum: 1, maximum: 3, title: 'Version', description: 'which of the versions to lay (1 by default); they are listed in the result' },
      length: { type: 'number', minimum: 1, title: 'Length (s)', description: 'how long it should last; the film from where it starts by default' },
    },
  },
  ai: { when: 'a music is longer or shorter than the film: fit it rather than cutting it anywhere or leaving silence', avoid: 'speech and sound effects: it cuts at musical bars' },
  async run({ layer: id, version = 1, length }, ctx) {
    const { asset, target } = fitTarget(ctx.doc, ctx.compId, id, length);
    const plans = fitMusicPlans(await musicSource(ctx.doc, asset, ctx.assetUrl, ctx.signal ?? new AbortController().signal), target);
    if (!plans.length) throw new Error('no way to fit this music: it may be too short to hold a bar');
    const plan = plans[Math.min(plans.length, Math.max(1, version)) - 1];
    return {
      ops: fitOps(ctx.doc, ctx.compId, id, plan), label: t('musicFit.label'),
      text: [`The music ${id} now lasts ${target} s (version ${plans.indexOf(plan) + 1}). The versions:`, ...plans.map(planText), 'Another one: run again with version.'].join('\n'),
      notice: t('musicFit.done', { name: planSummary(plan) }),
    };
  },
};
