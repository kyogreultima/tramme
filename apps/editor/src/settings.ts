// Preferences of this machine (kept in the browser, not in the project): how
// much the preview may cost (a powerful computer keeps everything at full
// quality, a modest one lets the preview adapt; exports always render at full
// quality), and how the sound tools work by default.

import { SHORTCUT_PROFILES, type ShortcutProfile, type ShortcutSettings } from './shortcut-profiles.ts';
import { ONION_DEFAULT, type OnionSettings } from './onion.ts';
import { effect, signal } from '@preact/signals';
import { FADE_CURVES, type FadeCurve } from '@tramme/core';
import { MODEL_TASKS, resolveModel, type ModelEntry, type ModelTask } from './models.ts';
import type { DictationSource } from './speech.ts';
import { DEFAULT_THEME, FORMER_PREFERENCES_KEY, GLASS_THEMES, NEWCOMER_VIEW, PREFERENCES_KEY, savedLook, savedTheme, showLook, showTheme, VIEWS, type Accent, type Density, type ThemeId, type View } from './theme/pref.ts';
import { installGlassLight } from './theme/liquid-glass.ts';
import { installRefraction, REFRACTION_KEY, refractionSlow } from './theme/refraction.ts';

export interface Preferences {
  /** interface language: the browser's (French or English), or chosen */
  language: 'auto' | 'fr' | 'en';
  /** the theme: one palette, or as the system says */
  theme: ThemeId;
  /** how the interface works: the studio (the film directed in notes) or the atelier (layers, timeline, inspector) */
  view: View;
  /** how much fits on screen: the rows and fields as drawn, or tighter (plan S11.2) */
  density: Density;
  /** the interface's text, in % of its own size: 90 to 130 */
  textSize: number;
  /** the accent colour: the theme's own, or one of a few checked on every theme (plan S11.3) */
  accent: Accent;
  /** render size while playing, dragging or scrubbing */
  motion: 'auto' | 'full' | 'half' | 'quarter';
  /** render size once still: the size shown on screen, or the composition's full size */
  still: 'display' | 'full';
  /** motion blur in the preview: the document's, at most 4 sub-frames, or none */
  blur: 'document' | 'limited' | 'off';
  /** playback draws the composition's own frames (24, 30 i/s…), as the export, instead of every screen refresh */
  exactFrames: boolean;
  /** dragging the playhead plays a short window of the sound at each step */
  scrubAudio: boolean;
  /** experimental: the whole picture — built-ins, plugins, modifiers, effects, simulations — is evaluated and drawn in the project's sandbox */
  sandboxPreview: boolean;
  /** sound: the level (dB) of the effects the tools place, of the music beds, and how much a music drops under a voice */
  effectsDb: number;
  musicDb: number;
  duckDb: number;
  /** a sound placed on several moments alternates its variants */
  varySounds: boolean;
  /** an animation or a transition taken from the gallery also places its sound (plan F13.2) */
  pairSounds: boolean;
  /** the transition Shift+T and « every cut » put (plan G4): a built-in kind or an effect's type, and its length (s) */
  defaultTransition: string;
  defaultTransitionSeconds: number;
  /** the fade a double-click on a sound clip's edge puts (s), and the shape of the fades added in the timeline (plan M2) */
  fadeSeconds: number;
  fadeCurve: FadeCurve;
  /** how a sound clip shows in the timeline (plan M10): its waveform straight or in decibels, or its spectrogram */
  waveView: 'linear' | 'log' | 'spectrogram';
  /** recording a voice-over (plan M11): the microphone ('' the system's), the browser's noise reduction while recording, seconds of film played before the take starts (0: a count-in) */
  micId: string;
  micNoiseSuppression: boolean;
  preRoll: number;
  /** timecodes at 29.97 and 59.94 drop frame numbers at the minutes, to follow the clock (plan N3) */
  dropFrame: boolean;
  /** the project's script scrolled with the shots while a voice-over records */
  voiceScript: boolean;
  /** family ids the user does not want to hear or see again in searches */
  bannedSounds: string[];
  /** a sound made by a provider (it costs money) waits for the user's yes */
  confirmPaid: boolean;
  /** paid generations a turn of the assistant may make when its changes apply without the user (nothing is asked then) */
  paidPerTurn: number;
  /** ceilings of what the assistant spends (plan R5), 0 for none: tokens a message may take, tokens a project may take, paid generations a project may make */
  capTurnTokens: number;
  capProjectTokens: number;
  capProjectPaid: number;
  /** what the person keeps and refuses is learnt on this device and given to the assistant (plan R9) */
  learnTaste: boolean;
  /** voice-overs: the provider (auto: the first the server has a key for) and the voice ('' for its own) */
  voiceProvider: 'auto' | 'elevenlabs' | 'openai' | 'gemini' | 'hydracept';
  /** the voices the voice-over panel offers first, per provider (none kept: its default list, voice-shortlist.ts) */
  voiceShortlist: Record<string, { id: string; name: string; tone?: 'warm' | 'narrator' | 'lively' | 'soft' | 'clear' }[]>;
  voice: string;
  /** the ElevenLabs voice model ('' for the newest, Eleven v4) */
  voiceModel: string;
  /** what the preview plays at, 0 to 1, and muted; the exports keep the mix as it is */
  previewVolume: number;
  previewMuted: boolean;
  /** the preview plays a video's proxy when it has one (the exports always read the original) */
  proxies: boolean;
  /** while nothing moves, the preview draws ahead the passages too heavy to play live, then plays them back as pictures (prepared.ts) */
  prepare: boolean;
  /** heavy effects worked out at half size while the preview plays (plan H16); exports are always in full */
  lightEffects: boolean;
  /** **bold**, _italic_ and ==highlight== typed in a text made into runs in several styles (plan I3); off by default */
  quickMarks: boolean;
  /** the font families marked as favourites, and the last ones chosen (plan I4) */
  fontFavourites: string[];
  /** the curves of the library kept at hand in the curve editor (plan L1.3) */
  curveFavourites: string[];
  fontRecent: string[];
  /** the model each local tool downloads and runs, per task: a model's id, or 'hub:owner/name'; missing, the default (models.ts) */
  models: Partial<Record<ModelTask, string>>;
  /** installed plugins turned off on this device (their file names) */
  pluginsOff: string[];
  /** what each installed plugin was allowed to reach, one capability at a time (grants.ts) */
  grants: Grant[];
  /** the assistant may start a transcription (a recording is sent to a speech model) without asking, also in a turn left alone */
  assistantTranscribes: boolean;
  /** a video made from a reference goes on without showing its reading first (the outline) */
  acceptReadings: boolean;
  /** the assistant may fetch a real brand's logo, a real person or product from Wikimedia Commons without asking, also in a turn left alone */
  assistantFetchesReal: boolean;
  /** the studio: after an area is drawn, the layers it proposes are confirmed always, only when more than three, or never */
  areaConfirm: 'always' | 'many' | 'never';
  /** look for a newer version on its own, every twelve hours */
  checkUpdates: boolean;
  /** when it looked last (ms), and the newest version the user was told of */
  lastUpdateCheck: number;
  updateNotified: string;
  /** the / menu's commands used last, its first lines when it opens empty (at most six) */
  recentCommands: string[];
  /** the command search's choices made last (Ctrl+K, plan K18), its first lines when it opens empty (at most six) */
  recentSearch: string[];
  /** desktop app: a small floating button over the other apps while Tramme is behind them, with quick suggestions */
  quickLauncher: boolean;
  /** pictures made by a provider: the one by default (auto: the first connected), the quality (auto: the tool's choice), the size at most (small costs less) */
  pictureProvider: 'auto' | 'openai' | 'gemini' | 'zai' | 'hydracept';
  pictureQuality: 'auto' | 'low' | 'medium' | 'high';
  pictureSize: 'small' | 'large';
  /** style frames drawn from a film's directions before it is built: how many (0 turns them off; each is a paid picture) */
  styleFrames: 0 | 2 | 3;
  /** clips made by a provider: the one by default (auto: the first connected), and their length in seconds */
  videoProvider: 'auto' | 'hydracept';
  videoSeconds: 4 | 6 | 8;
  /** where a dictation is transcribed: auto (the server live when it hears, else the downloaded model), the downloaded model (this browser), the companion, or the server */
  dictation: DictationSource;
  /** the dictation's source was picked in the settings (a 'local' saved before 'auto' existed was the default, not a choice) */
  dictationPicked: boolean;
  /** the Tramme logo in a corner of the exported films; only Plus and Pro can turn it off (watermark.ts) */
  watermark: boolean;
  /** the first export carrying the watermark has said why */
  watermarkTold: boolean;
  /** told once what the record button does (plan L5) */
  recordTold: boolean;
  /** the timeline's beat grid: off (0), or one beat in 1, 2 or 4 that keys and cuts snap on (plan L7) */
  beatGrid: 0 | 1 | 2 | 4;
  /** how the timeline follows the playhead while playing: a page at a time, continuously, or not (plan L10) */
  timelineFollow: 'page' | 'smooth' | 'off';
  /** J, K and L play backwards, stop and play forwards faster (plan L10.3); off: J and K go to the keys, L links */
  jklPlayback: boolean;
  /** the onion skin of animated layers: frames shown before and after, frames between them, the nearest one's opacity (plan L11) */
  onion: OnionSettings;
  /** the keys of the commands: a profile close to another editor's and the user's own changes (plan L18) */
  shortcuts: ShortcutSettings;
}

export const DEFAULT_PREFERENCES: Preferences = {
  language: 'auto', theme: DEFAULT_THEME, view: 'studio', density: 'comfortable', textSize: 100, accent: 'theme', motion: 'auto', still: 'display', blur: 'document', exactFrames: true, scrubAudio: true, sandboxPreview: false,
  effectsDb: -8, musicDb: -14, duckDb: -12, varySounds: true, pairSounds: false, defaultTransition: 'crossfade', defaultTransitionSeconds: 0.5, fadeSeconds: 0.5, fadeCurve: 'linear', waveView: 'linear', micId: '', micNoiseSuppression: false, preRoll: 0, voiceScript: true, dropFrame: true, bannedSounds: [], confirmPaid: true, paidPerTurn: 10, capTurnTokens: 0, capProjectTokens: 0, capProjectPaid: 0, learnTaste: true, voiceProvider: 'auto', voiceShortlist: {}, voice: '', voiceModel: '', previewVolume: 1, previewMuted: false, proxies: true, prepare: true, lightEffects: true, quickMarks: false, fontFavourites: [], curveFavourites: [], fontRecent: [], models: {}, pluginsOff: [], grants: [], areaConfirm: 'always', assistantTranscribes: false, assistantFetchesReal: false, acceptReadings: false, checkUpdates: true, lastUpdateCheck: 0, updateNotified: '', recentCommands: [], recentSearch: [], quickLauncher: false,
  pictureProvider: 'auto', pictureQuality: 'auto', pictureSize: 'large', styleFrames: 2,
  videoProvider: 'auto', videoSeconds: 8, dictation: 'auto', dictationPicked: false, watermark: true, watermarkTold: false, recordTold: false, beatGrid: 0, timelineFollow: 'page', jklPlayback: false, onion: ONION_DEFAULT, shortcuts: { profile: 'tramme', keys: {} },
};

// ── themes and views ─────────────────────────────────────────
export { VIEWS, type ThemeId, type View };

/** a theme as the picker shows it: its id and the colours that draw its preview (its name's key lives beside the picker) */
export interface ThemeInfo { id: ThemeId; bg: string; surface: string; text: string; accent: string }
export const THEMES: ThemeInfo[] = [
  { id: 'studio', bg: 'var(--tramme-dark-bg)', surface: 'var(--tramme-dark-surface)', text: 'var(--tramme-dark-text)', accent: 'var(--tramme-dark-accent)' },
  { id: 'obsidian', bg: '#050708', surface: '#0c0f10', text: '#e9eef0', accent: 'var(--tramme-dark-accent)' },
  { id: 'carbon', bg: '#101010', surface: '#191919', text: '#ededed', accent: 'var(--tramme-dark-accent)' },
  { id: 'dusk', bg: '#150f0a', surface: '#1e1812', text: '#f4ebe2', accent: 'var(--tramme-dark-accent)' },
  { id: 'paper', bg: 'var(--tramme-light-bg)', surface: 'var(--tramme-light-surface)', text: 'var(--tramme-light-text)', accent: 'var(--tramme-light-accent)' },
  { id: 'linen', bg: '#f7f3ec', surface: '#fffdf8', text: '#221d14', accent: '#0c7f6b' },
  { id: 'porcelain', bg: '#eef2f6', surface: '#ffffff', text: '#151a21', accent: '#0b7f95' },
  // Frost is switched off in the picker: next to Liquid Glass it reads as the same theme. Its styles stay, Liquid Glass builds on them.
  // { id: 'frost', bg: '#ededee', surface: 'rgba(255, 255, 255, 0.62)', text: '#202023', accent: '#29292c' },
  { id: 'liquid-glass', bg: '#e4e6ea', surface: 'rgba(255, 255, 255, 0.62)', text: '#202023', accent: '#29292c' },
  { id: 'contrast', bg: '#000000', surface: '#161616', text: '#ffffff', accent: '#ffd400' },
  { id: 'system', bg: 'var(--tramme-dark-bg)', surface: 'var(--tramme-dark-surface)', text: 'var(--tramme-dark-text)', accent: 'var(--tramme-dark-accent)' },
];
const VOICE_PROVIDERS = ['auto', 'elevenlabs', 'openai', 'gemini', 'hydracept'] as const;

/** a number kept within its range, the default when it is not one */
const within = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

// what this browser kept under the tool's former name (trame.*) is carried over once
try {
  const old = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).filter((k) => k.startsWith('trame.'));
  for (const k of old) if (localStorage.getItem(`tramme.${k.slice(6)}`) === null) localStorage.setItem(`tramme.${k.slice(6)}`, localStorage.getItem(k)!);
} catch { /* no storage */ }

/** a capability given to an installed plugin (grants.ts): an origin, a provider route, a project path */
export type GrantKind = 'network' | 'provider' | 'files';
export interface Grant { plugin: string; kind: GrantKind; target: string; at: number }
const isGrant = (x: unknown): x is Grant => {
  const g = x as Grant;
  return !!g && typeof g === 'object' && typeof g.plugin === 'string' && ['network', 'provider', 'files'].includes(g.kind) && typeof g.target === 'string' && Number.isFinite(g.at);
};

function load(): Preferences {
  // the preferences kept under the tool's former name are taken over
  try {
    const raw = localStorage.getItem(PREFERENCES_KEY) ?? localStorage.getItem(FORMER_PREFERENCES_KEY);
    // someone who has never been here starts in the simple view (plan S6.1), kept so it stays theirs until they choose
    if (raw === null) {
      try { localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ view: NEWCOMER_VIEW })); } catch { /* private mode */ }
      return checked({ view: NEWCOMER_VIEW });
    }
    return checked(JSON.parse(raw));
  } catch { return { ...DEFAULT_PREFERENCES }; }
}

/** saved preferences (this browser's, the account's) made whole: each value checked, the defaults where one is missing */
export function checked(saved: Partial<Preferences>): Preferences {
  try {
    const p = { ...DEFAULT_PREFERENCES, ...saved };
    if (!['auto', 'full', 'half', 'quarter'].includes(p.motion)) p.motion = DEFAULT_PREFERENCES.motion;
    if (!['display', 'full'].includes(p.still)) p.still = DEFAULT_PREFERENCES.still;
    if (!['document', 'limited', 'off'].includes(p.blur)) p.blur = DEFAULT_PREFERENCES.blur;
    p.exactFrames = p.exactFrames !== false;
    p.scrubAudio = p.scrubAudio !== false;
    p.sandboxPreview = p.sandboxPreview === true;
    // the theme preference: the former mode + per-mode themes collapse into one theme
    p.theme = savedTheme(saved);
    Object.assign(p, savedLook(p));
    // the former display modes (editor, cinema, conversation) gave way to the views: the studio first
    delete (p as Partial<Preferences> & { display?: unknown }).display;
    if (!VIEWS.includes(p.view)) p.view = DEFAULT_PREFERENCES.view;
    if (!['auto', 'fr', 'en'].includes(p.language)) p.language = DEFAULT_PREFERENCES.language;
    const d = DEFAULT_PREFERENCES;
    p.effectsDb = within(p.effectsDb, d.effectsDb, -40, 12);
    p.musicDb = within(p.musicDb, d.musicDb, -40, 12);
    p.duckDb = within(p.duckDb, d.duckDb, -40, -1);
    p.previewVolume = within(p.previewVolume, d.previewVolume, 0, 1);
    p.varySounds = p.varySounds !== false;
    p.learnTaste = p.learnTaste !== false;
    p.pairSounds = p.pairSounds === true;
    if (typeof p.defaultTransition !== 'string' || !p.defaultTransition) p.defaultTransition = d.defaultTransition;
    p.defaultTransitionSeconds = within(p.defaultTransitionSeconds, d.defaultTransitionSeconds, 0.04, 10);
    p.fadeSeconds = within(p.fadeSeconds, d.fadeSeconds, 0.01, 10);
    if (!FADE_CURVES.includes(p.fadeCurve)) p.fadeCurve = d.fadeCurve;
    if (!['linear', 'log', 'spectrogram'].includes(p.waveView)) p.waveView = d.waveView;
    if (typeof p.micId !== 'string') p.micId = d.micId;
    p.micNoiseSuppression = p.micNoiseSuppression === true;
    p.preRoll = within(p.preRoll, d.preRoll, 0, 10);
    p.voiceScript = p.voiceScript !== false;
    p.dropFrame = p.dropFrame !== false;
    p.bannedSounds = Array.isArray(p.bannedSounds) ? [...new Set(p.bannedSounds.filter((x) => typeof x === 'string'))] : [];
    p.confirmPaid = p.confirmPaid !== false;
    p.paidPerTurn = Math.round(within(p.paidPerTurn, d.paidPerTurn, 0, 100));
    p.capTurnTokens = Math.round(within(p.capTurnTokens, d.capTurnTokens, 0, 100_000_000));
    p.capProjectTokens = Math.round(within(p.capProjectTokens, d.capProjectTokens, 0, 10_000_000_000));
    p.capProjectPaid = Math.round(within(p.capProjectPaid, d.capProjectPaid, 0, 100_000));
    p.previewMuted = p.previewMuted === true;
    if (!VOICE_PROVIDERS.includes(p.voiceProvider)) p.voiceProvider = d.voiceProvider;
    if (typeof p.voice !== 'string') p.voice = d.voice;
    p.voiceShortlist = p.voiceShortlist && typeof p.voiceShortlist === 'object' && !Array.isArray(p.voiceShortlist)
      ? Object.fromEntries(Object.entries(p.voiceShortlist).filter(([, l]) => Array.isArray(l)).map(([k, l]) => [k, l.filter((v) => v && typeof v.id === 'string' && typeof v.name === 'string').slice(0, 10)]))
      : {};
    if (typeof p.voiceModel !== 'string') p.voiceModel = d.voiceModel;
    p.proxies = p.proxies !== false;
    p.prepare = p.prepare !== false;
    p.lightEffects = p.lightEffects !== false;
    p.quickMarks = p.quickMarks === true;
    p.fontFavourites = Array.isArray(p.fontFavourites) ? p.fontFavourites.filter((x) => typeof x === 'string').slice(0, 24) : [];
    p.curveFavourites = Array.isArray(p.curveFavourites) ? p.curveFavourites.filter((x) => typeof x === 'string').slice(0, 24) : [];
    p.fontRecent = Array.isArray(p.fontRecent) ? p.fontRecent.filter((x) => typeof x === 'string').slice(0, 8) : [];
    const models = p.models && typeof p.models === 'object' ? p.models : {};
    p.models = Object.fromEntries(MODEL_TASKS.filter((k) => typeof models[k] === 'string').map((k) => [k, models[k]]));
    p.pluginsOff = Array.isArray(p.pluginsOff) ? p.pluginsOff.filter((x) => typeof x === 'string') : [];
    p.grants = Array.isArray(p.grants) ? p.grants.filter(isGrant).slice(0, 500) : [];
    p.areaConfirm = p.areaConfirm === 'many' || p.areaConfirm === 'never' ? p.areaConfirm : 'always';
    p.assistantTranscribes = p.assistantTranscribes === true;
    p.acceptReadings = p.acceptReadings === true;
    p.assistantFetchesReal = p.assistantFetchesReal === true;
    p.checkUpdates = p.checkUpdates !== false;
    p.lastUpdateCheck = Number.isFinite(p.lastUpdateCheck) ? p.lastUpdateCheck : 0;
    p.updateNotified = typeof p.updateNotified === 'string' ? p.updateNotified : '';
    p.quickLauncher = p.quickLauncher === true;
    p.recentCommands = Array.isArray(p.recentCommands) ? p.recentCommands.filter((x) => typeof x === 'string').slice(0, 6) : [];
    p.recentSearch = Array.isArray(p.recentSearch) ? p.recentSearch.filter((x) => typeof x === 'string').slice(0, 6) : [];
    if (!['auto', 'openai', 'gemini', 'zai', 'hydracept'].includes(p.pictureProvider)) p.pictureProvider = DEFAULT_PREFERENCES.pictureProvider;
    if (!['auto', 'low', 'medium', 'high'].includes(p.pictureQuality)) p.pictureQuality = DEFAULT_PREFERENCES.pictureQuality;
    if (!['small', 'large'].includes(p.pictureSize)) p.pictureSize = DEFAULT_PREFERENCES.pictureSize;
    if (![0, 2, 3].includes(Number(p.styleFrames))) p.styleFrames = DEFAULT_PREFERENCES.styleFrames;
    else p.styleFrames = Number(p.styleFrames) as Preferences['styleFrames'];
    if (!['auto', 'hydracept'].includes(p.videoProvider)) p.videoProvider = DEFAULT_PREFERENCES.videoProvider;
    const seconds = Number(p.videoSeconds);
    p.videoSeconds = ([4, 6, 8] as number[]).includes(seconds)
      ? seconds as Preferences['videoSeconds']
      : DEFAULT_PREFERENCES.videoSeconds;
    const sc = p.shortcuts as Partial<ShortcutSettings> | undefined;
    p.shortcuts = {
      profile: SHORTCUT_PROFILES.includes(sc?.profile as ShortcutProfile) ? sc!.profile as ShortcutProfile : 'tramme',
      keys: sc?.keys && typeof sc.keys === 'object' ? Object.fromEntries(Object.entries(sc.keys).filter(([k, v]) => typeof k === 'string' && typeof v === 'string' && v.length <= 40)) : {},
    };
    p.dictationPicked = p.dictationPicked === true;
    if (!['auto', 'local', 'companion', 'server'].includes(p.dictation) || (p.dictation === 'local' && !p.dictationPicked)) p.dictation = DEFAULT_PREFERENCES.dictation;
    return p;
  } catch { return { ...DEFAULT_PREFERENCES }; }
}

export const prefs = signal<Preferences>(load());

/** the preferences as another window of the app saved them (the quick bubble follows the main window's theme) */
export function reloadPrefs() { prefs.value = load(); }

export function setPrefs(patch: Partial<Preferences>) {
  prefs.value = { ...prefs.peek(), ...patch };
  try { localStorage.setItem(PREFERENCES_KEY, JSON.stringify(prefs.peek())); } catch { /* private mode: for this session only */ }
}

/** the model a local tool runs for a task on this computer */
export const chosenModel = (task: ModelTask): ModelEntry => resolveModel(task, prefs.peek().models[task]);

/** a command of the / menu (or a choice of the command search) was used: it opens the menu first, at most six kept */
export function commandUsed(name: string, list: 'recentCommands' | 'recentSearch' = 'recentCommands') {
  const rec = prefs.peek()[list], next = [name, ...rec.filter((n) => n !== name)].slice(0, 6);
  if (next.some((n, i) => n !== rec[i])) setPrefs({ [list]: next });
}

/** back to the defaults; the language stays as chosen */
export function resetPrefs() { setPrefs({ ...DEFAULT_PREFERENCES, language: prefs.peek().language }); }

// ── the preferences kept in a file and read back (plan S10) ──
/**
 * What a preferences file leaves out: what only records what happened (last looked, last used, told once), and the
 * choices about money and permissions (what a plugin may reach, paid generations, what the assistant may do alone),
 * which are made here and never read from a file someone may have sent.
 */
export const NOT_IN_FILE: readonly (keyof Preferences)[] = [
  'lastUpdateCheck', 'updateNotified', 'recentCommands', 'recentSearch', 'fontRecent', 'watermarkTold', 'recordTold', 'dictationPicked',
  'grants', 'confirmPaid', 'paidPerTurn', 'capTurnTokens', 'capProjectTokens', 'capProjectPaid', 'learnTaste', 'assistantTranscribes', 'assistantFetchesReal', 'acceptReadings',
];
const keptInFile = (p: Partial<Preferences>) => Object.fromEntries(Object.entries(p).filter(([k]) => !NOT_IN_FILE.includes(k as keyof Preferences))) as Partial<Preferences>;
export const preferencesFile = (p: Preferences) => JSON.stringify({ kind: 'tramme-preferences', version: 1, preferences: keptInFile(p) }, null, 2);
/** the preferences a file holds, checked as the ones kept in this browser are, without what a file never sets; null when it holds none */
export function readPreferencesFile(text: string): Partial<Preferences> | null {
  try {
    const j = JSON.parse(text) as { kind?: unknown; preferences?: unknown };
    if (j.kind !== 'tramme-preferences' || !j.preferences || typeof j.preferences !== 'object' || Array.isArray(j.preferences)) return null;
    const read = keptInFile(j.preferences as Partial<Preferences>);
    // each value checked as the browser's own are (an unknown one falls back to the default), then only what the file named
    const all = checked({ ...prefs.peek(), ...read });
    return Object.fromEntries(Object.keys(read).filter((k) => k in DEFAULT_PREFERENCES).map((k) => [k, all[k as keyof Preferences]])) as Partial<Preferences>;
  } catch { return null; }
}

/** another language: the page reloads, so every text (menus, tours) follows */
export function setLanguage(language: Preferences['language']) {
  if (language === prefs.peek().language) return;
  setPrefs({ language });
  location.reload();
}

// ── theme ────────────────────────────────────────────────────
const lightQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: light)') : null;
const systemLight = signal(lightQuery?.matches ?? false);
lightQuery?.addEventListener('change', (e) => { systemLight.value = e.matches; });

/** the theme on the page: data-theme and data-view on <html>, read by the stylesheet's tokens */
let lastView = '';
effect(() => {
  if (typeof document === 'undefined') return;
  const p = prefs.value;
  showLook(document, p, showTheme(document, p.theme, p.view, systemLight.value));
  // another view changes the size of the stage without a window resize: the viewport re-measures on this
  if (lastView && lastView !== p.view) window.dispatchEvent(new Event('resize'));
  lastView = p.view;
});

/** Dispose lighting listeners as soon as this theme is no longer selected. */
effect(() => {
  if (typeof document !== 'undefined' && GLASS_THEMES.includes(prefs.value.theme)) return installGlassLight(document);
});

/** the bend left off on this computer: it cost the interface too many frames (plan S11.1); the frosted look stays */
export const refractionOff = signal(typeof localStorage !== 'undefined' && refractionSlow(localStorage));
/** measure again, from the appearance settings */
export function retryRefraction() {
  try { localStorage.removeItem(REFRACTION_KEY); } catch { /* nothing kept */ }
  refractionOff.value = false;
}

/** Liquid Glass alone bends the picture behind its surfaces, where this computer draws it fast enough. */
effect(() => {
  if (typeof document !== 'undefined' && prefs.value.theme === 'liquid-glass' && !refractionOff.value) return installRefraction(document, () => { refractionOff.value = true; });
});

/** the settings dialog, opened from the top bar, the home screen or Ctrl+, */
export const settingsOpen = signal(false);

export type SettingsSection = 'project' | 'plugins' | 'shortcuts' | 'appearance' | 'preview' | 'sound' | 'pictures' | 'videos' | 'models' | 'tours' | 'storage' | 'model' | 'providers' | 'behavior' | 'spending' | 'taste' | 'connection' | 'about';
/** the section shown: the last one opened, or the one asked for */
export const settingsSection = signal<SettingsSection>('appearance');
export function openSettings(section?: SettingsSection) {
  if (section) settingsSection.value = section;
  settingsOpen.value = true;
}
