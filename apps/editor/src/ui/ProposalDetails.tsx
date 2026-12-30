// A proposal of the assistant seen before it is accepted (plan R3): its changes layer by layer, each with a small
// picture before and after, taken or left one by one or taken alone; a curtain over the picture with the film as
// it is on one side and as proposed on the other; the passage it touches played in a loop.

import { keepVariantOps, variantSets } from '../variants.ts';
import { computed, effect, signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { applyOps, type TrammeDoc } from '@tramme/core';
import { decidePart, keepVariant } from '../ai/conversation.ts';
import { t } from '../i18n/index.ts';
import { partKey, proposalParts, type ProposalPart } from '../proposal-parts.ts';
import { S, setTime, toast } from '../state.ts';
import { Popover } from './controls.tsx';

/** the curtain over the picture is open */
export const curtainOn = signal(false);
/** where the curtain stands, a share of the picture's width from the left (the film as it is on the left) */
export const curtainAt = signal(0.5);

let stills: import('../frames.ts').Stills | null = null;
const getStills = async () => (stills ??= new (await import('../frames.ts')).Stills());

/** the proposal still open and the parts it holds, for the composition shown */
function openParts(): { before: TrammeDoc; after: TrammeDoc; parts: ProposalPart[] } | null {
  const p = S.proposal.value;
  if (!p || p.status !== 'pending') return null;
  const before = S.doc.value, compId = S.compId.value;
  try { const after = applyOps(before, p.ops).doc; return { before, after, parts: proposalParts(before, after, compId, p.ops) }; } catch { return null; }
}

/** the span a part plays over: its layer's, in the film where it is (the proposed one, or the one now for a layer removed) */
function spanOf(part: ProposalPart, before: TrammeDoc, after: TrammeDoc, compId: string): [number, number] | null {
  if (part.id === null) return null;
  const c = (part.state === 'removed' ? before : after).compositions[compId], l = c?.layers[part.id];
  if (!l) return null;
  return [Math.max(0, l.in ?? 0), Math.min(c.duration, l.out ?? c.duration)];
}

/** the passage the proposal touches: from the first part's start to the last one's end; null for the whole film */
export function touchedSpan(parts: ProposalPart[], before: TrammeDoc, after: TrammeDoc, compId: string): [number, number] | null {
  const spans = parts.map((p) => spanOf(p, before, after, compId));
  if (!spans.length || spans.some((s) => !s)) return null;
  const from = Math.min(...spans.map((s) => s![0])), to = Math.max(...spans.map((s) => s![1]));
  return to - from > 0.05 ? [from, to] : null;
}

/** the moment a part is pictured at: the playhead when it is within its span, else a little after its start */
const momentOf = (span: [number, number] | null, now: number) => (!span ? now : now >= span[0] && now < span[1] ? now : span[0] + Math.min(0.5, (span[1] - span[0]) / 2));

function PartPics({ part, before, after }: { part: ProposalPart; before: TrammeDoc; after: TrammeDoc }) {
  const [pics, setPics] = useState<[string, string] | null>(null);
  const compId = S.compId.value;
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const s = await getStills(), at = momentOf(spanOf(part, before, after, compId), S.time.peek());
        const a = await s.still(before, at, compId, 96, 0.8);
        const b = await s.still(after, at, compId, 96, 0.8);
        if (live) setPics([a, b]);
      } catch { /* no pictures for this one */ }
    })();
    return () => { live = false; };
  }, [before, after, partKey(part)]);
  return (
    <span class="part-pics">
      {pics ? <><img src={pics[0]} alt={t('proposalParts.before')} title={t('proposalParts.before')} /><img src={pics[1]} alt={t('proposalParts.after')} title={t('proposalParts.after')} /></> : <><i /><i /></>}
    </span>
  );
}

const STATE: Record<ProposalPart['state'], () => string> = { added: () => t('proposalParts.added'), changed: () => t('proposalParts.changed'), removed: () => t('proposalParts.removed') };

/** the proposal's changes, layer by layer */
function PartsList({ anchor, onClose }: { anchor: HTMLElement; onClose: () => void }) {
  const open = openParts();
  useEffect(() => { if (!open) onClose(); }, [!!open]);
  if (!open) return null;
  const act = (part: ProposalPart, how: 'take' | 'leave' | 'only') => { if (!decidePart(part, how)) toast(t('proposalParts.failed'), 'error'); };
  return (
    <Popover anchor={anchor} onClose={onClose} class="parts-pop" align="left">
      <strong>{t('proposalParts.title')}</strong>
      <ul class="parts-list" data-proposal-parts>
        {open.parts.map((part) => (
          <li key={partKey(part)} class="part" data-part={part.id ?? ''} data-part-state={part.state}>
            <PartPics part={part} before={open.before} after={open.after} />
            <div class="part-body">
              <span class="part-name">{part.id === null ? t('proposalParts.rest') : part.name} <span class="faint">{part.id === null ? '' : STATE[part.state]()}</span></span>
              <span class="part-actions">
                <button class="btn sm" data-part-take onClick={() => act(part, 'take')}>{t('proposalParts.take')}</button>
                <button class="btn ghost sm" data-part-leave onClick={() => act(part, 'leave')}>{t('proposalParts.leave')}</button>
                {open.parts.length > 1 && <button class="btn ghost sm" data-part-only onClick={() => act(part, 'only')}>{part.id === null ? t('proposalParts.onlyRest') : t('proposalParts.only')}</button>}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </Popover>
  );
}

/** the loop the proposal set, and the one it replaced, given back once it is decided */
let looped: { range: [number, number] | null; loop: boolean } | null = null;
effect(() => {
  if (S.proposal.value?.status === 'pending' || !looped) return;
  S.loopRange.value = looped.range; S.loop.value = looped.loop; looped = null;
  curtainOn.value = false;
});
effect(() => { if (S.proposal.value?.status !== 'pending') curtainOn.value = false; });

/** the passage touched, played in a loop (pressed again: the loop as it was) */
export function loopTouched() {
  const open = openParts();
  if (!open) return;
  if (looped) { S.loopRange.value = looped.range; S.loop.value = looped.loop; looped = null; S.playing.value = false; return; }
  const span = touchedSpan(open.parts, open.before, open.after, S.compId.peek());
  looped = { range: S.loopRange.peek(), loop: S.loop.peek() };
  S.loopRange.value = span; S.loop.value = true;
  S.showProposal.value = true;
  setTime(span ? span[0] : 0);
  S.playing.value = true;
}
export const looping = () => looped !== null;

/** the buttons the proposal's bar gains: its changes, the curtain, the loop */
export function ProposalTools() {
  const [list, setList] = useState<HTMLElement | null>(null);
  const ref = useRef<HTMLButtonElement>(null);
  const open = openParts(), n = open?.parts.length ?? 0;
  void S.loopRange.value;
  return (
    <>
      <button ref={ref} class="btn sm ghost" data-proposal-details aria-expanded={!!list} onClick={() => setList(list ? null : ref.current)}>{n === 1 ? t('proposalParts.one') : t('proposalParts.count', { n })}</button>
      <button class={`btn sm ghost${curtainOn.value ? ' on' : ''}`} data-proposal-curtain aria-pressed={curtainOn.value} onClick={() => { curtainOn.value = !curtainOn.peek(); if (curtainOn.peek()) S.showProposal.value = true; }}>{t('proposalParts.curtain')}</button>
      <button class={`btn sm ghost${looping() ? ' on' : ''}`} data-proposal-loop aria-pressed={looping()} onClick={loopTouched}>{t('proposalParts.loop')}</button>
      {list && <PartsList anchor={list} onClose={() => setList(null)} />}
    </>
  );
}

/**
 * The curtain over the picture: the film as it is drawn on the left of the line, the proposal (the preview) on its
 * right; the line dragged sideways. The left picture is drawn at the playhead once it rests (hidden while playing).
 */
export function ProposalCurtain({ left, top, width, height }: { left: number; top: number; width: number; height: number }) {
  const [pic, setPic] = useState<string | null>(null);
  const time = S.time.value, playing = S.playing.value, doc = S.doc.value, compId = S.compId.value, at = curtainAt.value;
  useEffect(() => {
    if (playing) return;
    let live = true;
    const timer = setTimeout(async () => {
      try { const s = await getStills(), url = await s.still(doc, time, compId, Math.round(width * Math.min(2, devicePixelRatio || 1)), 0.85); if (live) setPic(url); } catch { /* the preview alone */ }
    }, 120);
    return () => { live = false; clearTimeout(timer); };
  }, [time, playing, doc, compId, Math.round(width)]);
  const drag = (e: PointerEvent) => {
    e.stopPropagation(); e.preventDefault();
    const move = (m: PointerEvent) => { curtainAt.value = Math.max(0, Math.min(1, (m.clientX - (e.currentTarget as HTMLElement).parentElement!.getBoundingClientRect().left) / width)); };
    const target = e.currentTarget as HTMLElement;
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    void target;
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };
  return (
    <div class="proposal-curtain" data-proposal-curtain-view style={{ left, top, width, height }}>
      {pic && !playing && <img src={pic} alt="" style={{ clipPath: `inset(0 ${(1 - at) * 100}% 0 0)` }} />}
      {/* by the line, clear of the tools along the picture's edges */}
      <span class="curtain-tag before" style={{ right: `calc(${(1 - at) * 100}% + 10px)` }}>{t('proposalParts.now')}</span>
      <span class="curtain-tag after" style={{ left: `calc(${at * 100}% + 10px)` }}>{t('proposalParts.proposed')}</span>
      <i class="curtain-line" role="slider" aria-label={t('proposalParts.curtainAt')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(at * 100)} tabIndex={0}
        style={{ left: `${at * 100}%` }} onPointerDown={(e) => drag(e as unknown as PointerEvent)}
        onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); curtainAt.value = Math.max(0, Math.min(1, curtainAt.peek() + (e.key === 'ArrowLeft' ? -0.05 : 0.05))); } }} />
    </div>
  );
}

/** the proposal makes variants of a layer to choose from (plan R6.2) */
export const hasVariants = computed(() => {
  const p = S.proposal.value;
  if (p?.status !== 'pending') return false;
  try { return variantSets(S.doc.value, p.target ?? applyOps(S.doc.value, p.ops).doc, S.compId.value).length > 0; } catch { return false; }
});

/** the variants a proposal makes of a layer, side by side over the picture (plan R6.2), each kept with one press */
export function VariantsView({ left, top, width, height }: { left: number; top: number; width: number; height: number }) {
  const p = S.proposal.value, doc = S.doc.value, compId = S.compId.value, time = S.time.value;
  const [pics, setPics] = useState<Record<string, string>>({});
  let after: TrammeDoc | null = null;
  try { after = p ? applyOps(doc, p.ops).doc : null; } catch { after = null; }
  const set = after ? variantSets(doc, p!.target ?? after, compId)[0] : undefined;
  const key = set?.variants.join(',') ?? '';
  const each = Math.max(40, (width - 24) / Math.max(1, set?.variants.length ?? 1));
  useEffect(() => {
    if (!set || !p || !after) return;
    let live = true;
    const timer = setTimeout(async () => {
      const s = await getStills();
      for (const vid of set.variants) {
        try {
          const kept = applyOps(doc, keepVariantOps(doc, p.target ?? after!, compId, set.of, vid, p.ops)).doc;
          const url = await s.still(kept, time, compId, Math.round(each * Math.min(2, devicePixelRatio || 1)), 0.85);
          if (live) setPics((x) => ({ ...x, [vid]: url }));
        } catch { /* that variant shows no picture */ }
      }
    }, 120);
    return () => { live = false; clearTimeout(timer); };
  }, [key, doc, compId, time, Math.round(each)]);
  if (!set) return null;
  const c = doc.compositions[compId];
  return (
    <div class="variants-view" data-variants style={{ left, top, width, height }}>
      {set.variants.map((vid, i) => (
        <figure key={vid} class="variant" data-variant={vid}>
          <div class="variant-pic" style={{ aspectRatio: `${c.width} / ${c.height}` }}>{pics[vid] && <img src={pics[vid]} alt="" />}</div>
          <figcaption>
            <span>{t('variants.n', { n: i + 1 })}</span>
            <button class="btn sm primary" data-keep-variant={vid} onClick={() => keepVariant(set.of, vid)}>{t('variants.keep')}</button>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
