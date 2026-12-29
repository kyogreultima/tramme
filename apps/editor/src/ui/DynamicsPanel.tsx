// The dynamics of a sound (plan M4): the compressor with its reduction shown
// live, a noise gate, an expander, a de-esser and a limiter, and the curve of
// the level in against the level out.

import { useEffect, useState } from 'preact/hooks';
import { defaultDynamics, staticCurveDb, type Dynamics } from '@tramme/core';
import { listenReduction } from '@tramme/render';
import { commit, S } from '../state.ts';
import { layerDynamics, setDynamicsOps, stageChanged } from '../dynamics-edit.ts';
import { NumberField, Toggle } from './controls.tsx';
import { m, t } from '../i18n/index.ts';

type Field<K extends keyof Dynamics> = { key: keyof Dynamics[K] & string; label: string; unit?: string; min: number; max: number; step: number; scale?: number };
const STAGES: { [K in keyof Dynamics]: { name: string; fields: Field<K>[] } } = {
  compressor: { name: m('dynamics.compressor'), fields: [
    { key: 'threshold', label: m('dynamics.threshold'), unit: 'dB', min: -60, max: 0, step: 0.5 },
    { key: 'ratio', label: m('dynamics.ratio'), unit: ':1', min: 1, max: 20, step: 0.5 },
    { key: 'attack', label: m('dynamics.attack'), unit: 'ms', min: 0.1, max: 200, step: 1 },
    { key: 'release', label: m('dynamics.release'), unit: 'ms', min: 5, max: 2000, step: 10 },
    { key: 'knee', label: m('dynamics.knee'), unit: 'dB', min: 0, max: 24, step: 1 },
    { key: 'makeup', label: m('dynamics.makeup'), unit: 'dB', min: -12, max: 24, step: 0.5 },
    { key: 'mix', label: m('dynamics.mix'), unit: '%', min: 0, max: 100, step: 5, scale: 100 },
  ] },
  gate: { name: m('dynamics.gate'), fields: [
    { key: 'threshold', label: m('dynamics.threshold'), unit: 'dB', min: -90, max: 0, step: 1 },
    { key: 'range', label: m('dynamics.range'), unit: 'dB', min: 0, max: 90, step: 1 },
    { key: 'attack', label: m('dynamics.attack'), unit: 'ms', min: 0.1, max: 100, step: 0.5 },
    { key: 'release', label: m('dynamics.release'), unit: 'ms', min: 5, max: 2000, step: 10 },
  ] },
  expander: { name: m('dynamics.expander'), fields: [
    { key: 'threshold', label: m('dynamics.threshold'), unit: 'dB', min: -90, max: 0, step: 1 },
    { key: 'ratio', label: m('dynamics.ratio'), unit: ':1', min: 1, max: 8, step: 0.5 },
    { key: 'attack', label: m('dynamics.attack'), unit: 'ms', min: 0.1, max: 100, step: 0.5 },
    { key: 'release', label: m('dynamics.release'), unit: 'ms', min: 5, max: 2000, step: 10 },
  ] },
  deesser: { name: m('dynamics.deesser'), fields: [
    { key: 'frequency', label: m('dynamics.frequency'), unit: 'Hz', min: 2000, max: 14000, step: 100 },
    { key: 'threshold', label: m('dynamics.threshold'), unit: 'dB', min: -60, max: 0, step: 1 },
    { key: 'amount', label: m('dynamics.amount'), unit: 'dB', min: 0, max: 24, step: 1 },
  ] },
  limiter: { name: m('dynamics.limiter'), fields: [
    { key: 'ceiling', label: m('dynamics.ceiling'), unit: 'dB', min: -24, max: 0, step: 0.5 },
    { key: 'release', label: m('dynamics.release'), unit: 'ms', min: 5, max: 1000, step: 5 },
  ] },
};
const ORDER: (keyof Dynamics)[] = ['compressor', 'gate', 'expander', 'deesser', 'limiter'];
const W = 120, LO = -60;

export function DynamicsPanel({ id }: { id: string }) {
  const compId = S.compId.value, layer = S.doc.value.compositions[compId]?.layers[id];
  const [reduction, setReduction] = useState(0);
  // the reduction of this sound as it plays, let go slowly so the eye can follow it
  useEffect(() => {
    let shown = 0, last = performance.now();
    listenReduction((layerId, dB) => {
      if (layerId !== id) return;
      const now = performance.now(), back = ((now - last) / 1000) * 20;
      last = now;
      shown = Math.min(dB, Math.min(0, shown + back));
      setReduction(shown);
    });
    const still = setInterval(() => { if (!S.playing.peek() && shown !== 0) { shown = 0; setReduction(0); } }, 300);
    return () => { listenReduction(null); clearInterval(still); };
  }, [id]);
  if (!layer) return null;
  const d = layerDynamics(layer);
  const write = (next: Dynamics) => commit(t('dynamics.set'), setDynamicsOps(compId, id, layer, next));
  const X = (dB: number) => ((dB - LO) / -LO) * W, Y = (dB: number) => W - ((Math.max(LO, dB) - LO) / -LO) * W;
  const pts: string[] = [];
  for (let i = 0; i <= 60; i++) { const v = LO + i; pts.push(`${X(v).toFixed(1)} ${Y(staticCurveDb(d, v)).toFixed(1)}`); }
  const any = ORDER.some((k) => d[k].on);
  return (
    <div class="dyn" data-dynamics>
      <div class="dyn-top">
        <svg class="dyn-curve" width={W} height={W} viewBox={`0 0 ${W} ${W}`} aria-label={t('dynamics.curve')}>
          <title>{t('dynamics.curve')}</title>
          {[-48, -36, -24, -12].map((v) => <g key={v}><line class="dyn-grid" x1={X(v)} x2={X(v)} y1={0} y2={W} /><line class="dyn-grid" x1={0} x2={W} y1={Y(v)} y2={Y(v)} /></g>)}
          <line class="dyn-unity" x1={0} y1={W} x2={W} y2={0} />
          <path class="dyn-line" data-dynamics-curve d={`M${pts.join(' L')}`} />
        </svg>
        <div class="dyn-meter" title={t('dynamics.reduction')}>
          <span class="dyn-meter-label">{t('dynamics.reduction')}</span>
          <div class="dyn-bar"><div class="dyn-fill" data-reduction={reduction.toFixed(1)} style={{ height: `${Math.min(100, (-reduction / 24) * 100)}%` }} /></div>
          <span class="dyn-meter-value mono">{reduction < -0.05 ? reduction.toFixed(1) : '0.0'} dB</span>
        </div>
      </div>
      {ORDER.map((k) => {
        const st = STAGES[k] as { name: string; fields: Field<typeof k>[] }, stage = d[k] as unknown as Record<string, number | boolean>;
        return (
          <div key={k} class={`dyn-stage${stage.on ? ' on' : ''}`} data-stage={k}>
            <div class="dyn-head"><span>{t(st.name)}</span><Toggle on={!!stage.on} title={t('dynamics.onOff', { name: t(st.name) })} onChange={(v) => write(stageChanged(d, k, { on: v } as never))} /></div>
            {stage.on && <div class="dyn-fields">
              {st.fields.map((f) => (
                <label key={f.key} title={(f.key as string) === 'mix' ? t('dynamics.mixHint') : undefined}>{t(f.label)}
                  <NumberField value={+((stage[f.key] as number) * (f.scale ?? 1)).toFixed(2)} min={f.min} max={f.max} step={f.step} unit={f.unit}
                    onCommit={(v) => write(stageChanged(d, k, { [f.key]: v / (f.scale ?? 1) } as never))} />
                </label>
              ))}
            </div>}
          </div>
        );
      })}
      {any && <button class="btn small" data-dynamics-off onClick={() => write(defaultDynamics())}>{t('dynamics.flat')}</button>}
    </div>
  );
}
