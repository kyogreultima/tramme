// Settings of this machine: how much the preview may cost, how the
// assistant reaches Claude, the providers connected (their keys kept by the
// server, by the desktop app in the system keychain, or in personal mode by
// the key vault, whose page shows here).
// Opened from the top bar, the home screen or Ctrl+,.
// A menu of sections on the left (the editor's, the assistant's), the one
// chosen on the right; a search shows the settings matching it, whatever
// their section.

import { ACCENT_IDS, TEXT_SIZES, type Accent } from '../theme/pref.ts';
import { fmtSeconds } from '../model.ts';
import { Plugins } from './PluginsSettings.tsx';
import type { FunctionComponent } from 'preact';
import { useContext, useEffect, useRef, useState } from 'preact/hooks';
import { FADE_CURVES, type FadeCurve, type SoundEntry } from '@tramme/core';
import { fadeCurveName } from '../fades.ts';
import { ELEVEN_VOICE_MODELS, HYDRACEPT_VOICE_MODELS } from '@tramme/api';
import { api, type Voice } from '../api.ts';
import { EffortPicker, ModelPicker } from './ModelPicker.tsx';
import { aiSettings, type AiSettings, defaultAiSettings, aiStatus, connectProvider, disconnectProvider, ensureStatus, providersChanged, refreshStatus, removeCustomProvider, saveCustomProvider, serverName, setAiSettings, statusLabels } from '../ai/index.ts';
import { allowNotifications, notificationState } from '../notify.ts';
import { planFreesWatermark } from '../watermark.ts';
import { preview, previewInfo } from '../preview.ts';
import { DEFAULT_PREFERENCES, preferencesFile, prefs, readPreferencesFile, refractionOff, resetPrefs, retryRefraction, setLanguage, setPrefs, settingsOpen, settingsSection, THEMES, type Preferences, type SettingsSection, type ThemeInfo } from '../settings.ts';
import { S, toast } from '../state.ts';
import { byDay, journal, shortTokens, type SpendKind } from '../spend.ts';
import { eraseTaste, forbidWord, forget, taste, type TasteKind } from '../taste.ts';
import { Modal, NumberField, pickTextFile, saveTextFile, Select, Seg, Toggle } from './controls.tsx';
import { Icon } from './icons.tsx';
import { useListen } from './listen.ts';
import { shortlistFor, withoutVoice, withVoice } from '../voice-shortlist.ts';
import { resetSeen, setAutoTours, toursState } from '../tours/index.ts';
import { LOCALES, locale, m, t } from '../i18n/index.ts';
import { vaultOrigin } from '../mode.ts';
import { answerConsent, consent } from '../analytics.ts';
import { platform, tauri } from '../tauri.ts';
import { fromVault } from '../vault/link.ts';
import { Providers as ProviderList, type ProviderActions } from './Providers.tsx';
import { ViewSwitch } from './views.tsx';
import { Confirm, norm, Row, Search, Section, type ByDefault } from './SettingsRows.tsx';
import { ShortcutsSettings } from './ShortcutsSettings.tsx';
import { LocalModels } from './ModelsSettings.tsx';
import { APP_VERSION, checkForUpdate, downloadOf, update } from '../version.ts';
import { go } from '../nav.ts';

const MOTION: Record<Preferences['motion'], string> = {
  auto: m('settings.adaptsToTheMachine'),
  full: m('settings.alwaysTheStillResolution'),
  half: m('settings.halfOfTheStill'),
  quarter: m('settings.quarterOfTheStill'),
};
const STILL: Record<Preferences['still'], string> = {
  display: m('settings.theSizeOfThe'),
  full: m('settings.alwaysTheCompositionS'),
};
const BLUR: Record<Preferences['blur'], string> = {
  document: m('settings.theDocumentSSetting'),
  limited: m('settings.atMost4Sub'),
  off: m('settings.noMotionBlurIn'),
};

const size = (k: number) => {
  const c = S.doc.peek()?.compositions[S.compId.peek()];
  return c ? `${Math.round(c.width * k)}×${Math.round(c.height * k)}` : `${Math.round(k * 100)} %`;
};

/** the theme picker: a preview per theme, drawn with its own colours; system's is cut in two, dark and light */
const THEME_NAME: Record<string, string> = {
  system: m('settings.themes.system'),
  studio: m('settings.themes.studio'),
  obsidian: m('settings.themes.obsidian'),
  carbon: m('settings.themes.carbon'),
  dusk: m('settings.themes.dusk'),
  paper: m('settings.themes.paper'),
  linen: m('settings.themes.linen'),
  porcelain: m('settings.themes.porcelain'),
  frost: m('settings.themes.frost'),
  'liquid-glass': m('settings.themes.liquidGlass'),
  contrast: m('settings.themes.contrast'),
};
const ACCENT_NAME: Record<Accent, string> = {
  theme: m('settings.accents.theme'), blue: m('settings.accents.blue'), violet: m('settings.accents.violet'),
  rose: m('settings.accents.rose'), amber: m('settings.accents.amber'), green: m('settings.accents.green'),
};

function ThemeCards({ value, onPick }: { value: Preferences['theme']; onPick: (id: Preferences['theme']) => void }) {
  const byId = Object.fromEntries(THEMES.map((th) => [th.id, th]));
  const paper = byId.paper;
  return (
    <div class="theme-cards">
      {THEMES.map((th: ThemeInfo) => (
        <button key={th.id} class={`theme-card${value === th.id ? ' on' : ''}`} data-theme-preview={th.id} aria-pressed={value === th.id} onClick={() => onPick(th.id)}>
          <span class="prev" aria-hidden="true" style={th.id === 'system' ? { background: `linear-gradient(90deg, ${th.bg} 50%, ${paper.bg} 50%)` } : { background: th.bg }}>
            <span class="s" style={{ background: th.surface }} />
            <span class="l" style={{ background: th.text }} />
            <span class="a" style={{ background: th.accent }} />
          </span>
          {t(THEME_NAME[th.id] ?? th.id)}
        </button>
      ))}
    </div>
  );
}

function Appearance() {
  const p = prefs.value;
  return (
    <Section title={t('settings.appearance')} hint={t('settings.appearanceHint')}>
      <Row label={t('settings.language')} hint={t('settings.automaticTheBrowserS')} defaultWords={t('common.automatic')} byDefault={{ value: 'auto', now: prefs.value.language, reset: () => setLanguage('auto') }}>
        <Seg value={p.language} options={[['auto', t('common.automatic')], ...LOCALES]} onChange={(v) => setLanguage(v as Preferences['language'])} />
      </Row>
      <Row label={t('settings.theme')} hint={t('settings.themeHint')} stack pref="theme" defaultWords={t(THEME_NAME[DEFAULT_PREFERENCES.theme] ?? DEFAULT_PREFERENCES.theme)}>
        <ThemeCards value={p.theme} onPick={(id) => setPrefs({ theme: id })} />
      </Row>
      {p.theme === 'liquid-glass' && refractionOff.value && (
        <div class="set-row" data-refraction-off><span class="faint">{t('settings.refractionSlow')}</span><button class="btn ghost sm" onClick={retryRefraction}>{t('settings.refractionRetry')}</button></div>
      )}
      <Row label={t('settings.view')} hint={t('settings.viewHint')}>
        <ViewSwitch />
      </Row>
      <Row label={t('settings.accent')} hint={t('settings.accentHint')} pref="accent">
        {p.theme === 'contrast'
          ? <span class="faint">{t('settings.accentOwn')}</span>
          : <Select value={p.accent} options={ACCENT_IDS.map((a) => [a, t(ACCENT_NAME[a])])} onChange={(v) => setPrefs({ accent: v as Accent })} />}
      </Row>
      <Row label={t('settings.density')} hint={t('settings.densityHint')} pref="density">
        <Seg value={p.density} options={[['comfortable', t('settings.comfortable')], ['compact', t('settings.compact')]]} onChange={(v) => setPrefs({ density: v as Preferences['density'] })} />
      </Row>
      <Row label={t('settings.textSize')} hint={t('settings.textSizeHint')} pref="textSize">
        <Select value={String(p.textSize)} options={TEXT_SIZES.map((n) => [String(n), `${n} %`])} onChange={(v) => setPrefs({ textSize: Number(v) })} />
      </Row>
    </Section>
  );
}

function Preview() {
  const p = prefs.value, info = previewInfo.value, inEditor = S.ready.value;
  return (
    <Section title={t('common.preview')} hint={t('settings.settingsForThisComputer')}>
      <Row label={t('common.inMotion')} hint={t(MOTION[p.motion])} pref="motion">
        <Seg value={p.motion} options={[['auto', t('common.automatic')], ['full', t('common.full')], ['half', t('common.half')], ['quarter', t('common.quarter')]]} onChange={(v) => setPrefs({ motion: v as Preferences['motion'] })} />
      </Row>
      <Row label={t('common.whenStill')} hint={t(STILL[p.still])} pref="still">
        <Seg value={p.still} options={[['display', t('common.displayedSize')], ['full', t('common.fullResolution')]]} onChange={(v) => setPrefs({ still: v as Preferences['still'] })} />
      </Row>
      <Row label={t('common.motionBlur')} hint={t(BLUR[p.blur])} pref="blur">
        <Seg value={p.blur} options={[['document', t('common.document')], ['limited', t('settings.limited')], ['off', t('common.off')]]} onChange={(v) => setPrefs({ blur: v as Preferences['blur'] })} />
      </Row>
      <Row label={t('settings.playAtTheComposition')} hint={t('settings.likeTheExport24')} pref="exactFrames">
        <Toggle on={p.exactFrames} onChange={(v) => setPrefs({ exactFrames: v })} />
      </Row>
      <Row label={t('settings.dropFrame')} hint={t('settings.dropFrameHint')} pref="dropFrame">
        <Toggle on={p.dropFrame} onChange={(v) => setPrefs({ dropFrame: v })} />
      </Row>
      <Row label={t('settings.timelineFollow')} hint={t('settings.timelineFollowHint')} pref="timelineFollow">
        <Seg value={p.timelineFollow} options={[['page', t('settings.followPage')], ['smooth', t('settings.followSmooth')], ['off', t('common.off')]]} onChange={(v) => setPrefs({ timelineFollow: v as Preferences['timelineFollow'] })} />
      </Row>
      <Row label={t('settings.jklPlayback')} hint={t('settings.jklPlaybackHint')} pref="jklPlayback">
        <Toggle on={p.jklPlayback} onChange={(v) => setPrefs({ jklPlayback: v })} />
      </Row>
      <Row label={t('settings.scrubAudio')} hint={t('settings.scrubAudioHint')} pref="scrubAudio">
        <Toggle on={p.scrubAudio} onChange={(v) => setPrefs({ scrubAudio: v })} />
      </Row>
      <Row label={t('settings.playProxies')} hint={t('settings.playProxiesHint')} pref="proxies">
        <Toggle on={p.proxies} onChange={(v) => { setPrefs({ proxies: v }); void preview.useProxies(v); }} />
      </Row>
      <Row label={t('settings.prepareHeavy')} hint={t('settings.prepareHeavyHint')} pref="prepare">
        <Toggle on={p.prepare} onChange={(v) => setPrefs({ prepare: v })} />
      </Row>
      <Row label={t('settings.lightEffects')} hint={t('settings.lightEffectsHint')} pref="lightEffects">
        <Toggle on={p.lightEffects} onChange={(v) => setPrefs({ lightEffects: v })} />
      </Row>
      <Row label={t('settings.quickMarks')} hint={t('settings.quickMarksHint')} pref="quickMarks">
        <Toggle on={p.quickMarks} onChange={(v) => setPrefs({ quickMarks: v })} />
      </Row>
      <Row label={t('settings.sandboxPreview')} hint={t('settings.sandboxPreviewHint')} pref="sandboxPreview">
        <Toggle on={p.sandboxPreview} onChange={(v) => { setPrefs({ sandboxPreview: v }); void preview.reloadPlugins(); }} />
      </Row>
      {inEditor && (
        <div class="set-info">
          <Icon name="info" />
          <span>{p.motion === 'auto'
            ? t('settings.previewRenderStillWhen', { still: size(info.still), motion: size(info.motion) })
            : t('settings.previewRenderStillWhenStill', { still: size(info.still), motion: size(info.motion) })}</span>
        </div>
      )}
    </Section>
  );
}

/** a level in dB (or %), the same field everywhere in the section */
function Level({ value, min, max, step = 1, unit = 'dB', onChange }: { value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void }) {
  return <div class="set-number"><NumberField value={value} min={min} max={max} step={step} unit={unit} onCommit={onChange} /></div>;
}

/** the sounds kept in the library shared by the projects: listened to, deleted */
function SoundLibrary() {
  const [list, setList] = useState<{ name: string; entry?: unknown }[] | null>(null);
  const [doomed, setDoomed] = useState<string | null>(null);
  const { playing, play: listen, stop } = useListen();
  const load = () => api.sounds().then(setList).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  const play = (name: string) => listen(name, api.soundUrl(name));
  const remove = async (name: string) => {
    if (playing === name) stop();
    await api.soundDelete(name).catch((e) => toast((e as Error).message, 'error'));
    setDoomed(null);
    load();
  };
  const sounds = (list ?? []).map((x) => ({ name: x.name, e: (x.entry ?? {}) as Partial<SoundEntry> }));
  return (
    <Row label={t('settings.soundLibrary')} hint={list === null ? t('common.searching') : list.length ? t('settings.soundLibraryN', { n: list.length }) : t('settings.soundLibraryEmpty')}
      below={sounds.length > 0 && (
        <ul class="set-list">
          {sounds.map(({ name, e }) => (
            <li key={name}>
              <button class="icon-btn sm" title={playing === name ? t('settings.stopListening') : t('settings.listen')} onClick={() => play(name)}><Icon name={playing === name ? 'stop' : 'play'} /></button>
              <span class="set-list-name">{e.title ?? name}</span>
              <span class="faint">{[e.kind, typeof e.duration === 'number' ? `${e.duration.toFixed(2)} s` : null].filter(Boolean).join(' · ')}</span>
              {doomed === name
                ? <><button class="btn sm" onClick={() => setDoomed(null)}>{t('common.cancel')}</button><button class="btn sm danger solid" onClick={() => remove(name)}>{t('common.delete')}</button></>
                : <button class="icon-btn sm" title={t('common.delete')} onClick={() => setDoomed(name)}><Icon name="trash" /></button>}
            </li>
          ))}
        </ul>
      )}>
      <button class="btn sm" onClick={load}><Icon name="loop" />{t('settings.refresh')}</button>
    </Row>
  );
}

/** the voices the voice-over panel offers first, for the provider that speaks: each removed here, added from the search below */
function VoiceShortlist({ provider }: { provider?: string }) {
  const p = prefs.value;
  if (!provider) return null;
  const list = shortlistFor(provider, p.voiceShortlist, null);
  return (
    <Row label={t('settings.voiceShort')} hint={t('settings.voiceShortHint')} stack pref="voiceShortlist">
      <div class="voiceover-short">
        {list.map((v) => (
          <span key={v.id} class="tag">
            {v.name}
            <button class="icon-btn sm" title={t('settings.voiceShortRemove')} aria-label={t('settings.voiceShortRemove')} onClick={() => setPrefs({ voiceShortlist: withoutVoice(p.voiceShortlist, provider, v.id) })}><Icon name="x" /></button>
          </span>
        ))}
        {!list.length && <span class="faint">{t('settings.voiceShortEmpty')}</span>}
      </div>
    </Row>
  );
}

/** the voices of the provider chosen, searched by words, language and accent, listened to, one taken for the voice-overs */
function VoicePicker() {
  const p = prefs.value;
  const provider = p.voiceProvider === 'auto' ? undefined : p.voiceProvider;
  const [q, setQ] = useState({ search: '', language: '', accent: '' });
  const [list, setList] = useState<Voice[] | null>(null);
  const [busy, setBusy] = useState(false);
  const { playing, play } = useListen();
  const find = () => {
    setBusy(true);
    api.voices({ provider, ...q }).then(setList, (e) => { toast((e as Error).message, 'error'); setList([]); }).finally(() => setBusy(false));
  };
  const field = (k: keyof typeof q, placeholder: string) => (
    <div class="field"><input value={q[k]} placeholder={placeholder} onInput={(e) => setQ({ ...q, [k]: (e.target as HTMLInputElement).value })} onKeyDown={(e) => { if (e.key === 'Enter') find(); }} /></div>
  );
  return (
    <Row label={t('settings.voicePicker')} hint={t('settings.voicePickerHint')} stack
      below={list !== null && (
        <ul class="set-list">
          {!list.length && <li class="faint">{t('sound.noVoice')}</li>}
          {list.map((v) => (
            <li key={v.id} class={p.voice === v.id ? 'on' : ''}>
              <button class="icon-btn sm" disabled={!v.preview} title={playing === v.id ? t('settings.stopListening') : t('settings.listen')} onClick={() => v.preview && play(v.id, v.preview)}><Icon name={playing === v.id ? 'stop' : 'play'} /></button>
              <span class="set-list-name" title={v.description}>{v.name}</span>
              <span class="faint">{[v.language, v.accent, v.gender, v.source === 'library' ? t('settings.voiceLibrary') : null].filter(Boolean).join(' · ')}</span>
              {p.voice === v.id
                ? <span class="tag ok"><Icon name="check" />{t('settings.voiceChosen')}</span>
                : <button class="btn sm" onClick={() => setPrefs({ voice: v.id, voiceProvider: v.provider as Preferences['voiceProvider'] })}>{t('settings.voiceUse')}</button>}
              {!shortlistFor(v.provider, p.voiceShortlist, null).some((x) => x.id === v.id) && (
                <button class="btn sm ghost" onClick={() => setPrefs({ voiceShortlist: withVoice(p.voiceShortlist, v.provider, { id: v.id, name: v.name }) })}>{t('settings.voiceShortAdd')}</button>
              )}
            </li>
          ))}
        </ul>
      )}>
      <div class="set-pair">
        {field('search', t('settings.voiceSearch'))}
        {field('language', t('settings.voiceLanguage'))}
        {field('accent', t('settings.voiceAccent'))}
        <button class="btn sm" disabled={busy} onClick={find}><Icon name={busy ? 'spinner' : 'search'} />{t('settings.voiceFind')}</button>
      </div>
    </Row>
  );
}

/** the providers that make a voice-over, in the order the server picks them (soundConfig of @tramme/api) */
const VOICE_ORDER = ['elevenlabs', 'openai', 'gemini', 'hydracept'] as const;

function Sound() {
  const p = prefs.value;
  // the provider that says a voice-over: the one chosen, or in automatic the first one connected
  const providers = aiStatus.value.keys?.providers;
  const speaker = p.voiceProvider === 'auto' ? VOICE_ORDER.find((v) => providers?.[v]) : p.voiceProvider;
  useEffect(() => { ensureStatus(); }, []);
  const voiceModels = speaker === 'hydracept' ? HYDRACEPT_VOICE_MODELS : speaker === 'elevenlabs' || speaker === undefined ? ELEVEN_VOICE_MODELS : null;
  return (
    <Section title={t('settings.sound')} hint={t('settings.soundHint')}>
      <Row label={t('settings.previewVolume')} hint={t('settings.previewVolumeHint')} pref="previewVolume">
        <Level value={Math.round(p.previewVolume * 100)} min={0} max={100} step={5} unit="%" onChange={(v) => setPrefs({ previewVolume: v / 100 })} />
      </Row>
      <Row label={t('settings.previewMuted')} hint={t('settings.previewMutedHint')} pref="previewMuted">
        <Toggle on={p.previewMuted} onChange={(v) => setPrefs({ previewMuted: v })} />
      </Row>
      <Row label={t('settings.effectsDb')} hint={t('settings.effectsDbHint')} pref="effectsDb">
        <Level value={p.effectsDb} min={-40} max={12} onChange={(v) => setPrefs({ effectsDb: v })} />
      </Row>
      <Row label={t('settings.musicDb')} hint={t('settings.musicDbHint')} pref="musicDb">
        <Level value={p.musicDb} min={-40} max={12} onChange={(v) => setPrefs({ musicDb: v })} />
      </Row>
      <Row label={t('settings.duckDb')} hint={t('settings.duckDbHint')} pref="duckDb">
        <Level value={p.duckDb} min={-40} max={-1} onChange={(v) => setPrefs({ duckDb: v })} />
      </Row>
      <Row label={t('settings.waveView')} hint={t('settings.waveViewHint')} pref="waveView">
        <Seg size="sm" value={p.waveView} options={[['linear', t('settings.waveLinear')], ['log', t('settings.waveLog')], ['spectrogram', t('settings.waveSpectrogram')]]} onChange={(v) => setPrefs({ waveView: v as Preferences['waveView'] })} />
      </Row>
      <Row label={t('settings.fadeSeconds')} hint={t('settings.fadeSecondsHint')} pref="fadeSeconds">
        <Level value={p.fadeSeconds} min={0.05} max={5} step={0.05} unit="s" onChange={(v) => setPrefs({ fadeSeconds: v })} />
      </Row>
      <Row label={t('settings.fadeCurve')} hint={t('settings.fadeCurveHint')} pref="fadeCurve">
        <Select value={p.fadeCurve} options={FADE_CURVES.map((c) => [c, fadeCurveName(c)] as [string, string])} onChange={(v) => setPrefs({ fadeCurve: v as FadeCurve })} />
      </Row>
      <Row label={t('settings.varySounds')} hint={t('settings.varySoundsHint')} pref="varySounds">
        <Toggle on={p.varySounds} onChange={(v) => setPrefs({ varySounds: v })} />
      </Row>
      <Row label={t('settings.confirmPaid')} hint={t('settings.confirmPaidHint')} pref="confirmPaid">
        <Toggle on={p.confirmPaid} onChange={(v) => setPrefs({ confirmPaid: v })} />
      </Row>
      <Row label={t('settings.paidPerTurn')} hint={t('settings.paidPerTurnHint')} pref="paidPerTurn">
        <Level value={p.paidPerTurn} min={0} max={100} unit="" onChange={(v) => setPrefs({ paidPerTurn: Math.round(v) })} />
      </Row>
      <Row label={t('settings.voiceOver')} hint={t('settings.voiceOverHint')}>
        <div class="set-pair">
          <Select value={p.voiceProvider} options={[['auto', t('common.automatic')], ['elevenlabs', 'ElevenLabs'], ['openai', 'OpenAI'], ['gemini', 'Gemini'], ['hydracept', 'Hydracept']]} onChange={(v) => setPrefs({ voiceProvider: v as Preferences['voiceProvider'] })} />
          <div class="field"><input value={p.voice} placeholder={t('settings.voicePlaceholder')} onChange={(e) => setPrefs({ voice: (e.target as HTMLInputElement).value.trim() })} /></div>
        </div>
      </Row>
      {voiceModels && (
        <Row label={t('settings.voiceModel')} hint={t('settings.voiceModelHint')} pref="voiceModel">
          <Select value={voiceModels[p.voiceModel] ? p.voiceModel : ''} options={Object.entries(voiceModels).map(([id, name], i) => [i ? id : '', i ? name : t('settings.voiceModelDefault', { name })])} onChange={(v) => setPrefs({ voiceModel: v })} />
        </Row>
      )}
      <VoiceShortlist provider={speaker} />
      <VoicePicker />
      <SoundLibrary />
    </Section>
  );
}

/** pictures made by a provider: what the generate-image tool takes when the ask names nothing */
function Pictures() {
  const p = prefs.value;
  return (
    <Section title={t('settings.pictures')} hint={t('settings.picturesHint')}>
      <Row label={t('settings.pictureProvider')} hint={t('settings.pictureProviderHint')} pref="pictureProvider">
        <Select value={p.pictureProvider} options={[['auto', t('common.automatic')], ['openai', 'OpenAI'], ['gemini', 'Gemini'], ['zai', 'Z.AI'], ['hydracept', 'Hydracept']]} onChange={(v) => setPrefs({ pictureProvider: v as Preferences['pictureProvider'] })} />
      </Row>
      <Row label={t('settings.pictureQuality')} hint={t('settings.pictureQualityHint')} pref="pictureQuality">
        <Select value={p.pictureQuality} options={[['auto', t('settings.pictureQualityAuto')], ['low', t('settings.pictureQualityLow')], ['medium', t('settings.pictureQualityMedium')], ['high', t('settings.pictureQualityHigh')]]} onChange={(v) => setPrefs({ pictureQuality: v as Preferences['pictureQuality'] })} />
      </Row>
      <Row label={t('settings.pictureSize')} hint={t('settings.pictureSizeHint')} pref="pictureSize">
        <Seg value={p.pictureSize} options={[['small', t('settings.pictureSizeSmall')], ['large', t('settings.pictureSizeLarge')]]} onChange={(v) => setPrefs({ pictureSize: v as Preferences['pictureSize'] })} />
      </Row>
      <Row label={t('settings.styleFrames')} hint={t('settings.styleFramesHint')} pref="styleFrames">
        <Seg value={String(p.styleFrames)} options={[['0', t('settings.styleFramesOff')], ['2', '2'], ['3', '3']]} onChange={(v) => setPrefs({ styleFrames: Number(v) as Preferences['styleFrames'] })} />
      </Row>
    </Section>
  );
}

/** clips made by a provider: what the generate-video tool takes when the ask names nothing */
function Videos() {
  const p = prefs.value;
  return (
    <Section title={t('settings.videos')} hint={t('settings.videosHint')}>
      <Row label={t('settings.videoProvider')} hint={t('settings.videoProviderHint')} pref="videoProvider">
        <Select value={p.videoProvider} options={[['auto', t('common.automatic')], ['hydracept', 'Hydracept (Veo)']]} onChange={(v) => setPrefs({ videoProvider: v as Preferences['videoProvider'] })} />
      </Row>
      <Row label={t('settings.videoSeconds')} hint={t('settings.videoSecondsHint')} pref="videoSeconds">
        <Seg value={String(p.videoSeconds)} options={[['4', '4 s'], ['6', '6 s'], ['8', '8 s']]} onChange={(v) => setPrefs({ videoSeconds: Number(v) as Preferences['videoSeconds'] })} />
      </Row>
    </Section>
  );
}

function Tours() {
  const st = toursState.value;
  return (
    <Section title={t('common.guidedTours')} hint={t('settings.toursHint')}>
      <Row label={t('settings.offerToursOnOpening')} hint={t('settings.theFirstTimeThe')}>
        <Toggle on={st.auto} onChange={setAutoTours} />
      </Row>
      <Row label={t('settings.replayAllTours')} hint={t('settings.nAlreadySeenIn', { n: Object.keys(st.seen).length })}>
        <button class="btn sm" disabled={!Object.keys(st.seen).length} onClick={resetSeen}><Icon name="undo" />{t('settings.replayAll')}</button>
      </Row>
    </Section>
  );
}

const NOTIFY_HINT: Record<ReturnType<typeof notificationState>, string> = {
  granted: m('settings.notifyHint'),
  default: m('settings.notifyHint'),
  denied: m('settings.notifyBlocked'),
  unsupported: m('settings.notifyBlocked'),
};

/** what the assistant and the paid generations may spend (plan R5): the ceilings, and the open project's journal by day and provider */
const KIND_NAME: Record<SpendKind, () => string> = { turn: () => t('spend.kindTurn'), voice: () => t('spend.kindVoice'), sfx: () => t('spend.kindSfx'), music: () => t('spend.kindMusic'), image: () => t('spend.kindImage'), clip: () => t('spend.kindClip') };
function Spending() {
  const p = prefs.value, projectId = S.project.value?.id ?? '';
  const rows = projectId ? byDay(journal(projectId)).slice(0, 30) : [];
  const cap = (k: 'capTurnTokens' | 'capProjectTokens' | 'capProjectPaid') => (
    <NumberField value={p[k]} min={0} step={k === 'capProjectPaid' ? 1 : 1000} onCommit={(v) => setPrefs({ [k]: Math.max(0, Math.round(v)) })} />
  );
  return (
    <>
      <Section title={t('spend.caps')}>
        <Row label={t('settings.capTurnTokens')} hint={t('settings.capTurnTokensHint')} pref="capTurnTokens">{cap('capTurnTokens')}</Row>
        <Row label={t('settings.capProjectTokens')} hint={t('settings.capProjectTokensHint')} pref="capProjectTokens">{cap('capProjectTokens')}</Row>
        <Row label={t('settings.capProjectPaid')} hint={t('settings.capProjectPaidHint')} pref="capProjectPaid">{cap('capProjectPaid')}</Row>
      </Section>
      {projectId && (
        <Section title={t('spend.journal')}>
          {!rows.length ? <div class="faint">{t('spend.journalEmpty')}</div> : (
            <table class="spend-table" data-spend-journal>
              <thead><tr><th>{t('spend.day')}</th><th>{t('spend.provider')}</th><th>{t('spend.kind')}</th><th>{t('spend.amount')}</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.day}|${r.provider}|${r.kind}`}>
                    <td>{r.day}</td><td>{r.provider || '—'}</td><td>{KIND_NAME[r.kind]?.() ?? r.kind}</td>
                    <td>{r.kind === 'turn' ? t('spend.nTurns', { n: r.count, tokens: shortTokens(r.tokens) }) : t('spend.nMade', { n: r.count })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>
      )}
    </>
  );
}

/** the person's taste, kept on this device (plan R9): what leans one way, the words never written, erased in one press */
function TasteList({ project }: { project?: string }) {
  const all = taste.value, list = project ? all.projects[project] ?? [] : all.person;
  const [word, setWord] = useState('');
  const add = () => { forbidWord(word, project); setWord(''); };
  const kinds: [TasteKind, string][] = [['font', t('taste.fonts')], ['colour', t('taste.colours')], ['motion', t('taste.motions')], ['pace', t('taste.pace')], ['word', t('taste.words')]];
  return (
    <div data-taste-of={project ? 'project' : 'person'}>
      {!list.length && <div class="faint">{t('taste.empty')}</div>}
      {kinds.map(([kind, name]) => {
        const rows = list.filter((e) => e.kind === kind);
        return rows.length ? (
          <Row key={kind} label={name}>
            <div class="taste-chips" data-taste={kind}>
              {rows.map((e) => (
                <span key={e.value} class={`taste-chip${e.refused > e.kept ? ' refused' : ''}`}>
                  {kind === 'colour' && <i class="taste-swatch" style={{ background: e.value }} />}
                  <span>{e.value}</span>
                  {kind !== 'word' && <span class="faint">{t('taste.counts', { kept: e.kept, refused: e.refused })}</span>}
                  <button class="icon-btn xs" title={t('taste.forget')} aria-label={t('taste.forgetNamed', { name: e.value })} onClick={() => forget(kind, e.value, project)}><Icon name="x" size={12} /></button>
                </span>
              ))}
            </div>
          </Row>
        ) : null;
      })}
      <Row label={t('taste.neverWrite')} hint={t('taste.neverWriteHint')}>
        <div class="taste-add">
          <input class="field" value={word} placeholder={t('taste.wordPlaceholder')} onInput={(e) => setWord((e.target as HTMLInputElement).value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} data-taste-word={project ? 'project' : 'person'} />
          <button class="btn sm" disabled={!word.trim()} onClick={add}>{t('taste.add')}</button>
        </div>
      </Row>
      {list.length > 0 && <Row label=""><button class="btn sm danger" data-taste-erase={project ? 'project' : 'person'} onClick={() => eraseTaste(project)}>{project ? t('taste.eraseProject') : t('taste.eraseAll')}</button></Row>}
    </div>
  );
}

function TastePane() {
  const p = prefs.value, project = S.project.value?.id ?? '';
  return (
    <>
      <Section title={t('taste.title')} hint={t('taste.hint')}>
        <Row label={t('taste.learn')} hint={t('taste.learnHint')} pref="learnTaste">
          <Toggle on={p.learnTaste} onChange={(v) => setPrefs({ learnTaste: v })} />
        </Row>
      </Section>
      <Section title={t('taste.yours')}><TasteList /></Section>
      {project && <Section title={t('taste.thisProject')}><TasteList project={project} /></Section>}
    </>
  );
}

function Model() {
  return (
    <Section title={t('settings.model')} hint={t('settings.modelHint')}>
      <Row label={t('settings.model')} hint={t('settings.claudeOpusForThe')}>
        <ModelPicker wide />
      </Row>
      <Row label={t('settings.effort')} hint={t('settings.effortHint')}>
        <EffortPicker />
      </Row>
      {/* a small model reads short instructions and gets a few tools (plan R11) */}
      <Row label={t('settings.smallModel')} hint={t('settings.smallModelHint')}>
        <Seg value={aiSettings.value.small ?? 'auto'} options={[['auto', t('common.automatic')], ['on', t('settings.smallOn')], ['off', t('settings.smallOff')]]} onChange={(v) => setAiSettings({ small: v as AiSettings['small'] })} />
      </Row>
    </Section>
  );
}

// ── the providers: a key sent once to the server, which keeps it; in personal mode, typed into the vault's page ──
const SERVER_KEYS: ProviderActions = {
  connect: connectProvider, disconnect: disconnectProvider, saveCustom: saveCustomProvider, removeCustom: removeCustomProvider,
  notify: (text, kind) => toast(text, kind),
};

/** the key vault's own page: the keys are typed there, out of the editor's reach; it tells what changed */
function VaultKeys() {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(320);
  const { query, whole } = useContext(Search);
  useEffect(() => {
    const heard = (e: MessageEvent) => {
      const msg = fromVault(e, frame.current?.contentWindow);
      if (msg?.type === 'tramme-vault-height') setHeight(Math.min(4000, Math.max(80, msg.height)));
      else if (msg?.type === 'tramme-vault-changed') providersChanged();
      else if (msg?.type === 'tramme-vault-toast') toast(String(msg.text).slice(0, 300), msg.kind === 'error' ? 'error' : 'info');
    };
    addEventListener('message', heard);
    return () => removeEventListener('message', heard);
  }, []);
  // the search cannot look into the vault's page: shown when the search names it
  if (!whole && ![t('settings.providers'), t('settings.apiKey')].some((w) => norm(w).includes(query))) return null;
  const theme = document.documentElement.dataset.theme ?? 'studio';
  // the settings' own breakpoint (styles.css): the frame cannot see the window's width
  const layout = matchMedia('(max-width: 760px)').matches ? 'compact' : 'wide';
  return <iframe ref={frame} class="vault-frame" title={t('settings.providers')} src={`${vaultOrigin}/settings?lang=${locale}&theme=${theme}&layout=${layout}`} style={{ height }} />;
}

function Providers() {
  useEffect(() => { if (!vaultOrigin) ensureStatus(); }, []);
  if (vaultOrigin) return <VaultKeys />;
  return <ProviderList keys={aiStatus.value.keys} actions={SERVER_KEYS} intro={tauri ? t('settings.providersIntroDesktop') : t('settings.providersIntro')} />;
}

/**
 * The project's own settings (plan S10): kept in the project, they travel with it, unlike every other section, which is
 * this computer's. They are changed where they serve, in the inspector with no layer chosen: one press goes there.
 */
function ProjectPane() {
  const doc = S.doc.value, c = doc.compositions[doc.root];
  const go = () => {
    settingsOpen.value = false;
    S.selection.value = [];
    // the views without an inspector open the one that has it
    if (!document.querySelector('.inspector')) setPrefs({ view: 'atelier' });
  };
  return (
    <Section title={t('settings.project')} hint={t('settings.projectHint')}>
      <Row label={t('inspector.size')}><span class="mono" data-project-size>{c.width}×{c.height}</span></Row>
      <Row label={t('common.frameRate')}><span class="mono">{t('common.nFps', { n: c.fps })}</span></Row>
      <Row label={t('common.duration')}><span class="mono">{fmtSeconds(c.duration)}</span></Row>
      <div class="set-row"><span /><button class="btn sm" data-project-edit onClick={go}><Icon name="sliders" />{t('settings.projectEdit')}</button></div>
    </Section>
  );
}

/** an assistant's setting's default, for its row (plan S10) */
function aiDefault<K extends keyof AiSettings>(key: K): ByDefault {
  const value = defaultAiSettings()[key];
  return { value, now: aiSettings.value[key], reset: () => setAiSettings({ [key]: value } as Partial<AiSettings>) };
}

function Behavior() {
  const a = aiSettings.value;
  // a mode that changes the document without asking waits for the user's confirmation below its row
  const [confirming, setConfirming] = useState<'turn' | 'all' | null>(null);
  const [permission, setPermission] = useState(notificationState);
  // the watermark's switch: only a Plus or Pro plan turns it off
  const [freed, setFreed] = useState(false);
  useEffect(() => { void planFreesWatermark().then(setFreed); }, []);
  const notifyOn = (on: boolean) => {
    setAiSettings({ notify: on });
    // asked from the click: the browser shows its question only then
    if (on) allowNotifications().then(setPermission);
  };
  return (
    <Section title={t('settings.behavior')} hint={t('settings.behaviorHint')}>
      <Row label={t('settings.notifyDone')} hint={t(NOTIFY_HINT[permission])} byDefault={aiDefault('notify')}>
        <Toggle on={a.notify} onChange={notifyOn} />
      </Row>
      {platform === 'desktop' && (
        <Row label={t('settings.quickLauncher')} hint={t('settings.quickLauncherHint')} pref="quickLauncher">
          <Toggle on={prefs.value.quickLauncher} onChange={(on) => setPrefs({ quickLauncher: on })} />
        </Row>
      )}
      <Row label={t('settings.watermark')} hint={freed ? t('settings.watermarkHint') : t('settings.watermarkBasic')} pref="watermark">
        {freed ? <Toggle on={prefs.value.watermark} onChange={(on) => setPrefs({ watermark: on })} /> : <span class="faint">{t('settings.watermarkAlways')}</span>}
      </Row>
      <Row label={t('settings.assistantTranscribes')} hint={t('settings.assistantTranscribesHint')} pref="assistantTranscribes">
        <Toggle on={prefs.value.assistantTranscribes} onChange={(on) => setPrefs({ assistantTranscribes: on })} />
      </Row>
      <Row label={t('settings.assistantFetchesReal')} hint={t('settings.assistantFetchesRealHint')} pref="assistantFetchesReal">
        <Toggle on={prefs.value.assistantFetchesReal} onChange={(on) => setPrefs({ assistantFetchesReal: on })} />
      </Row>
      <Row label={t('settings.acceptReadings')} hint={t('settings.acceptReadingsHint')} pref="acceptReadings">
        <Toggle on={prefs.value.acceptReadings} onChange={(on) => setPrefs({ acceptReadings: on })} />
      </Row>
      <Row label={t('settings.resume')} hint={t('settings.resumeHint')} byDefault={aiDefault('resume')}>
        <Toggle on={a.resume} onChange={(on) => setAiSettings({ resume: on })} />
      </Row>
      <Row label={t('settings.scenesApart')} hint={t('settings.scenesApartHint')} byDefault={aiDefault('scenesApart')}>
        <Seg value={a.scenesApart} options={[['auto', t('settings.scenesApartAuto')], ['off', t('settings.scenesApartOff')]]} onChange={(v) => setAiSettings({ scenesApart: v as AiSettings['scenesApart'] })} />
      </Row>
      <Row label={t('settings.areaConfirm')} hint={t('settings.areaConfirmHint')} pref="areaConfirm">
        <Seg value={prefs.value.areaConfirm} options={[['always', t('settings.areaAlways')], ['many', t('settings.areaMany')], ['never', t('settings.areaNever')]]} onChange={(v) => setPrefs({ areaConfirm: v as Preferences['areaConfirm'] })} />
      </Row>
      <Row label={t('settings.criticRounds')} hint={t('settings.criticRoundsHint')} byDefault={aiDefault('criticRounds')}>
        <Level value={a.criticRounds} min={0} max={4} unit="" onChange={(v) => setAiSettings({ criticRounds: v })} />
      </Row>
      <Row label={t('settings.cacheTtl')} hint={t('settings.cacheTtlHint')} byDefault={aiDefault('cacheTtl')}>
        <Seg value={a.cacheTtl} options={[['5m', t('settings.cacheTtl5m')], ['1h', t('settings.cacheTtl1h')]]} onChange={(v) => setAiSettings({ cacheTtl: v as AiSettings['cacheTtl'] })} />
      </Row>
      <Row label={t('settings.autoApply')} hint={t('settings.autoApplyHint')} byDefault={aiDefault('apply')}>
        <Seg value={confirming ?? a.apply}
          options={[['off', t('settings.autoApplyOff')], ['turn', t('settings.autoApplyTurn')], ['all', t('settings.autoApplyAll')]]}
          onChange={(v) => (v === 'off' ? (setConfirming(null), setAiSettings({ apply: 'off' })) : setConfirming(v as 'turn' | 'all'))} />
      </Row>
      {confirming && (
        <Confirm label={t('settings.autoApply')} question={t('settings.autoApplyConfirm')} action={t('common.enable')}
          onCancel={() => setConfirming(null)} onConfirm={() => { setAiSettings({ apply: confirming }); setConfirming(null); }} />
      )}
    </Section>
  );
}

function Connection() {
  const a = aiSettings.value;
  const [token, setToken] = useState(a.token);
  useEffect(() => { ensureStatus(); }, []);
  const labels = statusLabels(aiStatus.value);
  return (
    <Section title={t('settings.connection')} hint={t('settings.connectionHint')}>
      <Row label={t('common.accessToClaude')} hint={t('settings.automaticTheLocalCompanion')}>
        <Seg value={a.prefer} options={[['auto', t('common.automatic')], ['companion', t('common.companion')], ['server', serverName()]]} onChange={(v) => setAiSettings({ prefer: v as typeof a.prefer })} />
      </Row>
      <Row label={t('settings.companionToken')} hint={t('settings.localCompanionCompanionServer', labels)}>
        <div style={{ display: 'flex', gap: 6 }}>
          <div class="field" style={{ width: 200 }}><input type="password" value={token} placeholder={t('common.pairingToken')} onInput={(e) => setToken((e.target as HTMLInputElement).value.trim())} onChange={() => setAiSettings({ token })} /></div>
          <button class="btn sm" onClick={() => { setAiSettings({ token }); refreshStatus(); }}><Icon name="loop" />{t('common.check')}</button>
        </div>
      </Row>
    </Section>
  );
}

// ── the desktop app's storage: where the projects live ───────

function Storage() {
  const [home, setHome] = useState('');
  useEffect(() => { tauri!.core.invoke('desktop_state').then((s) => setHome((s as { home: string }).home)); }, []);
  const pick = async () => {
    try {
      const next = await tauri!.core.invoke('desktop_pick_home') as string | null;
      if (!next) return;
      const state = await tauri!.core.invoke('desktop_set_home', { home: next }) as { home: string };
      setHome(state.home);
      // the lists answer from the new folder from now on: back to the projects
      if (location.pathname !== '/') go('/');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };
  return (
    <Section title={t('settings.storage')} hint={t('settings.storageHint')}>
      <Row label={t('settings.projectsFolder')} hint={t('settings.projectsFolderHint')}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', minWidth: 0 }}>
          <span class="faint mono" style={{ maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={home}>{home}</span>
          <button class="btn sm" onClick={pick}><Icon name="folder" />{t('settings.changeFolder')}</button>
        </div>
      </Row>
    </Section>
  );
}

// ── the version of the app, and its updates ──
function About() {
  const p = prefs.value, found = update.value;
  const [state, setState] = useState<'idle' | 'looking' | 'current' | 'failed'>('idle');
  const [why, setWhy] = useState('');
  const look = async () => {
    setState('looking');
    try {
      const latest = await checkForUpdate();
      update.value = latest;
      setPrefs({ lastUpdateCheck: Date.now() });
      setState(latest ? 'idle' : 'current');
    } catch (e) { setWhy((e as Error).message); setState('failed'); }
  };
  return (
    <Section title={t('settings.about')} hint={t('settings.aboutHint')}>
      <Row label={t('settings.version')} hint={found ? t('settings.updateIs', { version: found.version }) : state === 'current' ? t('update.upToDate') : state === 'failed' ? why : undefined}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span class="mono">{APP_VERSION}</span>
          {found && <a class="btn sm primary" href={downloadOf(found).href} target="_blank" rel="noopener"><Icon name="download" />{downloadOf(found).direct ? t('update.download') : t('update.release')}</a>}
          {platform !== 'android' && <button class="btn sm" disabled={state === 'looking'} onClick={look}><Icon name={state === 'looking' ? 'spinner' : 'search'} />{state === 'looking' ? t('update.checking') : t('settings.checkNow')}</button>}
        </div>
      </Row>
      {platform !== 'android' && (
        <Row label={t('settings.checkUpdates')} hint={t('settings.checkUpdatesHint')} pref="checkUpdates">
          <Toggle on={p.checkUpdates} onChange={(on) => setPrefs({ checkUpdates: on })} />
        </Row>
      )}
      <Row label={t('settings.usageStats')} hint={t('settings.usageStatsHint')}>
        <Toggle on={consent.value} onChange={(on) => void answerConsent(on)} />
      </Row>
    </Section>
  );
}

// ── the menu ─────────────────────────────────────────────────
interface Pane { id: SettingsSection; icon: string; title: () => string; body: FunctionComponent; /** shown only then (a project open) */ when?: () => boolean }
const GROUPS: { title: () => string; panes: Pane[] }[] = [
  // the project's own settings, apart from this computer's (plan S10): they are kept in the project and travel with it
  { title: () => t('settings.groupProject'), panes: [{ id: 'project', icon: 'film', title: () => t('settings.project'), body: ProjectPane, when: () => S.ready.value }] },
  {
    title: () => t('settings.groupEditor'),
    panes: [
      { id: 'appearance', icon: 'palette', title: () => t('settings.appearance'), body: Appearance },
      { id: 'preview', icon: 'eye', title: () => t('common.preview'), body: Preview },
      { id: 'sound', icon: 'audio', title: () => t('settings.sound'), body: Sound },
      { id: 'pictures', icon: 'image', title: () => t('settings.pictures'), body: Pictures },
      { id: 'videos', icon: 'film', title: () => t('settings.videos'), body: Videos },
      { id: 'models', icon: 'download', title: () => t('localModels.title'), body: LocalModels },
      { id: 'plugins', icon: 'code', title: () => t('plugins.title'), body: Plugins },
      { id: 'shortcuts', icon: 'keyboard', title: () => t('shortcuts.title'), body: ShortcutsSettings },
      { id: 'tours', icon: 'help', title: () => t('common.guidedTours'), body: Tours },
      // the computer's app only: the projects live in a folder of this computer (a phone keeps them in the app)
      ...(platform === 'desktop' ? [{ id: 'storage' as SettingsSection, icon: 'folder', title: () => t('settings.storage'), body: Storage }] : []),
    ],
  },
  {
    title: () => t('common.assistant'),
    panes: [
      // an AI to talk with first: the model and the companion come after
      { id: 'providers', icon: 'key', title: () => t('settings.providers'), body: Providers },
      { id: 'model', icon: 'wand', title: () => t('settings.model'), body: Model },
      { id: 'behavior', icon: 'chat', title: () => t('settings.behavior'), body: Behavior },
      { id: 'spending', icon: 'clock', title: () => t('spend.title'), body: Spending },
      { id: 'taste', icon: 'palette', title: () => t('taste.title'), body: TastePane },
      // the local companion is a program of a computer: none on a phone
      ...(platform === 'android' ? [] : [{ id: 'connection' as SettingsSection, icon: 'link', title: () => t('settings.connection'), body: Connection }]),
    ],
  },
  { title: () => t('settings.about'), panes: [{ id: 'about', icon: 'help', title: () => t('settings.about'), body: About }] },
];
const PANES = () => GROUPS.flatMap((g) => g.panes).filter((p) => p.when?.() ?? true);

/** preferences read from a file: applied, the language last (the page reloads on it) */
async function importPrefs() {
  const text = await pickTextFile('application/json,.json');
  if (text === null) return;
  const read = readPreferencesFile(text);
  if (!read) { toast(t('settings.importPrefsFailed'), 'error'); return; }
  const { language, ...rest } = read;
  setPrefs(rest);
  toast(t('settings.importedPrefs'), 'info', 2500);
  if (language) setLanguage(language);
}

export function SettingsDialog() {
  const [query, setQuery] = useState('');
  if (!settingsOpen.value) return null;
  const close = () => { setQuery(''); settingsOpen.value = false; };
  const custom = JSON.stringify({ ...prefs.value, language: 'auto' }) !== JSON.stringify(DEFAULT_PREFERENCES);
  const q = norm(query.trim());
  const panes = PANES(), current = panes.find((p) => p.id === settingsSection.value) ?? panes.find((p) => p.id === 'appearance') ?? panes[0];
  const show = (id: SettingsSection) => { setQuery(''); settingsSection.value = id; };
  return (
    <Modal title={t('common.settings')} onClose={close} wide>
      <div class="modal-body settings">
        <nav class="set-nav">
          <div class="field set-search"><Icon name="search" /><input type="search" value={query} placeholder={t('settings.searchSettings')} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />{query && <button class="icon-btn xs" title={t('settings.clearSearch')} onClick={() => setQuery('')}><Icon name="x" /></button>}</div>
          {GROUPS.filter((g) => g.panes.some((p) => p.when?.() ?? true)).map((g) => (
            <div key={g.title()} class="set-group">
              <div class="set-group-title">{g.title()}</div>
              {g.panes.filter((p) => p.when?.() ?? true).map((p) => (
                <button key={p.id} class={`set-nav-item${!q && p.id === current.id ? ' on' : ''}`} aria-current={!q && p.id === current.id ? 'page' : undefined} onClick={() => show(p.id)}>
                  <Icon name={p.icon} /><span>{p.title()}</span>
                </button>
              ))}
            </div>
          ))}
          <span class="grow" />
          <button class="btn ghost sm" data-prefs-export onClick={() => saveTextFile('tramme-settings.json', preferencesFile(prefs.peek()), 'application/json')} title={t('settings.exportPrefsHint')}><Icon name="download" /><span>{t('settings.exportPrefs')}</span></button>
          <button class="btn ghost sm" data-prefs-import onClick={() => void importPrefs()} title={t('settings.exportPrefsHint')}><Icon name="upload" /><span>{t('settings.importPrefs')}</span></button>
          <button class="btn ghost sm" disabled={!custom} onClick={resetPrefs} title={t('settings.defaultSettings')}><Icon name="undo" /><span>{t('settings.defaultSettings')}</span></button>
        </nav>
        <Search.Provider value={{ query: q, whole: !q }}>
          {q
            // every section, each showing only its matching settings; the empty ones hide (CSS)
            ? <div class="set-pane set-results" data-empty={t('settings.noMatch', { query: query.trim() })}>{panes.map((p) => <p.body key={p.id} />)}</div>
            : <div class="set-pane" key={current.id}><current.body /></div>}
        </Search.Provider>
      </div>
    </Modal>
  );
}
