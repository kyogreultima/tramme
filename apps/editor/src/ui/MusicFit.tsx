// The three versions of a music fitted to the film (plan M6), each heard
// before it is chosen: listening lays it as a draft, plays it alone from its
// start, and gives the music back as it was when the dialog closes.

import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { fitMusicPlans, type FitPlan } from '@tramme/core';
import { cancelDraft, commit, draft, S, setTime, toast } from '../state.ts';
import { fitOps, fitTarget, musicSource, planSummary } from '../music-fit.ts';
import { Modal } from './controls.tsx';
import { Icon } from './icons.tsx';
import { t } from '../i18n/index.ts';

const fitOpen = signal<string | null>(null);
export const openMusicFit = (layer: string) => { fitOpen.value = layer; };

export function MusicFitHost() {
  const id = fitOpen.value;
  return id ? <Modal title={t('musicFit.title')} onClose={() => { fitOpen.value = null; }}><MusicFit id={id} /></Modal> : null;
}

function MusicFit({ id }: { id: string }) {
  const [plans, setPlans] = useState<FitPlan[] | null>(null);
  const [error, setError] = useState('');
  const [listening, setListening] = useState<number | null>(null);
  useEffect(() => {
    const ctl = new AbortController();
    (async () => {
      try {
        const doc = S.doc.peek(), { asset, target } = fitTarget(doc, S.compId.peek(), id);
        const urlOf = (a: string) => new URL(doc.assets[a].src, new URL(S.docUrl.peek(), location.href)).href;
        setPlans(fitMusicPlans(await musicSource(doc, asset, urlOf, ctl.signal), target));
      } catch (e) { if (!ctl.signal.aborted) setError(String((e as Error).message ?? e)); }
    })();
    const solo = S.solo.peek();
    return () => { ctl.abort(); S.playing.value = false; cancelDraft(); S.solo.value = solo; };
  }, [id]);
  const compId = S.compId.peek();
  const listen = (i: number) => {
    S.playing.value = false;
    if (listening === i) { cancelDraft(); setListening(null); return; }
    const doc = S.doc.peek(), ops = fitOps(doc, compId, id, plans![i]);
    draft(ops);
    const ids = new Set([id, ...ops.flatMap((o) => (o.op === 'add' && /\/order\/\d+$/.test(o.path) ? [String(o.value)] : []))]);
    S.solo.value = ids;
    setTime(doc.compositions[compId].layers[id].in ?? 0);
    S.playing.value = true;
    setListening(i);
  };
  const choose = (i: number) => {
    S.playing.value = false;
    cancelDraft();
    if (commit(t('musicFit.label'), fitOps(S.doc.peek(), compId, id, plans![i]))) toast(t('musicFit.done', { name: planSummary(plans![i]) }));
    fitOpen.value = null;
  };
  if (error) return <div class="music-fit"><p class="hint">{error}</p></div>;
  if (!plans) return <div class="music-fit"><p class="hint"><Icon name="spinner" /> {t('musicFit.reading')}</p></div>;
  if (!plans.length) return <div class="music-fit"><p class="hint">{t('musicFit.none')}</p></div>;
  return (
    <div class="music-fit" data-music-fit>
      <p class="hint">{t('musicFit.hint')}</p>
      {plans.map((p, i) => (
        <div key={i} class={`music-fit-row${listening === i ? ' on' : ''}`} data-version={i + 1}>
          <span class="music-fit-n">{i + 1}</span>
          <span class="music-fit-what">{planSummary(p)}</span>
          <button class="btn small" data-listen aria-pressed={listening === i} onClick={() => listen(i)}><Icon name={listening === i ? 'stop' : 'play'} size={12} />{listening === i ? t('musicFit.stop') : t('musicFit.listen')}</button>
          <button class="btn small primary" data-choose onClick={() => choose(i)}>{t('musicFit.choose')}</button>
        </div>
      ))}
    </div>
  );
}
