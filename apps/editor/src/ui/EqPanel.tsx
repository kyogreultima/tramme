// The graphic equaliser of a sound (plan M3): the curve of its six bands over
// the live spectrum of what plays, each band dragged on the curve (the wheel
// narrows or widens a bell), its numbers under it, a band heard alone, and
// presets.

import { useEffect, useRef, useState } from 'preact/hooks';
import { activeBands, bandResponseDb, EQ_MAX_GAIN, EQ_MIN_GAIN, EQ_PRESETS, eqResponseDb, freqToX, presetBands, xToFreq, type EqBand, type EqPreset } from '@tramme/core';
import { cancelDraft, commit, draft, S } from '../state.ts';
import { bandChanged, flatOps, layerBands, listenOps, setBandsOps } from '../eq-edit.ts';
import { preview } from '../preview.ts';
import { NumberField, Select, Toggle } from './controls.tsx';
import { Icon } from './icons.tsx';
import { m, t } from '../i18n/index.ts';

const H = 150, TOP = 14, BOTTOM = 26;
const BAND_NAME = { highpass: m('eq.highpass'), lowshelf: m('eq.lowshelf'), bell: m('eq.bell'), highshelf: m('eq.highshelf'), lowpass: m('eq.lowpass') };
const PRESET_NAME: Record<EqPreset, string> = { clearVoice: m('eq.clearVoice'), warmVoice: m('eq.warmVoice'), noRumble: m('eq.noRumble'), roomForVoice: m('eq.roomForVoice') };
const GRID = [50, 100, 200, 500, 1000, 2000, 5000, 10000];
const hz = (f: number) => (f >= 1000 ? `${+(f / 1000).toFixed(f >= 10000 ? 0 : 1)}k` : `${Math.round(f)}`);

export function EqPanel({ id }: { id: string }) {
  const compId = S.compId.value, layer = S.doc.value.compositions[compId]?.layers[id];
  const [sel, setSel] = useState(2);
  const [listening, setListening] = useState<number | null>(null);
  const [width, setWidth] = useState(280);
  const box = useRef<HTMLDivElement>(null), spec = useRef<SVGPathElement>(null);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(200, e.contentRect.width)));
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  // the spectrum of what plays, read each frame while the film plays
  useEffect(() => {
    let frame = 0;
    const bins = new Float32Array(2048);
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const el = spec.current;
      if (!el) return;
      const rate = S.playing.peek() ? preview.spectrum(bins) : 0;
      if (!rate) { el.setAttribute('d', ''); return; }
      const n = bins.length, pts: string[] = [];
      for (let x = 0; x <= width; x += 3) {
        const f = xToFreq(x / width), i = Math.min(n - 1, Math.round((f / (rate / 2)) * n));
        const level = Math.max(0, Math.min(1, (bins[i] + 100) / 80));
        pts.push(`${x} ${(H - BOTTOM - level * (H - BOTTOM - TOP)).toFixed(1)}`);
      }
      el.setAttribute('d', `M0 ${H - BOTTOM} L${pts.join(' L')} L${width} ${H - BOTTOM} Z`);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [width]);
  const listeningRef = useRef<number | null>(null);
  listeningRef.current = listening;
  const soloBefore = useRef<Set<string> | null>(null);
  // a band heard alone is given back when the panel goes
  useEffect(() => () => {
    if (listeningRef.current === null) return;
    cancelDraft();
    if (soloBefore.current) S.solo.value = soloBefore.current;
  }, []);
  if (!layer) return null;

  const bands = layerBands(layer);
  const X = (f: number) => freqToX(f) * width;
  const Y = (dB: number) => TOP + ((EQ_MAX_GAIN - dB) / (EQ_MAX_GAIN - EQ_MIN_GAIN)) * (H - TOP - BOTTOM);
  const dbAt = (y: number) => EQ_MAX_GAIN - ((y - TOP) / (H - TOP - BOTTOM)) * (EQ_MAX_GAIN - EQ_MIN_GAIN);
  const curve = () => {
    const pts: string[] = [];
    for (let x = 0; x <= width; x += 2) pts.push(`${x} ${Y(Math.max(EQ_MIN_GAIN, Math.min(EQ_MAX_GAIN, eqResponseDb(bands, xToFreq(x / width))))).toFixed(1)}`);
    return `M${pts.join(' L')}`;
  };
  const write = (next: EqBand[], label: string) => { const ops = setBandsOps(compId, id, layer, next); commit(label, ops); };
  const stopListening = () => {
    cancelDraft();
    if (soloBefore.current) { S.solo.value = soloBefore.current; soloBefore.current = null; }
    setListening(null);
  };
  const listen = (i: number) => {
    if (listening === i) { stopListening(); return; }
    if (listening !== null) cancelDraft();
    if (!soloBefore.current) soloBefore.current = S.solo.peek();
    S.solo.value = new Set([id]);
    draft(listenOps(compId, id, layer, bands[i]));
    setListening(i);
  };
  const drag = (i: number) => (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    if (listening !== null) stopListening();
    setSel(i);
    const svg = (e.currentTarget as SVGElement).ownerSVGElement!, r = svg.getBoundingClientRect();
    const pass = bands[i].type === 'highpass' || bands[i].type === 'lowpass';
    let ops: ReturnType<typeof setBandsOps> = [];
    const move = (ev: PointerEvent) => {
      const x = (ev.clientX - r.left) / r.width, y = ((ev.clientY - r.top) / r.height) * H;
      const next = bandChanged(bands, i, { frequency: xToFreq(x), ...(pass ? {} : { gain: Math.round(dbAt(y) * 2) / 2 }), on: true });
      ops = setBandsOps(compId, id, layer, next);
      draft(ops);
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      if (ops.length) commit(t('eq.moveBand'), ops); else cancelDraft();
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };
  const wheel = (i: number) => (e: WheelEvent) => {
    e.preventDefault();
    write(bandChanged(bands, i, { q: +(bands[i].q * (e.deltaY < 0 ? 1.15 : 1 / 1.15)).toFixed(3) }), t('eq.width'));
  };
  const b = bands[sel] ?? bands[0], pass = b.type === 'highpass' || b.type === 'lowpass';
  const changed = activeBands(bands).length > 0;
  return (
    <div class="eq" ref={box} data-eq>
      <svg class="eq-graph" width={width} height={H} viewBox={`0 0 ${width} ${H}`}>
        {GRID.map((f) => <g key={f}><line class="eq-grid" x1={X(f)} x2={X(f)} y1={TOP} y2={H - BOTTOM} /><text class="eq-label" x={X(f)} y={H - 10} text-anchor="middle">{hz(f)}</text></g>)}
        {[12, 6, 0, -6, -12, -18].map((dB) => <g key={dB}><line class={`eq-grid${dB === 0 ? ' zero' : ''}`} x1={0} x2={width} y1={Y(dB)} y2={Y(dB)} /><text class="eq-label" x={3} y={Y(dB) - 2}>{dB > 0 ? `+${dB}` : dB}</text></g>)}
        <path ref={spec} class="eq-spectrum" d="" />
        <path class="eq-band-curve" d={(() => { const pts: string[] = []; for (let x = 0; x <= width; x += 3) pts.push(`${x} ${Y(Math.max(EQ_MIN_GAIN, Math.min(EQ_MAX_GAIN, bandResponseDb(b, xToFreq(x / width))))).toFixed(1)}`); return `M${pts.join(' L')}`; })()} />
        <path class="eq-curve" data-eq-curve d={curve()} />
        {bands.map((band, i) => {
          const y = band.type === 'highpass' || band.type === 'lowpass' ? Y(0) : Y(band.gain);
          return (
            <g key={i} class={`eq-dot${i === sel ? ' sel' : ''}${band.on ? '' : ' off'}`} data-band={i} transform={`translate(${X(band.frequency)} ${y})`}
              onPointerDown={drag(i) as never} onWheel={wheel(i) as never} onDblClick={() => write(bandChanged(bands, i, { on: !band.on }), t('eq.onOff'))}>
              <circle r={9} /><text text-anchor="middle" dy="3.5">{i + 1}</text>
            </g>
          );
        })}
      </svg>
      <div class="eq-tabs" role="tablist">
        {bands.map((band, i) => <button key={i} role="tab" aria-selected={i === sel} class={`eq-tab${i === sel ? ' on' : ''}${band.on ? '' : ' off'}`} onClick={() => setSel(i)} title={t(BAND_NAME[band.type])}>{i + 1}</button>)}
      </div>
      <div class="eq-band" data-eq-band={sel}>
        <div class="eq-row"><span class="eq-name">{t(BAND_NAME[b.type])}</span>
          <Toggle on={b.on} title={t('eq.onOff')} onChange={(v) => write(bandChanged(bands, sel, { on: v }), t('eq.onOff'))} />
          <button class={`btn small eq-listen${listening === sel ? ' on' : ''}`} aria-pressed={listening === sel} data-listen title={t('eq.listenHint')} onClick={() => listen(sel)}><Icon name="audio" size={12} />{t('eq.listen')}</button>
        </div>
        <div class="eq-row">
          <label>{t('eq.frequency')}<NumberField value={Math.round(b.frequency)} min={20} max={20000} step={10} unit="Hz" onCommit={(v) => write(bandChanged(bands, sel, { frequency: v, on: true }), t('eq.moveBand'))} /></label>
          {!pass && <label>{t('eq.gain')}<NumberField value={b.gain} min={EQ_MIN_GAIN} max={EQ_MAX_GAIN} step={0.5} unit="dB" onCommit={(v) => write(bandChanged(bands, sel, { gain: v, on: true }), t('eq.moveBand'))} /></label>}
          {(b.type === 'bell' || pass) && <label>{t('eq.q')}<NumberField value={b.q} min={0.1} max={18} step={0.1} onCommit={(v) => write(bandChanged(bands, sel, { q: v }), t('eq.width'))} /></label>}
        </div>
      </div>
      <div class="eq-row">
        <Select value="" title={t('eq.presets')} options={[['', t('eq.presets')], ...EQ_PRESETS.map((p) => [p, t(PRESET_NAME[p])] as [string, string])]}
          onChange={(v) => v && write(presetBands(v as EqPreset), t('eq.preset', { name: t(PRESET_NAME[v as EqPreset]) }))} />
        <button class="btn small" data-eq-flat disabled={!changed} onClick={() => commit(t('eq.flat'), flatOps(compId, id, layer))}>{t('eq.flat')}</button>
      </div>
    </div>
  );
}
