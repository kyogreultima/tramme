// The text styles' names and descriptions (plan F4), each key written out so the translations are checked.

import { m } from './i18n/index.ts';

/** each text style's name and one line on its look, by its id */
export const TEXT_STYLE_NAMES: Record<string, { title: string; detail: string }> = {
  'neon': { title: m('textStyles.neon'), detail: m('textStyles.neonDetail') },
  'outline': { title: m('textStyles.outline'), detail: m('textStyles.outlineDetail') },
  'double-outline': { title: m('textStyles.double-outline'), detail: m('textStyles.double-outlineDetail') },
  'long-shadow': { title: m('textStyles.long-shadow'), detail: m('textStyles.long-shadowDetail') },
  'retro-extrude': { title: m('textStyles.retro-extrude'), detail: m('textStyles.retro-extrudeDetail') },
  'chrome': { title: m('textStyles.chrome'), detail: m('textStyles.chromeDetail') },
  'gold': { title: m('textStyles.gold'), detail: m('textStyles.goldDetail') },
  'glass': { title: m('textStyles.glass'), detail: m('textStyles.glassDetail') },
  'sticker': { title: m('textStyles.sticker'), detail: m('textStyles.stickerDetail') },
  'chalk': { title: m('textStyles.chalk'), detail: m('textStyles.chalkDetail') },
  'typewriter': { title: m('textStyles.typewriter'), detail: m('textStyles.typewriterDetail') },
  'label': { title: m('textStyles.label'), detail: m('textStyles.labelDetail') },
  'highlighter': { title: m('textStyles.highlighter'), detail: m('textStyles.highlighterDetail') },
  'stamp': { title: m('textStyles.stamp'), detail: m('textStyles.stampDetail') },
  'animated-gradient': { title: m('textStyles.animated-gradient'), detail: m('textStyles.animated-gradientDetail') },
  'glitch': { title: m('textStyles.glitch'), detail: m('textStyles.glitchDetail') },
  'vhs': { title: m('textStyles.vhs'), detail: m('textStyles.vhsDetail') },
  'pixel': { title: m('textStyles.pixel'), detail: m('textStyles.pixelDetail') },
  'comic': { title: m('textStyles.comic'), detail: m('textStyles.comicDetail') },
  'magazine': { title: m('textStyles.magazine'), detail: m('textStyles.magazineDetail') },
  'swiss': { title: m('textStyles.swiss'), detail: m('textStyles.swissDetail') },
};
