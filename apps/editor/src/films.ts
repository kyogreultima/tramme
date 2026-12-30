// Film templates (plan S1): a whole short film a beginner fills in, made by reviewed code from the pieces the
// editor already has (a kit for the look, an introduction, title cards, recipes, an end screen), laid one after
// the other on one composition, in 16:9, 9:16 or 1:1. Its words are placeholders in the person's language, its
// music is synthesised when the project is made (music.ts), and nothing in it is a brand, a face or a picture
// with doubtful rights: its pictures are flat drawings of what each slot is for (film-pictures.ts), and its logo
// a plain geometric mark.

import { applyOps, pointer, stringifyDoc, type Marker, type Op, type Registry, type ToolContext, type TrammeDoc } from '@tramme/core';
import { DOCUMENT, MANIFEST, newProject, packProject } from '@tramme/project';
import { cardOps, type CardFields } from './title-cards.ts';
import { INTROS, introOps } from './intros.ts';
import { endScreenOps, type EndFields } from './end-screens.ts';
import { musicWav, type Mood } from './music.ts';
import { derivedFields } from './template-fields.ts';
import { pictureId, picturePath, pictureSvg, PICTURE_H, PICTURE_W, type PictureKind } from './film-pictures.ts';
import { t, tr } from './i18n/index.ts';

export type FilmFormat = '16:9' | '9:16' | '1:1';
export const FILM_FORMATS: Record<FilmFormat, [number, number]> = { '16:9': [1920, 1080], '9:16': [1080, 1920], '1:1': [1080, 1080] };

/** what a film is for, the order of the home screen's shelves */
export type FilmUsage = 'sell' | 'inform' | 'people' | 'celebrate';
export const FILM_USAGES: FilmUsage[] = ['sell', 'inform', 'people', 'celebrate'];

/** the film being built when a scene is laid: the document so far, where the scene starts, how long it lasts */
export interface SceneContext { doc: TrammeDoc; reg: Registry; at: number; seconds: number }
/** what a scene is and how it is made, said by a marker of an example's timeline (plan S7) */
export interface SceneNote { label: string; text: string }
export interface FilmScene {
  seconds: number;
  build(c: SceneContext): Op[] | Promise<Op[]>;
  note?: (reg: Registry) => SceneNote;
  /** the scenes it lays one after the other, each with its own note (the voice wave's) */
  parts?: FilmScene[];
}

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
  /** the drawings standing for the person's pictures, in the order the film shows them */
  pictures?: PictureKind[];
  scenes: () => FilmScene[];
}

const LOGO = 'logo';
/** a plain mark for the logo: two rounded shapes, no letters, nothing that looks like a real brand */
export const LOGO_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect x="56" y="56" width="400" height="400" rx="120" fill="#2EC4B6"/><circle cx="256" cy="256" r="104" fill="#0D1117"/><circle cx="256" cy="256" r="44" fill="#FFFFFF"/></svg>';


// ── the pieces a scene is made of ─────────────────────────────
/** an introduction, its own length */
export const intro = (id: string, fields: () => CardFields & { logo?: string }): FilmScene => ({
  seconds: INTROS.find((x) => x.id === id)?.duration ?? 4,
  note: () => ({ label: t('films.notes.intro'), text: t('films.notes.introText', { id }) }),
  build: (c) => introOps(c.doc, c.doc.root, c.reg, id, fields(), c.at, { samples: false }).ops,
});
/** a title card held `seconds`, showing only the words given (no sample words of the card in a field left out) */
export const card = (id: string, seconds: number, fields: () => CardFields): FilmScene => ({
  seconds,
  note: () => ({ label: t('films.notes.card'), text: t('films.notes.cardText', { id, seconds }) }),
  build: (c) => cardOps(c.doc, c.doc.root, c.reg, id, fields(), c.at, c.seconds, { samples: false }).ops,
});
/** a figure that counts down a step a second, set as the slammed figure card: its figure a rolling counter, one card and not one per number (plan S1.1) */
export const counting = (from: number, to: number, fields: () => CardFields): FilmScene => ({
  seconds: from - to + 1,
  note: () => ({ label: t('films.notes.counting'), text: t('films.notes.countingText', { from, to }) }),
  build: (c) => {
    const ease: [number, number, number, number] = [0.65, 0, 0.35, 1], steps = from - to, keys: { t: number; v: number; ease?: typeof ease | 'hold' }[] = [{ t: c.at, v: 0, ease: 'hold' }];
    // each second the figure holds, then rolls to the next in its last quarter
    for (let k = 1; k <= steps; k++) keys.push({ t: +(c.at + k - 0.25).toFixed(3), v: (k - 1) / steps, ease }, { t: +(c.at + k).toFixed(3), v: k / steps, ease: 'hold' });
    return cardOps(c.doc, c.doc.root, c.reg, 'stat-slam', { ...fields(), value: String(from) }, c.at, c.seconds, { samples: false }).ops.map((o) => {
      const layer = o.op === 'add' && /-value$/.test(o.path) ? (o.value as { type: string; transform: { position: [number, number] }; props: Record<string, unknown> }) : undefined;
      if (!layer || layer.type !== 'text') return o;
      const { text: _text, baseline: _baseline, ...type } = layer.props, size = type.size as number;
      // the counter stands on its baseline, the card's text hangs from its top: moved down by the counter's window top
      return { ...o, value: { ...layer, type: 'text.counter', transform: { ...layer.transform, position: [layer.transform.position[0], Math.round(layer.transform.position[1] + size * 0.86)] }, props: { ...type, from: String(from), to: String(to), direction: 'down', turns: 0, progress: { $k: keys } } } };
    });
  },
});
/** two to four of the template's pictures at once, their panels sliding in one after the other (the split screen recipe) */
export const shots = (seconds: number, kinds: PictureKind[], layout: 'auto' | 'grid' = 'auto'): FilmScene => ({
  ...recipe('split-screen', seconds, (c) => {
    const comp = c.doc.compositions[c.doc.root];
    return { assets: kinds.map(pictureId), layout, gap: Math.round(Math.min(comp.width, comp.height) * 0.02), radius: 18, at: c.at, duration: c.seconds };
  }),
  note: () => ({ label: t('films.notes.shots'), text: t('films.notes.shotsText', { n: kinds.length }) }),
});
/** one picture filling the frame, pushed in slowly (eased both ends, never at a constant speed) */
export const picture = (kind: PictureKind, seconds: number): FilmScene => ({
  seconds,
  note: () => ({ label: t('films.notes.picture'), text: t('films.notes.pictureText') }),
  build: (c) => {
    const comp = c.doc.compositions[c.doc.root], id = `${pictureId(kind)}-shot`, end = +(c.at + c.seconds).toFixed(3);
    const cover = Math.max(comp.width / PICTURE_W, comp.height / PICTURE_H), size: [number, number] = [Math.round(PICTURE_W * cover), Math.round(PICTURE_H * cover)];
    const ease: [number, number, number, number] = [0.45, 0, 0.55, 1];
    const layer = {
      type: 'image', name: t('films.pictureShot'), in: c.at, out: end,
      transform: { position: [comp.width / 2, comp.height / 2], scale: { $k: [{ t: c.at, v: [1, 1], ease }, { t: end, v: [1.08, 1.08] }] }, opacity: { $k: [{ t: c.at, v: 0, ease: [0.25, 0.1, 0.25, 1] }, { t: +(c.at + 0.4).toFixed(3), v: 1 }] } },
      props: { image: pictureId(kind), size, fit: 'cover' },
    };
    return [{ op: 'add', path: pointer('compositions', c.doc.root, 'layers', id), value: layer }, { op: 'add', path: pointer('compositions', c.doc.root, 'order', '-'), value: id }] as Op[];
  },
});
/** scenes laid one after the other with a sound wave running along the foot of the frame under all of them: a voice made visible (a podcast,
 * an interview), there from just after the first scene's words, its height breathing, its run starting gently */
export const withWave = (scenes: FilmScene[]): FilmScene => ({
  seconds: +scenes.reduce((a, x) => a + x.seconds, 0).toFixed(3),
  note: () => ({ label: t('films.notes.wave'), text: t('films.notes.waveText') }),
  parts: scenes,
  build: async (c) => {
    const ops: Op[] = [];
    let doc = c.doc, at = c.at;
    for (const scene of scenes) {
      const more = await scene.build({ ...c, doc, at, seconds: scene.seconds });
      ops.push(...more);
      doc = applyOps(doc, more).doc;
      at = +(at + scene.seconds).toFixed(3);
    }
    const comp = doc.compositions[doc.root], u = Math.min(comp.width, comp.height), from = +(c.at + 0.9).toFixed(3), end = at, id = 'voice-wave';
    const ease: [number, number, number, number] = [0.45, 0, 0.55, 1], height: { t: number; v: number; ease: typeof ease }[] = [];
    for (let k = 0, time = from; time < end - 1e-6; k++, time = +(from + k * 0.45).toFixed(3)) height.push({ t: time, v: Math.round(u * [0.03, 0.07, 0.045, 0.08, 0.035][k % 5]), ease });
    height.push({ t: end, v: Math.round(u * 0.03), ease });
    // the phase gathers speed over half a second, then runs at a steady pace (a sound does not ease)
    const speed = 240, run = +(from + 0.5).toFixed(3);
    const layer = {
      type: 'shape.wave', name: t('films.wave'), in: from, out: end,
      transform: { position: [Math.round(comp.width / 2), Math.round(comp.height * 0.86)], opacity: { $k: [{ t: from, v: 0, ease: [0.25, 0.1, 0.25, 1] }, { t: +(from + 0.4).toFixed(3), v: 1 }] } },
      props: { length: Math.round(comp.width * 0.7), amplitude: { $k: height }, count: 7, kind: 'sine', phase: { $k: [{ t: from, v: 0, ease: [0.42, 0, 1, 1] }, { t: run, v: speed * 0.25, ease: 'linear' }, { t: end, v: Math.round(speed * 0.25 + speed * (end - run)) }] }, stroke: '@accent', strokeWidth: Math.max(3, Math.round(u * 0.006)) },
    };
    return [...ops, { op: 'add', path: pointer('compositions', c.doc.root, 'layers', id), value: layer }, { op: 'add', path: pointer('compositions', c.doc.root, 'order', '-'), value: id }] as Op[];
  },
});
/** an end screen held `seconds` (5 at least) */
export const ending = (id: string, seconds: number, fields: () => EndFields): FilmScene => ({
  seconds: Math.max(5, seconds),
  note: () => ({ label: t('films.notes.ending'), text: t('films.notes.endingText', { id, seconds: Math.max(5, seconds) }) }),
  build: (c) => endScreenOps(c.doc, c.doc.root, c.reg, id, fields(), c.at, Math.max(5, c.seconds)).ops,
});
/** one of the editor's recipes (a tool of the "/" menu), at the scene's start */
export const recipe = (name: string, seconds: number, input: (c: SceneContext) => Record<string, unknown>): FilmScene => ({
  seconds,
  note: (reg) => ({ label: t('films.notes.recipe'), text: t('films.notes.recipeText', { name: tr(reg.tool(name).tool.title) || name }) }),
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

  // ── selling (plan S1.2)
  {
    id: 'promo', title: () => t('films.promo.title'), description: () => t('films.promo.description'), usage: 'sell', kit: 'punchy', scheme: 'dark', mood: 'festive', still: 4,
    scenes: () => [
      intro('giant-slam', () => ({ text: t('films.promo.name') })),
      card('stat-plate', 3.5, () => ({ value: t('films.promo.figure'), text: t('films.promo.figureText') })),
      card('list-center', 4.5, () => ({ text: t('films.promo.when'), items: [t('films.promo.item1'), t('films.promo.item2'), t('films.promo.item3')].join('\n') })),
      ending('links-list', 5, () => ({ text: t('films.promo.go'), items: [t('films.promo.link1'), t('films.promo.link2')].join('\n') })),
    ],
  },
  {
    id: 'limited', title: () => t('films.limited.title'), description: () => t('films.limited.description'), usage: 'sell', kit: 'sport', scheme: 'dark', mood: 'tense', still: 4,
    scenes: () => [
      card('open-kicker', 3, () => ({ kicker: t('films.limited.kicker'), text: t('films.limited.name') })),
      card('stat-kicker', 3.5, () => ({ kicker: t('films.limited.endsIn'), value: t('films.limited.figure'), text: t('films.limited.figureText') })),
      card('price-outline', 6, () => ({ text: t('films.limited.choose'), items: [t('films.limited.plan1'), t('films.limited.plan2'), t('films.limited.plan3')].join('\n') })),
      ending('social-handles', 5, () => ({ text: t('films.limited.go'), items: [t('films.limited.link1'), t('films.limited.link2')].join('\n') })),
    ],
  },
  {
    id: 'event', title: () => t('films.event.title'), description: () => t('films.event.description'), usage: 'sell', kit: 'music', scheme: 'dark', mood: 'festive', still: 3, pictures: ['stage'],
    scenes: () => [
      intro('cinema-bars', () => ({ text: t('films.event.name'), subtitle: t('films.event.when') })),
      picture('stage', 3.5),
      card('list-numbers', 5, () => ({ text: t('films.event.programme'), items: [t('films.event.item1'), t('films.event.item2'), t('films.event.item3')].join('\n') })),
      ending('links-list', 5, () => ({ text: t('films.event.tickets'), items: [t('films.event.link1'), t('films.event.link2')].join('\n') })),
    ],
  },
  {
    id: 'app', title: () => t('films.app.title'), description: () => t('films.app.description'), usage: 'sell', kit: 'finance', scheme: 'light', mood: 'bright', still: 5, pictures: ['phone'],
    scenes: () => [
      intro('split-reveal', () => ({ text: t('films.app.name'), subtitle: t('films.app.tagline') })),
      picture('phone', 3.5),
      card('list-numbers', 5, () => ({ text: t('films.app.how'), items: [t('films.app.step1'), t('films.app.step2'), t('films.app.step3')].join('\n') })),
      ending('links-list', 5, () => ({ text: t('films.app.get'), items: [t('films.app.link1'), t('films.app.link2')].join('\n') })),
    ],
  },
  {
    id: 'makeover', title: () => t('films.makeover.title'), description: () => t('films.makeover.description'), usage: 'sell', kit: 'wellness', scheme: 'light', mood: 'calm', still: 5, pictures: ['before', 'after'],
    scenes: () => [
      card('open-classic', 3, () => ({ text: t('films.makeover.name'), subtitle: t('films.makeover.tagline') })),
      shots(5, ['before', 'after']),
      card('compare-boxed', 5, () => ({ text: t('films.makeover.changed'), before: t('films.makeover.before'), after: t('films.makeover.after') })),
      ending('social-handles', 5, () => ({ text: t('films.makeover.go'), items: [t('films.makeover.link1'), t('films.makeover.link2')].join('\n') })),
    ],
  },
  {
    id: 'property', title: () => t('films.property.title'), description: () => t('films.property.description'), usage: 'sell', kit: 'real-estate', scheme: 'light', mood: 'calm', still: 7, pictures: ['house', 'room', 'garden'],
    scenes: () => [
      intro('aurora-calm', () => ({ text: t('films.property.name'), subtitle: t('films.property.tagline') })),
      shots(5, ['house', 'room', 'garden']),
      card('list-dashes', 5, () => ({ text: t('films.property.brief'), items: [t('films.property.item1'), t('films.property.item2'), t('films.property.item3')].join('\n') })),
      card('stat-plate', 3.5, () => ({ value: t('films.property.price'), text: t('films.property.visits') })),
      ending('links-list', 5, () => ({ text: t('films.property.contact'), items: [t('films.property.link1'), t('films.property.link2')].join('\n') })),
    ],
  },
  {
    id: 'restaurant', title: () => t('films.restaurant.title'), description: () => t('films.restaurant.description'), usage: 'sell', kit: 'food', scheme: 'light', mood: 'warm', still: 5, pictures: ['dish', 'table'],
    scenes: () => [
      intro('paper-cut', () => ({ text: t('films.restaurant.name'), subtitle: t('films.restaurant.tagline') })),
      picture('dish', 3.5),
      card('list-center', 5, () => ({ text: t('films.restaurant.tonight'), items: [t('films.restaurant.item1'), t('films.restaurant.item2'), t('films.restaurant.item3')].join('\n') })),
      picture('table', 3),
      ending('social-handles', 5, () => ({ text: t('films.restaurant.book'), items: [t('films.restaurant.link1'), t('films.restaurant.link2')].join('\n') })),
    ],
  },
  {
    id: 'fashion', title: () => t('films.fashion.title'), description: () => t('films.fashion.description'), usage: 'sell', kit: 'fashion', scheme: 'light', mood: 'drive', still: 5, pictures: ['figure', 'outfit'],
    scenes: () => [
      intro('gradient-rise', () => ({ text: t('films.fashion.name'), subtitle: t('films.fashion.tagline') })),
      shots(4.5, ['figure', 'outfit']),
      card('quote-left', 4.5, () => ({ text: t('films.fashion.quote'), author: t('films.fashion.author') })),
      ending('social-handles', 5, () => ({ text: t('films.fashion.go'), items: [t('films.fashion.link1'), t('films.fashion.link2')].join('\n') })),
    ],
  },
  {
    id: 'portfolio', title: () => t('films.portfolio.title'), description: () => t('films.portfolio.description'), usage: 'sell', kit: 'hairline', scheme: 'light', mood: 'calm', still: 5, pictures: ['work1', 'work2', 'work3', 'work4'],
    scenes: () => [
      card('open-left', 3, () => ({ text: t('films.portfolio.name'), subtitle: t('films.portfolio.tagline') })),
      shots(5.5, ['work1', 'work2', 'work3', 'work4'], 'grid'),
      card('list-dashes', 5, () => ({ text: t('films.portfolio.clients'), items: [t('films.portfolio.item1'), t('films.portfolio.item2'), t('films.portfolio.item3')].join('\n') })),
      ending('links-list', 5, () => ({ text: t('films.portfolio.contact'), items: [t('films.portfolio.link1'), t('films.portfolio.link2')].join('\n') })),
    ],
  },
  // ── informing (plan S1.3)
  {
    id: 'highlight', title: () => t('films.highlight.title'), description: () => t('films.highlight.description'), usage: 'inform', kit: 'news', scheme: 'light', mood: 'tense', still: 5,
    scenes: () => [
      card('open-kicker', 3, () => ({ kicker: t('films.highlight.kicker'), text: t('films.highlight.name') })),
      recipe('stat', 4, (c) => ({ value: t('films.highlight.figure'), label: t('films.highlight.figureText'), at: c.at, duration: c.seconds })),
      card('list-dashes', 5, () => ({ text: t('films.highlight.why'), items: [t('films.highlight.item1'), t('films.highlight.item2'), t('films.highlight.item3')].join('\n') })),
      ending('links-list', 5, () => ({ text: t('films.highlight.more'), items: [t('films.highlight.link1'), t('films.highlight.link2')].join('\n') })),
    ],
  },
  {
    id: 'news5', title: () => t('films.news5.title'), description: () => t('films.news5.description'), usage: 'inform', kit: 'news', scheme: 'dark', mood: 'drive', still: 5,
    scenes: () => [
      card('open-left', 3, () => ({ text: t('films.news5.name'), subtitle: t('films.news5.date') })),
      card('list-numbers', 8, () => ({ text: t('films.news5.points'), items: [t('films.news5.item1'), t('films.news5.item2'), t('films.news5.item3'), t('films.news5.item4'), t('films.news5.item5')].join('\n') })),
      ending('social-handles', 5, () => ({ text: t('films.news5.follow'), items: [t('films.news5.link1'), t('films.news5.link2')].join('\n') })),
    ],
  },
  {
    id: 'results', title: () => t('films.results.title'), description: () => t('films.results.description'), usage: 'inform', kit: 'finance', scheme: 'light', mood: 'bright', still: 6,
    scenes: () => [
      card('open-classic', 3, () => ({ text: t('films.results.name'), subtitle: t('films.results.tagline') })),
      recipe('bar-chart', 5.5, (c) => ({ title: t('films.results.chart'), data: [t('films.results.q1'), t('films.results.q2'), t('films.results.q3'), t('films.results.q4')].join(', '), unit: t('films.results.unit'), at: c.at, duration: c.seconds })),
      card('stat-kicker', 3.5, () => ({ kicker: t('films.results.kicker'), value: t('films.results.figure'), text: t('films.results.figureText') })),
      ending('links-list', 5, () => ({ text: t('films.results.more'), items: [t('films.results.link1'), t('films.results.link2')].join('\n') })),
    ],
  },
  {
    id: 'annual', title: () => t('films.annual.title'), description: () => t('films.annual.description'), usage: 'inform', kit: 'editorial', scheme: 'light', mood: 'calm', still: 9, logo: true,
    scenes: () => [
      intro('type-on', () => ({ text: t('films.annual.name'), subtitle: t('films.annual.tagline') })),
      recipe('timeline', 7.5, (c) => ({ title: t('films.annual.year'), data: [t('films.annual.e1'), t('films.annual.e2'), t('films.annual.e3'), t('films.annual.e4')].join(', '), at: c.at, duration: c.seconds })),
      recipe('stat', 3.5, (c) => ({ value: t('films.annual.figure'), label: t('films.annual.figureText'), at: c.at, duration: c.seconds })),
      card('quote-classic', 6, () => ({ text: t('films.annual.quote'), author: t('films.annual.author') })),
      ending('thanks-logo', 5, () => ({ text: t('films.annual.thanks'), logo: LOGO })),
    ],
  },
  {
    id: 'infographic', title: () => t('films.infographic.title'), description: () => t('films.infographic.description'), usage: 'inform', kit: 'education', scheme: 'light', mood: 'bright', still: 6,
    scenes: () => [
      card('open-boxed', 3, () => ({ text: t('films.infographic.name') })),
      recipe('bar-chart', 5.5, (c) => ({ title: t('films.infographic.chart'), data: [t('films.infographic.d1'), t('films.infographic.d2'), t('films.infographic.d3'), t('films.infographic.d4')].join(', '), unit: t('films.infographic.unit'), at: c.at, duration: c.seconds })),
      card('stat-boxed', 3.5, () => ({ value: t('films.infographic.figure'), text: t('films.infographic.figureText') })),
      card('list-ticks', 5, () => ({ text: t('films.infographic.remember'), items: [t('films.infographic.item1'), t('films.infographic.item2'), t('films.infographic.item3')].join('\n') })),
      ending('social-handles', 5, () => ({ text: t('films.infographic.share'), items: [t('films.infographic.link1'), t('films.infographic.link2')].join('\n') })),
    ],
  },
  {
    id: 'explainer', title: () => t('films.explainer.title'), description: () => t('films.explainer.description'), usage: 'inform', kit: 'calm', scheme: 'light', mood: 'calm', still: 5,
    scenes: () => [
      intro('gradient-rise', () => ({ text: t('films.explainer.name') })),
      card('chapter-number', 3, () => ({ kicker: t('films.explainer.k1'), text: t('films.explainer.problem') })),
      card('list-numbers', 5.5, () => ({ text: t('films.explainer.how'), items: [t('films.explainer.step1'), t('films.explainer.step2'), t('films.explainer.step3')].join('\n') })),
      card('chapter-left', 3, () => ({ kicker: t('films.explainer.k2'), text: t('films.explainer.result') })),
      ending('links-list', 5, () => ({ text: t('films.explainer.more'), items: [t('films.explainer.link1'), t('films.explainer.link2')].join('\n') })),
    ],
  },
  {
    id: 'press', title: () => t('films.press.title'), description: () => t('films.press.description'), usage: 'inform', kit: 'nonprofit', scheme: 'light', mood: 'warm', still: 4,
    scenes: () => [
      card('open-plate', 3, () => ({ text: t('films.press.name'), subtitle: t('films.press.tagline') })),
      card('stat-big', 3.5, () => ({ value: t('films.press.figure'), text: t('films.press.figureText') })),
      card('quote-plate', 6, () => ({ text: t('films.press.quote'), author: t('films.press.author') })),
      card('list-dashes', 5, () => ({ text: t('films.press.facts'), items: [t('films.press.item1'), t('films.press.item2'), t('films.press.item3')].join('\n') })),
      ending('links-list', 5, () => ({ text: t('films.press.contact'), items: [t('films.press.link1'), t('films.press.link2')].join('\n') })),
    ],
  },
  {
    id: 'poll', title: () => t('films.poll.title'), description: () => t('films.poll.description'), usage: 'inform', kit: 'travel', scheme: 'light', mood: 'bright', still: 6,
    scenes: () => [
      card('open-kicker', 3.5, () => ({ kicker: t('films.poll.kicker'), text: t('films.poll.question') })),
      recipe('bar-chart', 5.5, (c) => ({ title: t('films.poll.answers'), data: [t('films.poll.a1'), t('films.poll.a2'), t('films.poll.a3')].join(', '), unit: '%', at: c.at, duration: c.seconds })),
      card('stat-plate', 3.5, () => ({ value: t('films.poll.figure'), text: t('films.poll.figureText') })),
      ending('social-handles', 5, () => ({ text: t('films.poll.yours'), items: [t('films.poll.link1'), t('films.poll.link2')].join('\n') })),
    ],
  },
  {
    id: 'quiz', title: () => t('films.quiz.title'), description: () => t('films.quiz.description'), usage: 'inform', kit: 'gaming', scheme: 'dark', mood: 'tense', still: 4,
    scenes: () => [
      card('open-glitch', 2.5, () => ({ text: t('films.quiz.name') })),
      card('list-center', 5, () => ({ text: t('films.quiz.question'), items: [t('films.quiz.a'), t('films.quiz.b'), t('films.quiz.c')].join('\n') })),
      counting(3, 1, () => ({ text: t('films.quiz.think') })),
      card('open-giant', 3, () => ({ text: t('films.quiz.answer') })),
      ending('social-handles', 5, () => ({ text: t('films.quiz.next'), items: [t('films.quiz.link1'), t('films.quiz.link2')].join('\n') })),
    ],
  },
  // ── people and know-how (plan S1.4)
  {
    id: 'hiring', title: () => t('films.hiring.title'), description: () => t('films.hiring.description'), usage: 'people', kit: 'tech', scheme: 'light', mood: 'bright', still: 5,
    scenes: () => [
      card('open-kicker', 3, () => ({ kicker: t('films.hiring.kicker'), text: t('films.hiring.role') })),
      card('list-ticks', 5, () => ({ text: t('films.hiring.do'), items: [t('films.hiring.item1'), t('films.hiring.item2'), t('films.hiring.item3')].join('\n') })),
      card('stat-kicker', 3.5, () => ({ kicker: t('films.hiring.team'), value: t('films.hiring.figure'), text: t('films.hiring.figureText') })),
      ending('links-list', 5, () => ({ text: t('films.hiring.apply'), items: [t('films.hiring.link1'), t('films.hiring.link2')].join('\n') })),
    ],
  },
  {
    id: 'testimonial', title: () => t('films.testimonial.title'), description: () => t('films.testimonial.description'), usage: 'people', kit: 'wellness', scheme: 'light', mood: 'warm', still: 6, pictures: ['figure'],
    scenes: () => [
      picture('figure', 3),
      card('quote-big', 7, () => ({ text: t('films.testimonial.quote'), author: t('films.testimonial.author') })),
      card('chapter-underline', 3, () => ({ text: t('films.testimonial.name') })),
      ending('social-handles', 5, () => ({ text: t('films.testimonial.more'), items: [t('films.testimonial.link1'), t('films.testimonial.link2')].join('\n') })),
    ],
  },
  {
    id: 'tutorial', title: () => t('films.tutorial.title'), description: () => t('films.tutorial.description'), usage: 'people', kit: 'hairline', scheme: 'light', mood: 'calm', still: 7,
    scenes: () => [
      card('open-classic', 3, () => ({ text: t('films.tutorial.name'), subtitle: t('films.tutorial.tagline') })),
      card('list-ticks', 4.5, () => ({ text: t('films.tutorial.need'), items: [t('films.tutorial.n1'), t('films.tutorial.n2'), t('films.tutorial.n3')].join('\n') })),
      card('list-numbers', 7, () => ({ text: t('films.tutorial.steps'), items: [t('films.tutorial.s1'), t('films.tutorial.s2'), t('films.tutorial.s3'), t('films.tutorial.s4')].join('\n') })),
      ending('links-list', 5, () => ({ text: t('films.tutorial.more'), items: [t('films.tutorial.link1'), t('films.tutorial.link2')].join('\n') })),
    ],
  },
  {
    id: 'recipe', title: () => t('films.recipe.title'), description: () => t('films.recipe.description'), usage: 'people', kit: 'food', scheme: 'light', mood: 'warm', still: 8, pictures: ['dish'],
    scenes: () => [
      intro('aurora-calm', () => ({ text: t('films.recipe.name'), subtitle: t('films.recipe.tagline') })),
      card('list-dashes', 5, () => ({ text: t('films.recipe.ingredients'), items: [t('films.recipe.i1'), t('films.recipe.i2'), t('films.recipe.i3'), t('films.recipe.i4')].join('\n') })),
      card('list-numbers', 6.5, () => ({ text: t('films.recipe.method'), items: [t('films.recipe.m1'), t('films.recipe.m2'), t('films.recipe.m3')].join('\n') })),
      picture('dish', 3),
      ending('social-handles', 5, () => ({ text: t('films.recipe.more'), items: [t('films.recipe.link1'), t('films.recipe.link2')].join('\n') })),
    ],
  },
  {
    id: 'lesson', title: () => t('films.lesson.title'), description: () => t('films.lesson.description'), usage: 'people', kit: 'education', scheme: 'light', mood: 'bright', still: 9,
    scenes: () => [
      card('chapter-number', 3, () => ({ kicker: t('films.lesson.kicker'), text: t('films.lesson.name') })),
      recipe('timeline', 7.5, (c) => ({ title: t('films.lesson.dates'), data: [t('films.lesson.e1'), t('films.lesson.e2'), t('films.lesson.e3'), t('films.lesson.e4')].join(', '), at: c.at, duration: c.seconds })),
      card('list-ticks', 5, () => ({ text: t('films.lesson.remember'), items: [t('films.lesson.r1'), t('films.lesson.r2'), t('films.lesson.r3')].join('\n') })),
      ending('links-list', 5, () => ({ text: t('films.lesson.next'), items: [t('films.lesson.link1'), t('films.lesson.link2')].join('\n') })),
    ],
  },
  {
    id: 'podcast', title: () => t('films.podcast.title'), description: () => t('films.podcast.description'), usage: 'people', kit: 'neon', scheme: 'dark', mood: 'calm', still: 5,
    scenes: () => [
      withWave([
        card('open-kicker', 3.5, () => ({ kicker: t('films.podcast.episode'), text: t('films.podcast.name') })),
        card('quote-classic', 7, () => ({ text: t('films.podcast.quote'), author: t('films.podcast.guest') })),
      ]),
      ending('social-handles', 5, () => ({ text: t('films.podcast.listen'), items: [t('films.podcast.link1'), t('films.podcast.link2')].join('\n') })),
    ],
  },
  {
    id: 'lyrics', title: () => t('films.lyrics.title'), description: () => t('films.lyrics.description'), usage: 'people', kit: 'music', scheme: 'dark', mood: 'festive', still: 4,
    scenes: () => [
      card('open-cinema', 3, () => ({ text: t('films.lyrics.name'), subtitle: t('films.lyrics.artist') })),
      recipe('kinetic-title', 3, (c) => ({ text: t('films.lyrics.l1'), style: 'rise', at: c.at, duration: c.seconds })),
      recipe('kinetic-title', 3, (c) => ({ text: t('films.lyrics.l2'), style: 'blur', emphasis: 2, at: c.at, duration: c.seconds })),
      recipe('kinetic-title', 3, (c) => ({ text: t('films.lyrics.l3'), style: 'pop', at: c.at, duration: c.seconds })),
      ending('social-handles', 5, () => ({ text: t('films.lyrics.listen'), items: [t('films.lyrics.link1'), t('films.lyrics.link2')].join('\n') })),
    ],
  },
  {
    id: 'game', title: () => t('films.game.title'), description: () => t('films.game.description'), usage: 'people', kit: 'gaming', scheme: 'dark', mood: 'drive', still: 5,
    scenes: () => [
      intro('retro-glitch', () => ({ text: t('films.game.name'), subtitle: t('films.game.tagline') })),
      recipe('stat', 3.5, (c) => ({ value: t('films.game.figure'), label: t('films.game.figureText'), at: c.at, duration: c.seconds })),
      card('list-center', 5, () => ({ text: t('films.game.inside'), items: [t('films.game.f1'), t('films.game.f2'), t('films.game.f3')].join('\n') })),
      ending('social-handles', 5, () => ({ text: t('films.game.play'), items: [t('films.game.link1'), t('films.game.link2')].join('\n') })),
    ],
  },
  {
    id: 'sport', title: () => t('films.sport.title'), description: () => t('films.sport.description'), usage: 'people', kit: 'sport', scheme: 'dark', mood: 'drive', still: 4,
    scenes: () => [
      card('open-kicker', 3, () => ({ kicker: t('films.sport.kicker'), text: t('films.sport.match') })),
      card('stat-big', 3.5, () => ({ value: t('films.sport.score'), text: t('films.sport.scoreText') })),
      card('list-numbers', 7, () => ({ text: t('films.sport.lineup'), items: [t('films.sport.p1'), t('films.sport.p2'), t('films.sport.p3'), t('films.sport.p4'), t('films.sport.p5')].join('\n') })),
      ending('social-handles', 5, () => ({ text: t('films.sport.follow'), items: [t('films.sport.link1'), t('films.sport.link2')].join('\n') })),
    ],
  },
  // ── celebrations and screens (plan S1.5)
  {
    id: 'birthday', title: () => t('films.birthday.title'), description: () => t('films.birthday.description'), usage: 'celebrate', kit: 'kids', scheme: 'light', mood: 'festive', still: 4, pictures: ['cake'],
    scenes: () => [
      intro('giant-slam', () => ({ text: t('films.birthday.name') })),
      picture('cake', 3),
      card('stat-big', 3.5, () => ({ value: t('films.birthday.age'), text: t('films.birthday.ageText') })),
      card('open-outline', 4, () => ({ text: t('films.birthday.love'), subtitle: t('films.birthday.from') })),
    ],
  },
  {
    id: 'wedding', title: () => t('films.wedding.title'), description: () => t('films.wedding.description'), usage: 'celebrate', kit: 'luxury', scheme: 'dark', mood: 'calm', still: 7, pictures: ['flowers'],
    scenes: () => [
      intro('aurora-calm', () => ({ text: t('films.wedding.names'), subtitle: t('films.wedding.date') })),
      picture('flowers', 3.5),
      card('quote-outline', 5.5, () => ({ text: t('films.wedding.quote') })),
      card('list-center', 5, () => ({ text: t('films.wedding.day'), items: [t('films.wedding.d1'), t('films.wedding.d2'), t('films.wedding.d3')].join('\n') })),
      card('open-classic', 4, () => ({ text: t('films.wedding.see'), subtitle: t('films.wedding.reply') })),
    ],
  },
  {
    id: 'greetings', title: () => t('films.greetings.title'), description: () => t('films.greetings.description'), usage: 'celebrate', kit: 'editorial', scheme: 'dark', mood: 'festive', still: 5, logo: true,
    scenes: () => [
      card('open-kicker', 3, () => ({ kicker: t('films.greetings.year'), text: t('films.greetings.name') })),
      card('quote-big', 6, () => ({ text: t('films.greetings.wish'), author: t('films.greetings.from') })),
      ending('thanks-logo', 5, () => ({ text: t('films.greetings.thanks'), logo: LOGO })),
    ],
  },
  {
    id: 'slideshow', title: () => t('films.slideshow.title'), description: () => t('films.slideshow.description'), usage: 'celebrate', kit: 'calm', scheme: 'dark', mood: 'warm', still: 4, pictures: ['beach', 'mountain', 'garden'],
    scenes: () => [
      card('open-cinema', 3, () => ({ text: t('films.slideshow.name'), subtitle: t('films.slideshow.when') })),
      picture('beach', 3.5),
      picture('mountain', 3.5),
      picture('garden', 3.5),
      card('open-classic', 4, () => ({ text: t('films.slideshow.end'), subtitle: t('films.slideshow.with') })),
    ],
  },
  {
    id: 'travel', title: () => t('films.travel.title'), description: () => t('films.travel.description'), usage: 'celebrate', kit: 'travel', scheme: 'light', mood: 'bright', still: 6, pictures: ['map', 'beach', 'mountain'],
    scenes: () => [
      card('open-kicker', 3, () => ({ kicker: t('films.travel.kicker'), text: t('films.travel.name') })),
      recipe('map-journey', 6.5, (c) => ({ stops: '0.2,0.46 0.5,0.46 0.8,0.46', names: [t('films.travel.s1'), t('films.travel.s2'), t('films.travel.s3')].join('; '), map: pictureId('map'), at: c.at, duration: c.seconds })),
      shots(4.5, ['beach', 'mountain']),
      ending('social-handles', 5, () => ({ text: t('films.travel.follow'), items: [t('films.travel.link1'), t('films.travel.link2')].join('\n') })),
    ],
  },
  {
    id: 'credits', title: () => t('films.credits.title'), description: () => t('films.credits.description'), usage: 'celebrate', kit: 'luxury', scheme: 'dark', mood: 'calm', still: 5,
    scenes: () => [
      card('open-cinema', 3, () => ({ text: t('films.credits.name'), subtitle: t('films.credits.tagline') })),
      card('credits-pairs', 6, () => ({ items: [t('films.credits.p1'), t('films.credits.p2'), t('films.credits.p3')].join('\n') })),
      card('credits-thanks', 5, () => ({ text: t('films.credits.thanksTo'), items: [t('films.credits.t1'), t('films.credits.t2'), t('films.credits.t3')].join('\n') })),
      card('chapter-caps', 3.5, () => ({ text: t('films.credits.end') })),
    ],
  },
  {
    id: 'waiting', title: () => t('films.waiting.title'), description: () => t('films.waiting.description'), usage: 'celebrate', kit: 'neon', scheme: 'dark', mood: 'calm', still: 3,
    scenes: () => [
      withWave([card('open-kicker', 8, () => ({ kicker: t('films.waiting.kicker'), text: t('films.waiting.name') }))]),
      ending('social-handles', 6, () => ({ text: t('films.waiting.meanwhile'), items: [t('films.waiting.link1'), t('films.waiting.link2')].join('\n') })),
    ],
  },
  {
    id: 'endscreen', title: () => t('films.endscreen.title'), description: () => t('films.endscreen.description'), usage: 'celebrate', kit: 'punchy', scheme: 'dark', mood: 'bright', still: 6,
    scenes: () => [
      card('open-classic', 2.5, () => ({ text: t('films.endscreen.thanks'), subtitle: t('films.endscreen.tagline') })),
      ending('two-videos', 12, () => ({ text: t('films.endscreen.next') })),
    ],
  },
  {
    id: 'trailer', title: () => t('films.trailer.title'), description: () => t('films.trailer.description'), usage: 'celebrate', kit: 'neon', scheme: 'dark', mood: 'tense', still: 9, pictures: ['mountain'],
    scenes: () => [
      card('chapter-caps', 2.5, () => ({ text: t('films.trailer.when') })),
      picture('mountain', 3),
      card('quote-big', 4, () => ({ text: t('films.trailer.line') })),
      intro('tunnel-rush', () => ({ text: t('films.trailer.name') })),
      card('chapter-underline', 3, () => ({ text: t('films.trailer.date') })),
    ],
  },
];

/** the markers saying how a scene is made (plan S7): one, or one per part of a scene made of parts, the first saying what holds them together too */
export function sceneMarkers(scene: FilmScene, at: number, reg: Registry, before = 0): Marker[] {
  const own = scene.note?.(reg);
  if (!scene.parts?.length) return own ? [{ id: `scene-${before + 1}`, t: at, label: own.label, kind: 'scene', note: own.text }] : [];
  const out: Marker[] = [];
  for (const part of scene.parts) {
    const [m] = sceneMarkers(part, at, reg, before + out.length);
    if (m) out.push(out.length || !own ? m : { ...m, note: `${m.note} ${own.text}` });
    at = +(at + part.seconds).toFixed(3);
  }
  return out;
}

/** a template's length: its scenes one after the other */
export const filmSeconds = (f: FilmTemplate) => +f.scenes().reduce((a, s) => a + s.seconds, 0).toFixed(3);

/** the mood's music lies under the whole film, faded at both ends */
const MUSIC = 'music';

/**
 * A template made into a film of a format: a new document, the kit's look, each scene laid after the one before
 * (its layers kept within its time), the logo's mark and the music's layer. The music's file itself is made by
 * filmFiles (it needs the browser's audio).
 */
export async function buildFilm(f: FilmTemplate, format: FilmFormat, reg: Registry, opts: { notes?: boolean } = {}): Promise<TrammeDoc> {
  const [width, height] = FILM_FORMATS[format];
  const scenes = f.scenes(), total = +scenes.reduce((a, s) => a + s.seconds, 0).toFixed(3);
  let { doc } = newProject({ name: f.title(), width, height, fps: 30, duration: total });
  doc.meta = { ...doc.meta, description: f.description(), ...(f.still !== undefined ? { thumbnailTime: f.still } : {}) };
  if (f.logo) doc.assets[LOGO] = { type: 'image', src: 'assets/logo.svg', name: t('films.logoName') };
  (f.pictures ?? []).forEach((kind, i) => { doc.assets[pictureId(kind)] = { type: 'image', src: picturePath(kind), name: t('films.pictureName', { n: i + 1 }) }; });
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
  if (opts.notes) (doc.compositions[doc.root].layers.ambient as { note?: string }).note = t('films.notes.ambient');
  let at = 0;
  const markers: Marker[] = [];
  for (const scene of scenes) {
    if (opts.notes) markers.push(...sceneMarkers(scene, at, reg, markers.length));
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
  if (markers.length) c.markers = [...(c.markers ?? []), ...markers];
  c.layers[MUSIC] = { type: 'audio', name: t('films.musicName'), in: 0, out: total, props: { audio: MUSIC, gain: -8, fadeIn: 0.3, fadeOut: 1.5 } } as never;
  c.order = [MUSIC, ...c.order.filter((id) => id !== MUSIC)];
  // what the person fills in, declared in the film (plan S2): its words, pictures, logo, music, brand colours, length
  doc.meta.fields = derivedFields(doc, reg);
  return doc;
}

/** the film without its music: no layer, no file, no field that names it (a preview, an example kept light) */
export function withoutMusic(doc: TrammeDoc): TrammeDoc {
  const c = doc.compositions[doc.root];
  delete doc.assets[MUSIC];
  delete c.layers[MUSIC];
  c.order = c.order.filter((id) => id !== MUSIC);
  // the fields to fill in name the music too: gone with it
  if (doc.meta.fields) doc.meta.fields = doc.meta.fields.filter((x) => !('asset' in x) || x.asset !== MUSIC);
  return doc;
}

/** the film as the home screen previews it: no music (silent, nothing to synthesise), the logo inline (no project to read it from) */
export async function previewFilm(f: FilmTemplate, format: FilmFormat, reg: Registry): Promise<TrammeDoc> {
  const doc = withoutMusic(await buildFilm(f, format, reg));
  if (doc.assets[LOGO]) doc.assets[LOGO] = { ...doc.assets[LOGO], src: `data:image/svg+xml;utf8,${encodeURIComponent(LOGO_SVG)}` };
  for (const kind of f.pictures ?? []) doc.assets[pictureId(kind)] = { ...doc.assets[pictureId(kind)], src: `data:image/svg+xml;utf8,${encodeURIComponent(pictureSvg(kind))}` };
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
  for (const [name, data] of filmPictures(f)) files.set(name, data);
  return new Blob([packProject(files) as BlobPart]);
}

/** a template's logo and pictures as the files its document names (an archive's, an example's) */
export function filmPictures(f: FilmTemplate): Map<string, Uint8Array> {
  const files = new Map<string, Uint8Array>(), text = (s: string) => new TextEncoder().encode(s);
  if (f.logo) files.set('assets/logo.svg', text(LOGO_SVG));
  for (const kind of f.pictures ?? []) files.set(picturePath(kind), text(pictureSvg(kind)));
  return files;
}
