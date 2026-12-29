// The sound of an export against the platforms it goes to (plan M10): the
// mix measured as the export makes it (brought to the composition's
// loudness when it has one), each platform's target beside it, and a press
// to aim the composition at one.

import { useState } from 'preact/hooks';
import { loudnessReport, PLATFORM_TARGETS, platformVerdict, pointer, soundMix, type Composition, type LoudnessReport, type PlatformId } from '@tramme/core';
import { mixComposition } from '@tramme/render';
import { commit, S, toast } from '../state.ts';
import { preview } from '../preview.ts';
import { m, t } from '../i18n/index.ts';

const NAME: Record<PlatformId, string> = { youtube: m('loudness.youtube'), tiktok: m('loudness.tiktok'), instagram: m('loudness.instagram'), spotify: m('loudness.spotify'), podcast: m('loudness.podcast'), tv: m('loudness.tv') };

export function LoudnessCheck({ c }: { c: Composition }) {
  const [report, setReport] = useState<LoudnessReport | null>(null);
  const [busy, setBusy] = useState(false);
  const compId = S.compId.peek(), target = soundMix(c).loudness;
  const measure = async () => {
    const r = preview.renderer;
    if (!r) return;
    setBusy(true);
    try {
      const buf = await mixComposition(S.doc.peek(), compId, (id) => r.assets.url(id));
      setReport(buf ? loudnessReport([buf.getChannelData(0), buf.getChannelData(1)], buf.sampleRate) : null);
      if (!buf) toast(t('timeline.noSoundToMeasure'), 'info');
    } catch (e) { toast((e as Error).message, 'error'); } finally { setBusy(false); }
  };
  const aim = (lufs: number) => {
    commit(t('timeline.loudnessTarget'), [{ op: 'add', path: pointer('compositions', compId, 'sound'), value: { ...(c.sound ?? {}), loudness: lufs } }]);
    setReport(null);
  };
  return (
    <div class="loudness-check" data-loudness-check>
      <div class="row"><span class="muted">{t('loudness.title')}</span>
        <button class="btn sm" data-measure-export disabled={busy} onClick={() => void measure()}>{busy ? t('timeline.measuring') : t('loudness.measure')}</button>
      </div>
      {report && Number.isFinite(report.integrated) && <>
        <div class="faint" data-export-loudness>{t('loudness.measured', { lufs: report.integrated.toFixed(1), peak: report.truePeak.toFixed(1) })}{target !== null ? ` · ${t('loudness.aimed', { lufs: target })}` : ''}</div>
        <ul class="loudness-platforms">
          {PLATFORM_TARGETS.map((p) => {
            const v = platformVerdict(report, p);
            return (
              <li key={p.id} class={`loudness-${v.level}`} data-platform={p.id} data-verdict={v.level}>
                <span class="name">{t(NAME[p.id])} <span class="faint">{p.lufs} LUFS</span></span>
                <span class="verdict">{v.level === 'ok' ? t('loudness.ok') : v.level === 'loud' ? t('loudness.loud', { by: v.by }) : t('loudness.quiet', { by: Number.isFinite(v.by) ? -v.by : '∞' })}{v.peak ? ` · ${t('loudness.peaks')}` : ''}</span>
                {v.level !== 'ok' && <button class="btn xs" data-aim={p.id} onClick={() => aim(p.lufs)}>{t('loudness.aim')}</button>}
              </li>
            );
          })}
        </ul>
      </>}
    </div>
  );
}
