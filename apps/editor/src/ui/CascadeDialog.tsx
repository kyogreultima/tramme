// « Décaler en cascade… » (plan L3): the chosen layers' animations started one after another, the gap in frames, the
// order, the curve of the gaps, written as times or laid live; seen at once in the picture while it is set, applied on OK.
// A group alone cascades its children; a text alone, its letters (its text animations).

import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { Evaluator, graphemes, plainText, type Op } from '@tramme/core';
import { cancelDraft, comp, commit, draft, S, toast } from '../state.ts';
import { assetData } from '../preview.ts';
import { t } from '../i18n/index.ts';
import { worldBox } from './geometry.ts';
import { CASCADE_CURVES, CASCADE_ORDERS, cascadeLettersOps, cascadeLiveOps, cascadeOffsets, cascadeOrder, cascadeTimesOps, type CascadeCurve, type CascadeOrder } from '../cascade.ts';
import { Modal, NumberField } from './controls.tsx';

/** the cascade being set, open when true */
export const cascading = signal(false);

const ORDER_NAME = (o: CascadeOrder) => ({ list: t('cascade.list'), leftToRight: t('cascade.leftToRight'), topToBottom: t('cascade.topToBottom'), fromCenter: t('cascade.fromCenter'), random: t('cascade.random') })[o];
const CURVE_NAME = (c: CascadeCurve) => ({ even: t('cascade.even'), speedUp: t('cascade.speedUp'), slowDown: t('cascade.slowDown') })[c];

/** what the cascade acts on: the chosen layers; a group alone, its children; a text alone, its letters */
export function cascadeTargets(): { kind: 'layers'; ids: string[] } | { kind: 'letters'; id: string; letters: number } | null {
  const c = comp.peek(), sel = S.selection.peek().filter((id) => c.layers[id]);
  if (sel.length > 1) return { kind: 'layers', ids: sel };
  const [one] = sel, l = one ? c.layers[one] : undefined;
  if (!l) return null;
  if (l.children?.length && l.children.length > 1) return { kind: 'layers', ids: l.children.filter((id) => c.layers[id]) };
  if (l.type === 'text' && (l.props as { animators?: unknown[] } | undefined)?.animators?.length) {
    const text = plainText((l.props as { text?: unknown }).text);
    return { kind: 'letters', id: one, letters: graphemes(String(text)).filter((g) => g.trim()).length };
  }
  return null;
}

/** the operations of a cascade as it is set */
export function cascadeOps(o: { gapFrames: number; order: CascadeOrder; curve: CascadeCurve; live: boolean; seed: number }): Op[] {
  const target = cascadeTargets(), doc = S.doc.peek(), compId = S.compId.peek(), c = doc.compositions[compId], gap = o.gapFrames / c.fps;
  if (!target) return [];
  if (target.kind === 'letters') return cascadeLettersOps(doc, compId, target.id, o.order, gap, target.letters, o.seed);
  if (o.live) return cascadeLiveOps(doc, compId, target.ids, o.order, gap, { seed: o.seed });
  // where each layer is now, for the orders by place
  const ev = new Evaluator(doc, S.registry.peek(), { data: assetData }), now = S.time.peek();
  const items = target.ids.map((id) => { const b = worldBox((x) => ev.layerAt(x, now, compId), c, id, now); return { id, at: (b ? [b.x + b.w / 2, b.y + b.h / 2] : [0, 0]) as [number, number] }; });
  const order = cascadeOrder(items, o.order, { seed: o.seed, center: [c.width / 2, c.height / 2] });
  return cascadeTimesOps(doc, compId, order, cascadeOffsets(order.length, gap, o.curve));
}

export function CascadeDialog() {
  if (!cascading.value) return null;
  return <CascadeForm />;
}

function CascadeForm() {
  const [gapFrames, setGap] = useState(3), [order, setOrder] = useState<CascadeOrder>('list'), [curve, setCurve] = useState<CascadeCurve>('even');
  const [live, setLive] = useState(false), [seed, setSeed] = useState(1);
  const target = cascadeTargets();
  const opts = { gapFrames, order, curve, live, seed };
  // seen at once: the cascade drafted in the picture while it is set
  useEffect(() => { const ops = cascadeOps(opts); if (ops.length) draft(ops); else cancelDraft(); }, [gapFrames, order, curve, live, seed]);
  const close = () => { cancelDraft(); cascading.value = false; };
  const apply = () => {
    const ops = cascadeOps(opts);
    cancelDraft();
    cascading.value = false;
    if (ops.length) commit(t('cascade.title'), ops); else toast(t('cascade.nothing'), 'info');
  };
  return (
    <Modal title={t('cascade.title')} onClose={close}>
      <div class="modal-body cascade-form">
        {!target && <p class="muted">{t('cascade.chooseLayers')}</p>}
        {target?.kind === 'letters' && <p class="muted">{t('cascade.letters', { n: target.letters })}</p>}
        <label class="field-row"><span>{t('cascade.gap')}</span><NumberField value={gapFrames} step={1} min={0} max={120} unitName={t('cascade.frames')} onCommit={(v) => setGap(Math.round(v))} /></label>
        <label class="field-row"><span>{t('cascade.order')}</span>
          <select class="select" data-field="order" value={order} onChange={(e) => setOrder((e.target as HTMLSelectElement).value as CascadeOrder)}>{CASCADE_ORDERS.filter((o) => target?.kind !== 'letters' || o !== 'leftToRight' && o !== 'topToBottom').map((o) => <option key={o} value={o}>{ORDER_NAME(o)}</option>)}</select>
        </label>
        {order === 'random' && <label class="field-row"><span>{t('cascade.seed')}</span><NumberField value={seed} step={1} min={1} onCommit={(v) => setSeed(Math.max(1, Math.round(v)))} /></label>}
        {target?.kind === 'layers' && <>
          <label class="field-row"><span>{t('cascade.curve')}</span>
            <select class="select" data-field="curve" value={curve} disabled={live} onChange={(e) => setCurve((e.target as HTMLSelectElement).value as CascadeCurve)}>{CASCADE_CURVES.map((c) => <option key={c} value={c}>{CURVE_NAME(c)}</option>)}</select>
          </label>
          <label class="check-row"><input type="checkbox" data-field="live" checked={live} onChange={(e) => setLive((e.target as HTMLInputElement).checked)} /><span>{t('cascade.live')}</span></label>
          <p class="faint">{live ? t('cascade.liveHint') : t('cascade.timesHint')}</p>
        </>}
        <div class="modal-foot">
          <button class="btn ghost" onClick={close}>{t('common.cancel')}</button>
          <button class="btn primary" disabled={!target} onClick={apply}>{t('cascade.apply')}</button>
        </div>
      </div>
    </Modal>
  );
}
