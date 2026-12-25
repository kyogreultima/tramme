// Transitions on many cuts at once (plan G4): the default transition (a preference, with its length) put on the
// cut nearest the playhead by Shift+T, or on every cut of a track or of the selection; « vary », a family's
// transitions at random, never the same twice in a row; every transition of them taken off. One undo each.

import { comp, commit, S, toast } from '../../state.ts';
import { prefs, setPrefs } from '../../settings.ts';
import { fileLength } from '../../preview.ts';
import { t, tr } from '../../i18n/index.ts';
import { TRANSITION_PACKS, wantPacks } from '../../packs.ts';
import { applyOps, pointer, staticValue, type Op } from '@tramme/core';
import { followsShots, matchGesture, shotsMotion } from '../../shot-motion.ts';
import { choiceName, choiceOf, choiceOfWord, choiceWord, cutsAmong, nearestCut, onEveryCut, transitionFamilies, transitionOf, transitionPlan, varied, withoutTransitionOps, type ShortFiles, type TransitionChoice } from '../../transitions.ts';
import { openMenu, type MenuItem } from '../controls.tsx';

/** the default transition, its pack read first when it comes from one not yet read */
export async function defaultTransition(): Promise<{ choice: TransitionChoice; duration: number }> {
  const choice = choiceOfWord(prefs.peek().defaultTransition), duration = prefs.peek().defaultTransitionSeconds;
  if (typeof choice !== 'string' && !S.registry.peek().hasEffect(choice.effect) && choice.effect.startsWith('glt.')) {
    await wantPacks(TRANSITION_PACKS.chosen);
    if (!S.registry.peek().hasEffect(choice.effect)) await wantPacks(TRANSITION_PACKS.all);
  }
  // a plugin's transition gone (uninstalled): the crossfade
  return { choice: typeof choice !== 'string' && !S.registry.peek().hasEffect(choice.effect) ? 'crossfade' : choice, duration };
}

/** the default transition on the cut nearest the playhead (Shift+T): false when the composition has no cut */
export async function defaultAtPlayhead(): Promise<boolean> {
  const id = nearestCut(S.doc.peek(), S.compId.peek(), S.time.peek(), S.selection.peek());
  if (!id) { toast(t('timeline.noCutHere'), 'error'); return false; }
  return putOnCuts([id], await defaultTransition());
}

/**
 * The shots' own movement read at these cuts and given to their moving transitions (push, slide, whip, zoom: plan
 * G11), one commit; false when none of them moves (quiet: without a word, as after laying one)
 */
export async function followShots(compId: string, ids: readonly string[], quiet = true): Promise<boolean> {
  const doc = S.doc.peek(), reg = S.registry.peek(), base = new URL(S.docUrl.peek(), location.href).href, c = doc.compositions[compId];
  const read: { id: string; fx: string; motion: [number, number]; zoom: number }[] = [];
  for (const id of ids) {
    const l = c?.layers[id], fx = l ? transitionOf(l) : undefined;
    if (!fx || !followsShots(fx)) continue;
    const m = await shotsMotion(doc, compId, id, reg, base);
    // a shot that holds (under 2 % of the frame a second, and as good as no growth) leaves the transition as it was
    if (m && (Math.hypot(m.motion[0], m.motion[1]) >= 0.02 * c.width || Math.abs(m.zoom) >= 0.05)) read.push({ id, fx: fx.id, ...m });
  }
  if (!read.length) { if (!quiet) toast(t('timeline.shotsHold'), 'info'); return false; }
  // the film as it is now: a transition taken off meanwhile is left alone
  const now = S.doc.peek(), ops: Op[] = [];
  for (const r of read) {
    const effects = now.compositions[compId]?.layers[r.id]?.effects ?? [], i = effects.findIndex((e) => e.id === r.fx);
    if (i < 0) continue;
    const at = pointer('compositions', compId, 'layers', r.id, 'effects', String(i), 'props');
    if (!effects[i].props) ops.push({ op: 'add', path: at, value: {} });
    ops.push({ op: 'add', path: `${at}/motion`, value: r.motion }, { op: 'add', path: `${at}/motionZoom`, value: r.zoom });
  }
  return ops.length ? commit(t('timeline.followShots'), ops) : false;
}

/** the whip an invisible cut ends with (s) */
const INVISIBLE_WHIP = 0.4;

/**
 * The invisible cut into `id` (plan G11.3): the second shot's start slipped so its movement continues the first's,
 * then a whip that goes their way at their pace; one commit, false (and a word) when the shots do not allow it
 */
export async function invisibleCut(compId: string, id: string): Promise<boolean> {
  const doc = S.doc.peek(), reg = S.registry.peek(), base = new URL(S.docUrl.peek(), location.href).href;
  const g = await matchGesture(doc, compId, id, reg, base, fileLength);
  if (!g) { toast(t('timeline.noGesture'), 'info'); return false; }
  // the film may have moved on while the shots were read
  if (S.doc.peek() !== doc) return false;
  const slipped = g.ops.length ? applyOps(doc, g.ops).doc : doc, plan = transitionPlan(slipped, compId, id, 'whip', INVISIBLE_WHIP, fileLength, reg);
  if ('error' in plan) { toast(t('timeline.noHandleLeft', { missing: (plan.missing ?? 0).toFixed(2) }), 'error'); return false; }
  const laid = applyOps(slipped, plan.ops).doc, effects = laid.compositions[compId].layers[id].effects ?? [], i = effects.findIndex((e) => e === transitionOf(laid.compositions[compId].layers[id]));
  const at = pointer('compositions', compId, 'layers', id, 'effects', String(i), 'props');
  const motion: Op[] = i < 0 ? [] : [{ op: 'add', path: `${at}/motion`, value: g.motion }, { op: 'add', path: `${at}/motionZoom`, value: g.zoom }];
  return commit(t('timeline.invisibleCut'), [...g.ops, ...plan.ops, ...motion]);
}

/** a transition on each cut, as `pick` chooses: one commit, and a word for the cuts left as they were */
function putOnCuts(cuts: string[], d: { choice: TransitionChoice; duration: number }, pick?: (i: number, before: TransitionChoice | null) => TransitionChoice): boolean {
  const reg = S.registry.peek(), r = onEveryCut(S.doc.peek(), S.compId.peek(), cuts, pick ?? (() => d.choice), d.duration, fileLength, reg);
  if (!r.done.length) { toast(t('timeline.noHandleAnywhere'), 'error'); return false; }
  if (commit(cuts.length === 1 ? t('timeline.transitionName', { name: choiceName(d.choice, reg) }) : t('timeline.transitionsOnCuts', { n: r.done.length }), r.ops)) void followShots(S.compId.peek(), r.done);
  if (r.skipped.length) toast(t('timeline.cutsWithoutHandle', { n: r.skipped.length }), 'info');
  return true;
}

/**
 * The files of a cut short of frames for a transition (plan G5.3): instead of a refusal, the choice, beside the
 * clip: shorten it to what fits, hold the first and last frames, or lay it where asked anyway
 */
export function shortFilesChoice(compId: string, id: string, choice: TransitionChoice, duration: number, cutAt: number | undefined, label: string, missing: number) {
  const doc = S.doc.peek(), reg = S.registry.peek();
  const plan = (short: ShortFiles) => transitionPlan(doc, compId, id, choice, duration, fileLength, reg, { short, ...(cutAt === undefined ? {} : { cutAt }) });
  const shorter = plan('shorten');
  const el = document.querySelector(`.timeline [data-layer="${CSS.escape(id)}"]`), at = el?.getBoundingClientRect() ?? { clientX: innerWidth / 2, clientY: innerHeight / 2 };
  const take = (short: ShortFiles) => { const p = plan(short); if ('error' in p) toast(t('timeline.noHandleLeft', { missing: missing.toFixed(2) }), 'error'); else if (commit(label, p.ops)) void followShots(compId, [id]); };
  openMenu(at, [
    { section: t('timeline.shortFiles', { missing: missing.toFixed(2) }) },
    { label: t('timeline.shortenTransition'), icon: 'minus', disabled: 'error' in shorter, detail: 'error' in shorter ? t('timeline.nothingFits') : t('timeline.shortenTo', { seconds: shorter.duration.toFixed(2) }), onClick: () => take('shorten') },
    { label: t('timeline.holdFrames'), icon: 'pause', detail: t('timeline.holdFramesHint'), onClick: () => take('freeze') },
    { label: t('timeline.layAnyway'), icon: 'check', detail: t('timeline.layAnywayHint'), onClick: () => take('anyway') },
    // the next shot (a scene) starting during this one, what follows moved up (plan G8)
    { label: t('timeline.overlapShots'), icon: 'arrow', disabled: 'error' in plan('overlap'), detail: t('timeline.overlapShotsHint', { seconds: (Math.max(1, Math.round(duration * comp.peek().fps)) / comp.peek().fps).toFixed(2) }), onClick: () => take('overlap') },
  ]);
}

/** the transition a clip carries, its length too, made the default */
export function makeDefault(id: string) {
  const l = S.doc.peek().compositions[S.compId.peek()]?.layers[id], had = l && transitionOf(l);
  if (!had) return;
  const choice = choiceOf(had);
  setPrefs({ defaultTransition: choiceWord(choice), defaultTransitionSeconds: Number(staticValue(had.props?.duration)) || prefs.peek().defaultTransitionSeconds });
  toast(t('timeline.defaultTransitionSet', { name: choiceName(choice, S.registry.peek()) }), 'info');
}

/**
 * The entries for many cuts at once, in a clip's menu (the selection) or a track's (its clips): the default on
 * each, vary them in a family, take them all off; disabled with a reason when the clips have no cut between them
 */
export function everyCutItems(clips: readonly string[], at: { clientX: number; clientY: number }): MenuItem[] {
  const doc = S.doc.peek(), compId = S.compId.peek(), cuts = cutsAmong(doc, compId, clips);
  const c = doc.compositions[compId], carried = cuts.filter((id) => transitionOf(c.layers[id]));
  const none = cuts.length ? undefined : t('timeline.noCutBetween');
  const name = choiceName(choiceOfWord(prefs.peek().defaultTransition), S.registry.peek());
  return [
    { label: t('timeline.defaultOnEveryCut'), icon: 'effects', detail: none ?? name, disabled: !cuts.length, onClick: () => { void defaultTransition().then((d) => putOnCuts(cuts, d)); } },
    {
      label: t('timeline.varyTransitions'), icon: 'shuffle', disabled: !cuts.length, detail: none ?? t('timeline.varyHint'),
      // which family: the engine's own and each pack's read so far
      onClick: () => {
        const reg = S.registry.peek(), families = transitionFamilies(reg);
        const vary = (choices: TransitionChoice[]) => { const picks = varied(choices, cuts.length); putOnCuts(cuts, { choice: picks[0], duration: prefs.peek().defaultTransitionSeconds }, (i) => picks[i]); };
        const items: MenuItem[] = families.map((f) => ({ label: tr(f.name).split(' · ').pop()!, detail: String(f.choices.length), onClick: () => vary(f.choices) }));
        openMenu(at, items);
      },
    },
    { label: t('timeline.removeEveryTransition'), icon: 'x', disabled: !carried.length, detail: carried.length ? undefined : t('timeline.noTransitionBetween'), onClick: () => removeTransitions(carried) },
  ];
}

/** the transitions on these cuts taken off, each back to a plain cut at its middle */
export function removeTransitions(cuts: readonly string[]) {
  let doc = S.doc.peek();
  const compId = S.compId.peek(), ops: Op[] = [];
  for (const id of cuts) {
    const one = withoutTransitionOps(doc, compId, id);
    if (!one.length) continue;
    ops.push(...one);
    doc = applyOps(doc, one).doc;
  }
  if (ops.length) commit(cuts.length === 1 ? t('timeline.removeTransition') : t('timeline.removeEveryTransition'), ops);
}
