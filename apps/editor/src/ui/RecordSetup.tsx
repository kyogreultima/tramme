// Before a voice-over (plan M11): the microphone to record with and its
// level heard live, the browser's noise reduction, the film played a little
// before the take (to start again from where it stopped), the script shown
// with the shots. And during the take, the sentence to say now and the next.

import { useEffect, useState } from 'preact/hooks';
import { m, t } from '../i18n/index.ts';
import { prefs, setPrefs } from '../settings.ts';
import { comp, commit, S } from '../state.ts';
import { staticValue } from '@tramme/core';
import { preview } from '../preview.ts';
import { Icon } from './icons.tsx';
import { useListen } from './listen.ts';
import { sentencesOf } from '../takes.ts';
import { cueAt, scriptCues, shotStarts, takesOf, useTakeOps } from '../voiceover.ts';
import { micConstraints, recording } from '../voiceover-run.ts';
import { Select, Seg, Toggle } from './controls.tsx';

const PRE_ROLLS: [string, string][] = [['0', m('recordSetup.countIn')], ['1', '1 s'], ['2', '2 s'], ['3', '3 s'], ['5', '5 s']];

/** the microphones the browser can record from: their names once a recording was allowed */
async function microphones(): Promise<{ id: string; name: string }[]> {
  const all = await navigator.mediaDevices?.enumerateDevices?.().catch(() => [] as MediaDeviceInfo[]) ?? [];
  return all.filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default').map((d, i) => ({ id: d.deviceId, name: d.label || t('recordSetup.microphoneN', { n: i + 1 }) }));
}

export function RecordSetup() {
  const p = prefs.value;
  const [mics, setMics] = useState<{ id: string; name: string }[]>([]);
  const [level, setLevel] = useState(-90);
  const [denied, setDenied] = useState(false);
  // the chosen microphone listened to while the panel is open: its loudest moment of the last tenth of a second
  useEffect(() => {
    let live = true, stream: MediaStream | null = null, ctx: AudioContext | null = null, frame = 0;
    void (async () => {
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints() }); } catch { if (live) setDenied(true); return; }
      if (!live) { stream.getTracks().forEach((x) => x.stop()); return; }
      setDenied(false);
      setMics(await microphones());
      ctx = new AudioContext();
      const an = ctx.createAnalyser(), buf = new Float32Array(2048);
      an.fftSize = 2048;
      ctx.createMediaStreamSource(stream).connect(an);
      const tick = () => { an.getFloatTimeDomainData(buf); let peak = 0; for (const v of buf) peak = Math.max(peak, Math.abs(v)); setLevel(peak > 0 ? Math.max(-90, 20 * Math.log10(peak)) : -90); frame = requestAnimationFrame(tick); };
      tick();
    })();
    return () => { live = false; cancelAnimationFrame(frame); stream?.getTracks().forEach((x) => x.stop()); void ctx?.close(); };
  }, [p.micId, p.micNoiseSuppression]);
  const pct = Math.max(0, Math.min(100, ((level + 60) / 60) * 100));
  const hint = level > -3 ? t('recordSetup.tooLoud') : level < -45 ? t('recordSetup.tooQuiet') : t('recordSetup.good');
  return (
    <div class="record-setup" data-record-setup>
      <div class="row"><span class="faint">{t('recordSetup.microphone')}</span>
        <Select value={p.micId} options={[['', t('recordSetup.systemMicrophone')], ...mics.map((x) => [x.id, x.name] as [string, string])]} onChange={(v) => setPrefs({ micId: v })} title={t('recordSetup.microphone')} />
      </div>
      <div class="row"><span class="faint">{t('recordSetup.inputLevel')}</span>
        <span class="input-meter" data-input-level={level.toFixed(1)} title={`${level.toFixed(1)} dBFS`}><span class={level > -3 ? 'hot' : ''} style={{ width: `${pct}%` }} /></span>
      </div>
      <div class="faint small" data-level-hint>{denied ? t('recordSetup.denied') : hint}</div>
      <label class="row"><span>{t('recordSetup.noiseSuppression')}</span><Toggle on={p.micNoiseSuppression} onChange={(v) => setPrefs({ micNoiseSuppression: v })} title={t('recordSetup.noiseSuppressionHint')} /></label>
      <div class="row"><span class="faint" title={t('recordSetup.preRollHint')}>{t('recordSetup.preRoll')}</span>
        <Seg size="sm" value={String(p.preRoll)} options={PRE_ROLLS.map(([v, l]) => [v, v === '0' ? t(l) : l] as [string, string])} onChange={(v) => setPrefs({ preRoll: Number(v) })} />
      </div>
      <label class="row"><span>{t('recordSetup.showScript')}</span><Toggle on={p.voiceScript} onChange={(v) => setPrefs({ voiceScript: v })} /></label>
      <div class="faint small">{t('recordSetup.headphones')}</div>
    </div>
  );
}

/** the script while a voice-over records: the sentence to say now, the next one under it, changing with the shots */
export function RecordScript() {
  const rec = recording.value, script = String(S.doc.value.meta.script ?? '');
  if (!rec || rec.stage === 'save' || !prefs.value.voiceScript || !script.trim()) return null;
  const c = comp.value, cues = scriptCues(sentencesOf(script), shotStarts(c), rec.at ?? 0, c.duration);
  const { now, next } = cueAt(cues, S.time.value);
  return (
    <div class="record-script" data-record-script aria-live="polite">
      <div class="now">{now ?? next}</div>
      {now && next && <div class="next faint">{next}</div>}
    </div>
  );
}

/** the other takes of a voice clip's passage in the inspector: each heard, one press to use it in its place */
export function VoiceTakes({ id }: { id: string }) {
  const compId = S.compId.value, doc = S.doc.value, layer = doc.compositions[compId]?.layers[id], takes = takesOf(layer);
  const { playing, play } = useListen();
  if (!layer || !takes.length) return null;
  const nameOf = (asset: string) => doc.assets[asset]?.name ?? asset;
  return (
    <div class="voice-takes" data-voice-takes>
      <div class="row"><span class="faint">{t('recordSetup.thisTake')}</span><span data-take-now>{nameOf(String(staticValue(layer.props?.audio)))}</span></div>
      {takes.map((x) => (
        <div class="row" key={x.asset} data-take={x.asset}>
          <button class="icon-btn sm" title={t('recordSetup.hearTake')} aria-label={t('recordSetup.hearTake')} onClick={() => { const r = preview.renderer; if (r) play(x.asset, r.assets.url(x.asset)); }}><Icon name={playing === x.asset ? 'stop' : 'play'} size={12} /></button>
          <span class="grow">{nameOf(x.asset)}</span><span class="faint mono">{x.duration.toFixed(1)} s</span>
          <button class="btn small" data-use-take onClick={() => { const ops = useTakeOps(S.doc.peek(), compId, id, x.asset); if (ops.length) commit(t('recordSetup.useTake'), ops); }}>{t('recordSetup.use')}</button>
        </div>
      ))}
    </div>
  );
}
