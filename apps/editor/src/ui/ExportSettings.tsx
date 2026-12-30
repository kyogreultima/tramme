// The quality, size and rate of an export (plan D3): a simple setting (the
// quality and the size, with the weight and the length they make), and an
// advanced part (the codec, a bitrate or a weight not to pass, the rate, the
// sound's bitrate, the key frames, and the 10 bits the caller puts there).

import { LoudnessCheck } from './LoudnessCheck.tsx';
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { type Composition, EXPORT_LEVELS, rateLabel } from '@tramme/core';
import { CODEC_CHOICES, keepsAlpha, estimateOf, exportOptionsOf, exportSettings, FPS_CHOICES, saveExportSettings, SIZE_CHOICES, type ExportSettings as Settings, type RateBy } from '../export-settings.ts';
import { encodableAudio, encodableVideo } from '../encoders.ts';
import { fmtSeconds } from '../model.ts';
import { S, transparentView } from '../state.ts';
import { animatedSvgProblem, hasCaptions, lottiePictureEstimate, type AnimatedSvgProblem } from '@tramme/interop';
import { animatedSupported, type AnimatedType } from '../webexport.ts';
import { m, t } from '../i18n/index.ts';
import type { WebFormat } from '../formats.ts';
import { NumberField, Seg, Select, Toggle } from './controls.tsx';

const LEVEL_TEXT = { light: m('export.level.light'), normal: m('export.level.normal'), high: m('export.level.high'), max: m('export.level.max') };
const ANIMATED_LABEL: Record<AnimatedType, string> = { webp: 'WebP', avif: 'AVIF', apng: 'APNG', sprites: 'Sprites' };
const ANIMATED_HINT: Record<AnimatedType, string> = { webp: m('export.animatedTypeHint.webp'), avif: m('export.animatedTypeHint.avif'), apng: m('export.animatedTypeHint.apng'), sprites: m('export.animatedTypeHint.sprites') };
const SUBTITLE_HINT = { srt: m('export.subtitleHint.srt'), vtt: m('export.subtitleHint.vtt'), ass: m('export.subtitleHint.ass'), txt: m('export.subtitleHint.txt') };
const mb = (bytes: number) => t('topbar.nMb', { n: bytes >= 1e7 ? Math.round(bytes / 1e6) : (bytes / 1e6).toFixed(1) });

export function ExportSettings({ c, format, projectId, target, seconds, sound, filmed, onFormat, at, disabled, children }: {
  c: Composition; format: WebFormat; projectId: string; target: { scale: number; fps: number } | null; seconds: number; sound: boolean;
  /** the film holds footage from a camera: a GIF is the wrong choice for it (plan D5) */
  filmed?: boolean; onFormat?: (f: WebFormat) => void;
  /** the time of the picture shown (Image) */
  at?: number; disabled: boolean; children?: ComponentChildren;
}) {
  const s = exportSettings.value;
  const set = (p: Partial<Settings>) => saveExportSettings(projectId, { ...exportSettings.peek(), ...p });
  const bitrated = format === 'mp4' || format === 'webm';
  const o = exportOptionsOf(s, c, target, format), fps = o.fps ?? c.fps;
  const estimate = estimateOf(format, o, fps, seconds, sound);
  // the codecs this browser encodes in this container at this size
  const [codecs, setCodecs] = useState<typeof CODEC_CHOICES>([]);
  useEffect(() => {
    if (!bitrated || typeof VideoEncoder === 'undefined') { setCodecs([]); return; }
    let live = true;
    const offered = CODEC_CHOICES.filter((x) => x.containers.includes(format));
    Promise.all(offered.map((x) => encodableVideo([x.codec], { width: o.width, height: o.height }).catch(() => null)))
      .then((found) => { if (live) setCodecs(offered.filter((_, i) => found[i])); });
    return () => { live = false; };
  }, [format, o.width, o.height]);
  // M4A (AAC) and MP3 where this browser writes them (Chromium alone writes no AAC; few write MP3)
  const [m4a, setM4a] = useState(false), [mp3, setMp3] = useState(false);
  useEffect(() => {
    if (format !== 'wav' || typeof AudioEncoder === 'undefined') return;
    let live = true;
    const cfg = { numberOfChannels: 2, sampleRate: 48000 };
    encodableAudio('aac', cfg).then((ok) => { if (live) setM4a(ok); }, () => {});
    encodableAudio('mp3', cfg).then((ok) => { if (live) setMp3(ok); }, () => {});
    return () => { live = false; };
  }, [format]);
  // the animated pictures this browser writes at this size (AVIF needs an AV1 encoder, WebP a canvas that writes it)
  const [kinds, setKinds] = useState<AnimatedType[]>(['apng', 'sprites']);
  useEffect(() => {
    if (format !== 'animated') return;
    let live = true;
    const all: AnimatedType[] = ['webp', 'avif', 'apng', 'sprites'];
    Promise.all(all.map((k) => animatedSupported(k, o.width, o.height).catch(() => false))).then((ok) => { if (live) setKinds(all.filter((_, i) => ok[i])); });
    return () => { live = false; };
  }, [format, o.width, o.height]);
  const kind: AnimatedType = s.animatedType && kinds.includes(s.animatedType) ? s.animatedType : kinds[0] ?? 'apng';
  // a transparent background (plan D15): the preview shows it (a checkerboard behind) while the panel is open
  const alpha = keepsAlpha(format, s), pictured = format !== 'wav' && format !== 'lottie' && format !== 'svg';
  const clear = pictured && (!!s.transparent || !c.background);
  useEffect(() => {
    transparentView.value = pictured && alpha && !!s.transparent && !!c.background;
    return () => { transparentView.value = false; };
  }, [pictured, alpha, s.transparent, c.background]);
  // SVG and Lottie (plan D16): whether the film is simple enough to be an animated SVG, and what a Lottie file takes as pictures
  const [problem, setProblem] = useState<AnimatedSvgProblem | null>(null);
  useEffect(() => {
    if (format !== 'svg' || !s.svgAnimated) { setProblem(null); return; }
    const id = setTimeout(() => { try { setProblem(animatedSvgProblem(S.doc.peek(), S.registry.peek(), { compId: S.compId.peek(), rate: 10 })); } catch { setProblem(null); } }, 0);
    return () => clearTimeout(id);
  }, [format, s.svgAnimated, S.doc.value, S.compId.value]);
  // captions to send apart (plan D17): a film, a picture sequence or the sound of a composition with captions
  const captioned = ['mp4', 'webm', 'gif', 'animated', 'png', 'wav'].includes(format) && hasCaptions(S.doc.value, S.compId.value);
  const pictures = format === 'lottie' ? lottiePictureEstimate(S.doc.value, S.registry.value, { compId: S.compId.value }) : [];
  const picturesBytes = pictures.reduce((n, p) => n + p.bytes, 0);
  const sizeLabel = (v: string) => (v === 'own' ? t('export.size.own', { size: `${Math.round(c.width * (target?.scale ?? 1))}×${Math.round(c.height * (target?.scale ?? 1))}` }) : v.endsWith('p') ? (v === '2160p' ? '4K · 2160p' : v) : v);
  return (
    <div class="export-settings">
      {bitrated && <div class="row"><span class="muted">{t('export.quality')}</span>
        <Seg size="sm" value={s.rateBy === 'quality' ? s.level : ''} options={EXPORT_LEVELS.map((l) => [l, t(LEVEL_TEXT[l])] as [string, string])} onChange={(v) => set({ level: v as Settings['level'], rateBy: 'quality' })} ariaLabel={t('export.quality')} />
      </div>}
      {format !== 'wav' && format !== 'lottie' && format !== 'svg' && <div class="row"><span class="muted">{t('export.size')}</span>
        <Select value={s.size} options={SIZE_CHOICES.map((v) => [v, sizeLabel(v)] as [string, string])} onChange={(v) => set({ size: v })} title={t('export.size')} />
      </div>}
      {pictured && c.background && <label class="row"><span class="muted">{t('export.transparent')}</span><Toggle on={!!s.transparent} onChange={(v) => set({ transparent: v || undefined })} /></label>}
      {clear && !alpha && <div class="export-trim"><span>{format === 'image' ? t('export.noAlphaJpeg') : t('export.noAlpha', { format: format.toUpperCase() })}</span>{onFormat && format !== 'image' && <button class="btn sm" disabled={disabled} onClick={() => onFormat('webm')}>{t('export.useWebm')}</button>}</div>}
      {clear && alpha && pictured && <div class="faint export-estimate">{c.background ? t('export.transparentShown') : t('export.transparentKept')}</div>}
      {format === 'svg' && <>
        <label class="row"><span class="muted">{t('export.svgAnimated')}</span><Toggle on={!!s.svgAnimated} onChange={(v) => set({ svgAnimated: v || undefined })} /></label>
        {s.svgAnimated && !problem && <div class="faint export-estimate">{t('export.svgAnimatedHint')}</div>}
        {s.svgAnimated && problem && <div class="export-trim"><span>{problem.kind === 'code' ? t('export.svgNotSimpleCode', { layer: problem.layer }) : t('export.svgNotSimpleContent', { layer: problem.layer })}</span><button class="btn sm" disabled={disabled} onClick={() => set({ svgAnimated: undefined })}>{t('export.svgStill')}</button></div>}
        <label class="row"><span class="muted">{t('export.svgOutline')}</span><Toggle on={!!s.svgOutline} onChange={(v) => set({ svgOutline: v || undefined })} /></label>
        {s.svgOutline && <div class="faint export-estimate">{t('export.svgOutlineHint')}</div>}
      </>}
      {captioned && <>
        <div class="row"><span class="muted">{t('export.subtitles')}</span>
          <Seg size="sm" value={s.subtitles ?? 'burned'} options={[['burned', t('export.subtitlesBurned')], ['separate', t('export.subtitlesSeparate')], ['both', t('export.subtitlesBoth')]]} onChange={(v) => set({ subtitles: v === 'burned' ? undefined : v as Settings['subtitles'] })} ariaLabel={t('export.subtitles')} />
        </div>
        {s.subtitles && <div class="row"><span class="muted">{t('export.subtitleFile')}</span>
          <Seg size="sm" value={s.subtitleFormat ?? 'srt'} options={[['srt', 'SRT'], ['vtt', 'VTT'], ['ass', 'ASS'], ['txt', 'TXT']]} onChange={(v) => set({ subtitleFormat: v === 'srt' ? undefined : v as Settings['subtitleFormat'] })} ariaLabel={t('export.subtitleFile')} />
        </div>}
        {s.subtitles && <div class="faint export-estimate">{t(SUBTITLE_HINT[s.subtitleFormat ?? 'srt'])}{format === 'mp4' || format === 'webm' ? ` ${t('export.subtitleTrackHint', { format: format.toUpperCase() })}` : ''}</div>}
      </>}
      {format === 'lottie' && pictures.length > 0 && <div class="faint export-estimate">{t('export.lottiePictures', { n: pictures.length, names: pictures.slice(0, 3).map((p) => p.name).join(', ') + (pictures.length > 3 ? '…' : ''), weight: mb(picturesBytes) })}</div>}
      {format === 'wav' && <>
        <div class="row"><span class="muted">{t('export.soundKind')}</span>
          <Seg size="sm" value={s.soundContainer ?? 'wav'} options={[['wav', 'WAV'], ...(m4a ? [['m4a', 'M4A'] as [string, string]] : []), ...(mp3 ? [['mp3', 'MP3'] as [string, string]] : [])]} onChange={(v) => set({ soundContainer: v === 'wav' ? undefined : v as Settings['soundContainer'] })} ariaLabel={t('export.soundKind')} />
        </div>
        {(s.soundContainer ?? 'wav') === 'wav' && <div class="row"><span class="muted">{t('export.soundBits')}</span>
          <Seg size="sm" value={String(s.soundBits ?? 16)} options={[['16', t('export.bitsN', { n: 16 })], ['24', t('export.bitsN', { n: 24 })], ['32', t('export.bitsFloat')]]} onChange={(v) => set({ soundBits: Number(v) === 16 ? undefined : Number(v) as 24 | 32 })} ariaLabel={t('export.soundBits')} />
        </div>}
        <div class="row"><span class="muted">{t('export.soundRate')}</span>
          <Seg size="sm" value={String(s.soundRate ?? 48000)} options={[['48000', '48 kHz'], ['44100', '44.1 kHz']]} onChange={(v) => set({ soundRate: Number(v) === 44100 ? 44100 : undefined })} ariaLabel={t('export.soundRate')} />
        </div>
        <label class="row"><span class="muted">{t('export.stems')}</span><Toggle on={!!s.stems} onChange={(v) => set({ stems: v || undefined })} /></label>
        {s.stems && <div class="faint export-estimate">{t('export.stemsHint')}</div>}
        <div class="row"><span class="muted">{t('export.syncMarks')}</span>
          <Seg size="sm" value={s.syncMarks ?? 'none'} options={[['none', t('export.syncNone')], ['pop', t('export.syncPop')], ['markers', t('export.syncMarkers')]]} onChange={(v) => set({ syncMarks: v === 'none' ? undefined : v as Settings['syncMarks'] })} ariaLabel={t('export.syncMarks')} />
        </div>
        {s.syncMarks && <div class="faint export-estimate">{s.syncMarks === 'pop' ? t('export.syncPopHint') : t('export.syncMarkersHint')}</div>}
        {!mp3 && m4a && <div class="faint export-estimate">{t('export.noMp3')}</div>}
      </>}
      {format === 'image' && <>
        <div class="row"><span class="muted">{t('export.sheet')}</span>
          <Select value={String(s.sheet ?? 0)} options={[['0', t('export.sheetOff')], ...[6, 9, 12, 16, 24].map((n) => [String(n), t('export.sheetN', { n })] as [string, string])]} onChange={(v) => set({ sheet: Number(v) || undefined })} title={t('export.sheet')} />
        </div>
        <div class="row"><span class="muted">{t('export.imageType')}</span>
          <Seg size="sm" value={s.imageType ?? 'png'} options={c.cover && !s.sheet ? [['png', 'PNG'], ['jpeg', 'JPEG']] : [['png', 'PNG'], ['jpeg', 'JPEG'], ['webp', 'WebP'], ['avif', 'AVIF']]} onChange={(v) => set({ imageType: v === 'png' ? undefined : v as Settings['imageType'] })} ariaLabel={t('export.imageType')} />
        </div>
        {!s.sheet && <div class="row"><span class="muted">{t('export.imageScale')}</span>
          <Seg size="sm" value={String(s.imageScale ?? 1)} options={[['1', '×1'], ['2', '×2'], ['3', '×3']]} onChange={(v) => set({ imageScale: Number(v) === 1 ? undefined : Number(v) })} ariaLabel={t('export.imageScale')} />
        </div>}
        {(s.imageType ?? 'png') !== 'png' && <div class="row"><span class="muted">{t('export.imageQuality')}</span>
          <NumberField value={Math.round((s.imageQuality ?? 0.92) * 100)} step={1} min={30} max={100} unit="%" disabled={disabled} onCommit={(v) => set({ imageQuality: Math.round(v) / 100 })} />
        </div>}
        {c.cover && !s.sheet && <div class="faint export-estimate" data-cover-export>{t('export.coverNote', { mb: 2 })}</div>}
        <div class="faint export-estimate">{s.sheet ? `${t('export.sheetN', { n: s.sheet })}` : `${t('export.imageAt', { time: fmtSeconds(at ?? 0) })} · ${o.width}×${o.height}`}</div>
      </>}
      {format === 'animated' && <>
        <div class="row"><span class="muted">{t('export.animatedType')}</span>
          <Seg size="sm" value={kind} options={kinds.map((k) => [k, ANIMATED_LABEL[k]] as [string, string])} onChange={(v) => set({ animatedType: v === 'webp' ? undefined : v as AnimatedType })} ariaLabel={t('export.animatedType')} />
        </div>
        <div class="faint export-estimate">{t(ANIMATED_HINT[kind])}</div>
        {kind === 'webp' && <div class="row"><span class="muted">{t('export.animatedQuality')}</span>
          <NumberField value={Math.round((s.animatedQuality ?? 0.85) * 100)} step={1} min={30} max={100} unit="%" disabled={disabled} onCommit={(v) => set({ animatedQuality: Math.round(v) / 100 })} />
        </div>}
        {kind === 'avif' && <div class="row"><span class="muted">{t('export.quality')}</span>
          <Seg size="sm" value={s.level} options={EXPORT_LEVELS.map((l) => [l, t(LEVEL_TEXT[l])] as [string, string])} onChange={(v) => set({ level: v as Settings['level'] })} ariaLabel={t('export.quality')} />
        </div>}
        {kind !== 'sprites' && kind !== 'avif' && <div class="row"><span class="muted">{t('export.gifLoop')}</span>
          <Select value={String(s.animatedLoop ?? 0)} options={[['0', t('export.gifLoop.forever')], ['1', t('export.gifLoop.once')], ...[2, 3, 5].map((n) => [String(n), t('export.gifLoop.times', { n })] as [string, string])]} onChange={(v) => set({ animatedLoop: Number(v) || undefined })} title={t('export.gifLoop')} />
        </div>}
        <div class="faint export-estimate">{t('export.animatedHevcHint')}</div>
      </>}
      {format === 'gif' && <>
        {(seconds > 15 || filmed) && <div class="export-trim"><span>{t('export.gifNotRight')}</span>{onFormat && <>
          <button class="btn sm" disabled={disabled} onClick={() => { set({ animatedType: undefined }); onFormat('animated'); }}>{t('export.gifUseWebp')}</button>
          <button class="btn sm" disabled={disabled} onClick={() => onFormat('mp4')}>{t('export.gifUseMp4')}</button>
        </>}</div>}
        <div class="row"><span class="muted">{t('export.gifDither')}</span>
          <Seg size="sm" value={s.gifDither ?? 'none'} options={[['none', t('export.gifDither.none')], ['bayer', t('export.gifDither.bayer')], ['diffusion', t('export.gifDither.diffusion')]]} onChange={(v) => set({ gifDither: v === 'none' ? undefined : v as Settings['gifDither'] })} ariaLabel={t('export.gifDither')} />
        </div>
        <div class="row"><span class="muted">{t('export.gifLoop')}</span>
          <Select value={String(s.gifLoop ?? 0)} options={[['0', t('export.gifLoop.forever')], ['1', t('export.gifLoop.once')], ...[2, 3, 5].map((n) => [String(n), t('export.gifLoop.times', { n })] as [string, string])]} onChange={(v) => set({ gifLoop: Number(v) || undefined })} title={t('export.gifLoop')} />
        </div>
        <div class="row"><span class="muted">{t('export.gifMax')}</span>
          <Select value={String(s.gifMaxMb ?? 'none')} options={[['none', t('export.gifMaxNone')], ...[2, 5, 8, 15, 25].map((n) => [String(n), t('topbar.nMb', { n })] as [string, string])]} onChange={(v) => set({ gifMaxMb: v === 'none' ? undefined : Number(v) })} title={t('export.gifMax')} />
        </div>
        <div class="row"><span class="muted">{t('common.frameRate')}</span>
          <Select value={String(s.fps ?? 'own')} options={[['own', t('export.fps.own', { n: rateLabel(target?.fps ?? c.fps) })], ...[10, 12, 15, 24, 25, 30].map((f) => [String(f), t('common.nFps', { n: f })] as [string, string])]} onChange={(v) => set({ fps: v === 'own' ? undefined : Number(v) })} title={t('common.frameRate')} />
        </div>
      </>}
      {sound && <LoudnessCheck c={c} />}
      {estimate !== null && <div class="faint export-estimate">{t('export.estimate', { size: `${o.width}×${o.height}`, fps, weight: mb(estimate), length: fmtSeconds(seconds) })}</div>}
      {bitrated && (
        <details class="export-advanced">
          <summary>{t('export.advanced')}</summary>
          {codecs.length > 0 && <div class="row"><span class="muted">{t('export.codec')}</span>
            <Select value={s.codec && codecs.some((x) => x.codec === s.codec) ? s.codec : codecs[0].codec} options={codecs.map((x) => [x.codec, x.label] as [string, string])} onChange={(v) => set({ codec: v as Settings['codec'] })} title={t('export.codec')} />
          </div>}
          <div class="row"><span class="muted">{t('export.rateBy')}</span>
            <Seg size="sm" value={s.rateBy} options={[['quality', t('export.rateBy.quality')], ['bitrate', t('export.rateBy.bitrate')], ['weight', t('export.rateBy.weight')]]} onChange={(v) => set({ rateBy: v as RateBy })} ariaLabel={t('export.rateBy')} />
          </div>
          {s.rateBy === 'bitrate' && <div class="row"><span class="muted">{t('export.mbps')}</span><NumberField value={s.mbps ?? 8} step={0.5} min={0.1} max={500} unit="Mb/s" disabled={disabled} onCommit={(v) => set({ mbps: +v.toFixed(2) })} /></div>}
          {s.rateBy === 'weight' && <div class="row"><span class="muted">{t('export.maxWeight')}</span><NumberField value={s.maxMb ?? 25} step={1} min={0.1} unit={t('export.mbUnit')} disabled={disabled} onCommit={(v) => set({ maxMb: +v.toFixed(1) })} /></div>}
          <div class="row"><span class="muted">{t('common.frameRate')}</span>
            <Select value={String(s.fps ?? 'own')} options={[['own', t('export.fps.own', { n: rateLabel(target?.fps ?? c.fps) })], ...FPS_CHOICES.map((f) => [String(f.fps), t('common.nFps', { n: f.label })] as [string, string])]} onChange={(v) => set({ fps: v === 'own' ? undefined : Number(v) })} title={t('common.frameRate')} />
          </div>
          {sound && <div class="row"><span class="muted">{t('export.audioBitrate')}</span>
            <Select value={String(s.audioKbps ?? 'auto')} options={[['auto', t('export.audioAuto')], ...[96, 128, 160, 192].map((k) => [String(k), `${k} kb/s`] as [string, string])]} onChange={(v) => set({ audioKbps: v === 'auto' ? undefined : Number(v) })} title={t('export.audioBitrate')} />
          </div>}
          {sound && bitrated && <label class="row" title={t('export.stemTracksHint')}><span class="muted">{t('export.stemTracks')}</span><Toggle on={!!s.stemTracks} onChange={(v) => set({ stemTracks: v || undefined })} /></label>}
          <div class="row"><span class="muted">{t('export.keyInterval')}</span><NumberField value={s.keyInterval ?? 2} step={0.5} min={0.1} max={60} unit="s" disabled={disabled} onCommit={(v) => set({ keyInterval: +v.toFixed(2) })} /></div>
          {children}
        </details>
      )}
    </div>
  );
}
