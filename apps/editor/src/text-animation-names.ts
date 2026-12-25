// The text animations' names and descriptions (plan I5.3), each key written out so the translations are checked.

import { m } from './i18n/index.ts';

/** each text animation's name and one line on what it does, by its id */
export const TEXT_ANIMATION_NAMES: Record<string, { title: string; detail: string }> = {
  'fade-letters': { title: m('textAnimations.fade-letters'), detail: m('textAnimations.fade-lettersDetail') },
  'rise-letters': { title: m('textAnimations.rise-letters'), detail: m('textAnimations.rise-lettersDetail') },
  'drop-letters': { title: m('textAnimations.drop-letters'), detail: m('textAnimations.drop-lettersDetail') },
  'scatter-in': { title: m('textAnimations.scatter-in'), detail: m('textAnimations.scatter-inDetail') },
  'pop-letters': { title: m('textAnimations.pop-letters'), detail: m('textAnimations.pop-lettersDetail') },
  'blur-in': { title: m('textAnimations.blur-in'), detail: m('textAnimations.blur-inDetail') },
  'spin-letters': { title: m('textAnimations.spin-letters'), detail: m('textAnimations.spin-lettersDetail') },
  'word-by-word': { title: m('textAnimations.word-by-word'), detail: m('textAnimations.word-by-wordDetail') },
  'lines-rise': { title: m('textAnimations.lines-rise'), detail: m('textAnimations.lines-riseDetail') },
  'from-centre': { title: m('textAnimations.from-centre'), detail: m('textAnimations.from-centreDetail') },
  'random-letters': { title: m('textAnimations.random-letters'), detail: m('textAnimations.random-lettersDetail') },
  'slide-words': { title: m('textAnimations.slide-words'), detail: m('textAnimations.slide-wordsDetail') },
  'tracking-in': { title: m('textAnimations.tracking-in'), detail: m('textAnimations.tracking-inDetail') },
  'skew-in': { title: m('textAnimations.skew-in'), detail: m('textAnimations.skew-inDetail') },
  'colour-in': { title: m('textAnimations.colour-in'), detail: m('textAnimations.colour-inDetail') },
  'typewriter': { title: m('textAnimations.typewriter'), detail: m('textAnimations.typewriterDetail') },
  'fade-letters-out': { title: m('textAnimations.fade-letters-out'), detail: m('textAnimations.fade-letters-outDetail') },
  'sink-letters': { title: m('textAnimations.sink-letters'), detail: m('textAnimations.sink-lettersDetail') },
  'words-fly-up': { title: m('textAnimations.words-fly-up'), detail: m('textAnimations.words-fly-upDetail') },
  'scatter-out': { title: m('textAnimations.scatter-out'), detail: m('textAnimations.scatter-outDetail') },
  'shrink-out': { title: m('textAnimations.shrink-out'), detail: m('textAnimations.shrink-outDetail') },
  'blur-out': { title: m('textAnimations.blur-out'), detail: m('textAnimations.blur-outDetail') },
  'untype': { title: m('textAnimations.untype'), detail: m('textAnimations.untypeDetail') },
  'lines-away': { title: m('textAnimations.lines-away'), detail: m('textAnimations.lines-awayDetail') },
  'wave': { title: m('textAnimations.wave'), detail: m('textAnimations.waveDetail') },
  'shimmer': { title: m('textAnimations.shimmer'), detail: m('textAnimations.shimmerDetail') },
  'pulse-words': { title: m('textAnimations.pulse-words'), detail: m('textAnimations.pulse-wordsDetail') },
  'jiggle': { title: m('textAnimations.jiggle'), detail: m('textAnimations.jiggleDetail') },
  'breathe-tracking': { title: m('textAnimations.breathe-tracking'), detail: m('textAnimations.breathe-trackingDetail') },
  'dim-sweep': { title: m('textAnimations.dim-sweep'), detail: m('textAnimations.dim-sweepDetail') },
};
