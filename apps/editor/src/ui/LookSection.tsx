// The Look section of the inspector (plan F9.3): each colour look the layer wears, how much of it (0 to
// 100 %, live while dragged, one undo when let go), a button held to see the picture without it, the same
// look on every shot of the film, and taking it off.

import { useEffect } from 'preact/hooks';
import { t, tr } from '../i18n/index.ts';
import { appliedLooks, colourLooks, lookAmountOps, lookEverywhereOps, withoutLookOps } from '../look-stack.ts';
import { cancelDraft, commit, draft, S } from '../state.ts';
import { NumberField } from './controls.tsx';
import { Icon } from './icons.tsx';

/** the looks a layer wears, as the section shows them; nothing when it wears none */
export function lookRows(id: string) {
  const layer = S.doc.value.compositions[S.compId.value]?.layers[id];
  return appliedLooks(layer, colourLooks(S.registry.value));
}

/** how much of a look the layer shows now, read from the document (a field may call back after it changed) */
function amountNow(id: string, name: string): number {
  const layer = S.doc.peek().compositions[S.compId.peek()]?.layers[id];
  return appliedLooks(layer, colourLooks(S.registry.peek())).find((x) => x.name === name)?.amount ?? -1;
}

export function LookRows({ id }: { id: string }) {
  const rows = lookRows(id), looks = colourLooks(S.registry.value);
  // a picture held without its look is given back when the section goes
  useEffect(() => () => { if (S.draft.peek()) cancelDraft(); }, []);
  const doc = () => S.doc.peek(), comp = () => S.compId.peek(), reg = () => S.registry.peek();
  return (
    <>
      {rows.map((r) => {
        const preset = looks.get(r.name)!, name = tr(preset.title ?? preset.name);
        const hold = (on: boolean) => (on ? draft(withoutLookOps(doc(), comp(), id, r.name, looks)) : cancelDraft());
        return (
          <div key={r.name} class="look-row" data-look={r.name}>
            <div class="prop"><span /><span class="plabel static" title={name}>{name}</span><div class="pvalue">
              <NumberField value={Math.round(r.amount * 100)} unit="%" min={0} max={100} step={1}
                onDraft={(v) => draft(lookAmountOps(doc(), comp(), id, r.name, v / 100, reg()))}
                onCommit={(v) => { if (Math.round(v) === Math.round(amountNow(id, r.name) * 100)) { cancelDraft(); return; } commit(t('look.amountSet', { name, amount: Math.round(v) }), lookAmountOps(doc(), comp(), id, r.name, v / 100, reg())); }}
                onCancel={cancelDraft} />
            </div><span /></div>
            <div class="look-actions">
              <button class="btn ghost sm look-compare" title={t('look.compareHint')}
                onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); hold(true); }}
                onPointerUp={() => hold(false)} onPointerCancel={() => hold(false)} onLostPointerCapture={() => hold(false)}
                onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); hold(true); } }} onKeyUp={() => hold(false)} onBlur={() => hold(false)}>
                <Icon name="split" />{t('look.compare')}
              </button>
              <button class="btn ghost sm look-everywhere" onClick={() => commit(t('look.everywhereDone', { name }), lookEverywhereOps(doc(), preset, r.amount, reg()))}>
                <Icon name="layers" />{t('look.everywhere')}
              </button>
              <button class="icon-btn xs look-remove" title={t('look.remove')} aria-label={`${t('look.remove')} · ${name}`} onClick={() => commit(t('look.removed', { name }), withoutLookOps(doc(), comp(), id, r.name, looks))}>
                <Icon name="trash" />
              </button>
            </div>
          </div>
        );
      })}
    </>
  );
}
