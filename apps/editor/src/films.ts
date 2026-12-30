// Film templates (plan S1): a whole short film a beginner fills in, made by reviewed code from the pieces the
// editor already has (a kit for the look, an introduction, title cards, recipes, an end screen), laid one after
// the other on one composition, in 16:9, 9:16 or 1:1. Its words are placeholders in the person's language, its
// music is synthesised when the project is made (music.ts), and nothing in it is a brand, a face or a picture
// with doubtful rights: the only picture is a plain geometric mark standing for a logo.

import { applyOps, pointer, stringifyDoc, type Op, type Registry, type ToolContext, type TrammeDoc } from '@tramme/core';
import { DOCUMENT, MANIFEST, newProject, packProject } from '@tramme/project';
import { cardOps, type CardFields } from './title-cards.ts';
import { INTROS, introOps } from './intros.ts';
import { endScreenOps, type EndFields } from './end-screens.ts';
import { musicWav, type Mood } from './music.ts';
import { t } from './i18n/index.ts';

export type FilmFormat = '16:9' | '9:16' | '1:1';
export const FILM_FORMATS: Record<FilmFormat, [number, number]> = { '16:9': [1920, 1080], '9:16': [1080, 1920], '1:1': [1080, 1080] };

/** what a film is for, the order of the home screen's shelves */
export type FilmUsage = 'sell' | 'inform' | 'people' | 'celebrate';
export const FILM_USAGES: FilmUsage[] = ['sell', 'inform', 'people', 'celebrate'];

/** the film being built when a scene is laid: the document so far, where the scene starts, how long it lasts */
export interface SceneContext { doc: TrammeDoc; reg: Registry; at: number; seconds: number }
export interface FilmScene { seconds: number; build(c: SceneContext): Op[] | Promise<Op[]> }

export interface FilmTemplate {
  id: string;
  /** its name and what it is for, in the person's language */
  title: () => string;
  description: () => string;
  usage: FilmUsage;
  /** the kit that gives the look, and its version */
  kit: string;
  scheme: 'light' | 'dark';
  mood: Mood;
  /** a moment that shows the film well, for its still on the home screen */
  still?: number;
  /** a plain mark stands for the logo (the person puts theirs in its place) */
  logo?: boolean;
  scenes: () => FilmScene[];
}

const LOGO = 'logo';
/** a plain mark for the logo: two rounded shapes, no letters, nothing that looks like a real brand */
export const LOGO_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect x="56" y="56" width="400" height="400" rx="120" fill="#2EC4B6"/><circle cx="256" cy="256" r="104" fill="#0D1117"/><circle cx="256" cy="256" r="44" fill="#FFFFFF"/></svg>';


// ── the pieces a scene is made of ─────────────────────────────
/** an introduction, its own length */
export const intro = (id: string, fields: () => CardFields & { logo?: string }): FilmScene => ({
  seconds: INTROS.find((x) => x.id === id)?.duration ?? 4,
  build: (c) => introOps(c.doc, c.doc.root, c.reg, id, fields(), c.at).ops,
});
/** a title card held `seconds` */
export const card = (id: string, seconds: number, fields: () => CardFields): FilmScene => ({
  seconds,
  build: (c) => cardOps(c.doc, c.doc.root, c.reg, id, fields(), c.at, c.seconds).ops,
});
/** a figure that counts down a step a second, set as the slammed figure card: its figure a rolling counter, one card and not one per number (plan S1.1) */
export const counting = (from: number, to: number, fields: () => CardFields): FilmScene => ({
  seconds: from - to + 1,
  build: (c) => {
    const ease: [number, number, number, number] = [0.65, 0, 0.35, 1], steps = from - to, keys: { t: number; v: number; ease?: typeof ease | 'hold' }[] = [{ t: c.at, v: 0, ease: 'hold' }];
    // each second the figure holds, then rolls to the next in its last quarter
    for (let k = 1; k <= steps; k++) keys.push({ t: +(c.at + k - 0.25).toFixed(3), v: (k - 1) / steps, ease }, { t: +(c.at + k).toFixed(3), v: k / steps, ease: 'hold' });
    return cardOps(c.doc, c.doc.root, c.reg, 'stat-slam', { ...fields(), value: String(from) }, c.at, c.seconds).ops.map((o) => {
      const layer = o.op === 'add' && /-value$/.test(o.path) ? (o.value as { type: string; transform: { position: [number, number] }; props: Record<string, unknown> }) : undefined;
      if (!layer || layer.type !== 'text') return o;
      const { text: _text, baseline: _baseline, ...type } = layer.props, size = type.size as number;
      // the counter stands on its baseline, the card's text hangs from its top: moved down by the counter's window top
      return { ...o, value: { ...layer, type: 'text.counter', transform: { ...layer.transform, position: [layer.transform.position[0], Math.round(layer.transform.position[1] + size * 0.86)] }, props: { ...type, from: String(from), to: String(to), direction: 'down', turns: 0, progress: { $k: keys } } } };
    });
  },
});
/** an end screen held `seconds` (5 at least) */
export const ending = (id: string, seconds: number, fields: () => EndFields): FilmScene => ({
  seconds: Math.max(5, seconds),
  build: (c) => endScreenOps(c.doc, c.doc.root, c.reg, id, fields(), c.at, Math.max(5, c.seconds)).ops,
});
/** one of the editor's recipes (a tool of the "/" menu), at the scene's start */
export const recipe = (name: string, seconds: number, input: (c: SceneContext) => Record<string, unknown>): FilmScene => ({
  seconds,
  build: async (c) => ((await c.reg.tool(name).tool.run(input(c), toolContext(c.doc, c.reg, c.at))) as { ops: Op[] }).ops,
});

const toolContext = (doc: TrammeDoc, reg: Registry, time: number): ToolContext => ({
  doc, compId: doc.root, time, selection: [], registry: reg,
  assetUrl: () => '', readText: async () => null, files: async () => [], writeFile: async (p: string) => p,
} as unknown as ToolContext);

// ── the templates ─────────────────────────────────────────────
export const FILMS: FilmTemplate[] = [
  {
    id: 'launch', title: () => t('films.launch.title'), description: () => t('films.launch.description'), usage: 'sell', kit: 'tech', scheme: 'dark', mood: 'drive', still: 5,
    scenes: () => [
      intro('title-sweep', () => ({ text: t('films.launch.name'), subtitle: t('films.launch.tagline') })),
      card('list-ticks', 4.5, () => ({ text: t('films.launch.why'), items: [t('films.launch.feature1'), t('films.launch.feature2'), t('films.launch.feature3')].join('\n') })),
      card('stat-big', 3.5, () => ({ value: t('films.launch.figure'), text: t('films.launch.figureText') })),
      ending('links-list', 5, () => ({ text: t('films.launch.available'), items: [t('films.launch.link1'), t('films.launch.link2')].join('\n') })),
    ],
  },
  {
    id: 'quote', title: () => t('films.quote.title'), description: () => t('films.quote.description'), usage: 'inform', kit: 'editorial', scheme: 'light', mood: 'calm', still: 3.5,
    scenes: () => [
      card('quote-big', 7, () => ({ text: t('films.quote.quote'), author: t('films.quote.author') })),
      card('open-kicker', 3, () => ({ kicker: t('films.quote.kicker'), text: t('films.quote.source') })),
    ],
  },
  {
    id: 'countdown', title: () => t('films.countdown.title'), description: () => t('films.countdown.description'), usage: 'celebrate', kit: 'neon', scheme: 'dark', mood: 'tense', still: 1.5,
    scenes: () => [
      card('open-kicker', 2.5, () => ({ kicker: t('films.countdown.kicker'), text: t('films.countdown.title') })),
      counting(3, 1, () => ({ text: t('films.countdown.left') })),
      card('open-giant', 3, () => ({ text: t('films.countdown.now') })),
    ],
  },
  {
    id: 'logo', title: () => t('films.logo.title'), description: () => t('films.logo.description'), usage: 'celebrate', kit: 'punchy', scheme: 'dark', mood: 'festive', still: 2.5, logo: true,
    scenes: () => [
      intro('logo-pop', () => ({ text: t('films.logo.name'), subtitle: t('films.logo.tagline'), logo: LOGO })),
      ending('thanks-logo', 5, () => ({ text: t('films.logo.tagline'), logo: LOGO })),
    ],
  },
];

/** a template's length: its scenes one after the other */
export const filmSeconds = (f: FilmTemplate) => +f.scenes().reduce((a, s) => a + s.seconds, 0).toFixed(3);

/** the mood's music lies under the whole film, faded at both ends */
const MUSIC = 'music';

/**
 * A template made into a film of a format: a new document, the kit's look, each scene laid after the one before
 * (its layers kept within its time), the logo's mark and the music's layer. The music's file itself is made by
 * filmFiles (it needs the browser's audio).
 */
export async function buildFilm(f: FilmTemplate, format: FilmFormat, reg: Registry): Promise<TrammeDoc> {
  const [width, height] = FILM_FORMATS[format];
  const scenes = f.scenes(), total = +scenes.reduce((a, s) => a + s.seconds, 0).toFixed(3);
  let { doc } = newProject({ name: f.title(), width, height, fps: 30, duration: total });
  doc.meta = { ...doc.meta, description: f.description(), ...(f.still !== undefined ? { thumbnailTime: f.still } : {}) };
  if (f.logo) doc.assets[LOGO] = { type: 'image', src: 'assets/logo.svg', name: t('films.logoName') };
  const apply = (ops: Op[]) => { doc = applyOps(doc, ops).doc; };
  apply(((await reg.tool('kit').tool.run({ kit: f.kit, scheme: f.scheme }, toolContext(doc, reg, 0))) as { ops: Op[] }).ops);
  // a soft light in the accent colour behind everything, breathing slowly: the film never sits still, whatever the scenes hold
  const glow = Math.round(Math.max(width, height) * 1.1), breath: { t: number; v: [number, number]; ease: [number, number, number, number] }[] = [];
  for (let k = 0, time = 0; time <= total + 1e-6; k++, time = Math.min(total, +(k * 3).toFixed(3))) {
    const v = k % 2 ? 1.14 : 1;
    breath.push({ t: time, v: [v, v], ease: [0.37, 0, 0.63, 1] });
    if (time >= total) break;
  }
  doc.compositions[doc.root].layers.ambient = {
    type: 'shape.ellipse', name: t('films.ambient'), in: 0, out: total,
    transform: { position: [Math.round(width * 0.7), Math.round(height * 0.32)], scale: { $k: breath }, opacity: 0.3 },
    props: { size: [glow, glow], fill: { type: 'radial', center: [0, 0], radius: glow / 2, stops: [[0, '@accent'], [1, '@plate']] } },
  } as never;
  doc.compositions[doc.root].order = ['ambient', ...doc.compositions[doc.root].order];
  let at = 0;
  for (const scene of scenes) {
    const before = new Set(Object.keys(doc.compositions[doc.root].layers));
    apply(await scene.build({ doc, reg, at, seconds: scene.seconds }));
    // the scene's layers kept within its time: none spills into the next scene
    const end = +(at + scene.seconds).toFixed(3), c = doc.compositions[doc.root];
    const clamp: Op[] = [];
    for (const [id, l] of Object.entries(c.layers)) {
      if (before.has(id) || l.type === 'audio') continue;
      if (l.out === undefined || l.out > end) clamp.push({ op: l.out === undefined ? 'add' : 'replace', path: pointer('compositions', doc.root, 'layers', id, 'out'), value: end });
    }
    apply(clamp);
    at = end;
  }
  doc.assets[MUSIC] = { type: 'audio', src: `assets/music/${f.mood}.wav`, name: t('films.musicName') };
  const c = doc.compositions[doc.root];
  c.layers[MUSIC] = { type: 'audio', name: t('films.musicName'), in: 0, out: total, props: { audio: MUSIC, gain: -8, fadeIn: 0.3, fadeOut: 1.5 } } as never;
  c.order = [MUSIC, ...c.order.filter((id) => id !== MUSIC)];
  return doc;
}

/** the film as the home screen previews it: no music (silent, nothing to synthesise), the logo inline (no project to read it from) */
export async function previewFilm(f: FilmTemplate, format: FilmFormat, reg: Registry): Promise<TrammeDoc> {
  const doc = await buildFilm(f, format, reg), c = doc.compositions[doc.root];
  delete doc.assets[MUSIC];
  delete c.layers[MUSIC];
  c.order = c.order.filter((id) => id !== MUSIC);
  if (doc.assets[LOGO]) doc.assets[LOGO] = { ...doc.assets[LOGO], src: `data:image/svg+xml;utf8,${encodeURIComponent(LOGO_SVG)}` };
  return doc;
}

/** a template's project as files, its music synthesised: the archive the home screen imports */
export async function filmArchive(f: FilmTemplate, format: FilmFormat, reg: Registry): Promise<Blob> {
  const doc = await buildFilm(f, format, reg);
  const root = doc.compositions[doc.root];
  const { manifest } = newProject({ name: f.title(), width: root.width, height: root.height, fps: root.fps, duration: root.duration });
  const files = new Map<string, Uint8Array>();
  const text = (s: string) => new TextEncoder().encode(s);
  files.set(MANIFEST, text(JSON.stringify(manifest, null, 2)));
  files.set(DOCUMENT, text(stringifyDoc(doc)));
  files.set(`assets/music/${f.mood}.wav`, await musicWav(f.mood, root.duration, FILMS.indexOf(f) + 1));
  if (f.logo) files.set('assets/logo.svg', text(LOGO_SVG));
  return new Blob([packProject(files) as BlobPart]);
}
