// The caption styles' names and descriptions (plan F8), each key written out so the translations are checked.

import { m } from './i18n/index.ts';

/** each caption style's name and one line on its look, by its id */
export const CAPTION_STYLE_NAMES: Record<string, { title: string; detail: string }> = {
  'spoken-colour': { title: m('captionStyles.spoken-colour'), detail: m('captionStyles.spoken-colourDetail') },
  'boxed-word': { title: m('captionStyles.boxed-word'), detail: m('captionStyles.boxed-wordDetail') },
  'grown-word': { title: m('captionStyles.grown-word'), detail: m('captionStyles.grown-wordDetail') },
  'underlined': { title: m('captionStyles.underlined'), detail: m('captionStyles.underlinedDetail') },
  'progressive-fill': { title: m('captionStyles.progressive-fill'), detail: m('captionStyles.progressive-fillDetail') },
  'one-word': { title: m('captionStyles.one-word'), detail: m('captionStyles.one-wordDetail') },
  'two-lines': { title: m('captionStyles.two-lines'), detail: m('captionStyles.two-linesDetail') },
  'cinema': { title: m('captionStyles.cinema'), detail: m('captionStyles.cinemaDetail') },
  'bubble': { title: m('captionStyles.bubble'), detail: m('captionStyles.bubbleDetail') },
  'neon': { title: m('captionStyles.neon'), detail: m('captionStyles.neonDetail') },
  'typewriter': { title: m('captionStyles.typewriter'), detail: m('captionStyles.typewriterDetail') },
  'karaoke': { title: m('captionStyles.karaoke'), detail: m('captionStyles.karaokeDetail') },
  'bold-pop': { title: m('captionStyles.bold-pop'), detail: m('captionStyles.bold-popDetail') },
  'fading-said': { title: m('captionStyles.fading-said'), detail: m('captionStyles.fading-saidDetail') },
  'key-words': { title: m('captionStyles.key-words'), detail: m('captionStyles.key-wordsDetail') },
  'outline': { title: m('captionStyles.outline'), detail: m('captionStyles.outlineDetail') },
  'minimal': { title: m('captionStyles.minimal'), detail: m('captionStyles.minimalDetail') },
  'retro': { title: m('captionStyles.retro'), detail: m('captionStyles.retroDetail') },
  'comic': { title: m('captionStyles.comic'), detail: m('captionStyles.comicDetail') },
  'news': { title: m('captionStyles.news'), detail: m('captionStyles.newsDetail') },
};
