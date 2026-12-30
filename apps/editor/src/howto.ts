// "How do I…" (plan S9.2): sixty questions and their answers in both languages, searched offline, each leading where
// it is done: a command of the table (plan K18), a panel of the top bar, a section of the settings or the shortcut
// sheet. An answer names a command and its key as the person has set them ({name}, {key} and the keys of others).
// Beside them, the common problems (plan S9.4), each with its cause and what to do.

import { m } from './i18n/index.ts';
import type { SettingsSection } from './settings.ts';

/** where an answer leads: a command run, a button of the top bar pressed, a section of the settings, the shortcut sheet, the home screen */
export type HowToGo = { command: string } | { open: 'export' | 'versions' | 'history' | 'formats' } | { settings: SettingsSection } | { sheet: true } | { home: true };
export interface HowTo { id: string; q: string; a: string; go?: HowToGo; /** a common problem's cause (plan S9.4); `q` is then the problem, `a` what to do */ cause?: string }

export const HOW_TO: HowTo[] = [
  { id: 'undo', q: m('howto.undo'), a: m('howto.undoA'), go: { command: 'undo' } },
  { id: 'redo', q: m('howto.redo'), a: m('howto.redoA'), go: { command: 'redo' } },
  { id: 'save', q: m('howto.save'), a: m('howto.saveA'), go: { command: 'save' } },
  { id: 'copy', q: m('howto.copy'), a: m('howto.copyA'), go: { command: 'copy' } },
  { id: 'paste', q: m('howto.paste'), a: m('howto.pasteA'), go: { command: 'paste' } },
  { id: 'pasteInPlace', q: m('howto.pasteInPlace'), a: m('howto.pasteInPlaceA'), go: { command: 'pasteInPlace' } },
  { id: 'duplicate', q: m('howto.duplicate'), a: m('howto.duplicateA'), go: { command: 'duplicate' } },
  { id: 'delete', q: m('howto.delete'), a: m('howto.deleteA'), go: { command: 'delete' } },
  { id: 'selectAll', q: m('howto.selectAll'), a: m('howto.selectAllA'), go: { command: 'selectAll' } },
  { id: 'group', q: m('howto.group'), a: m('howto.groupA'), go: { command: 'group' } },
  { id: 'ungroup', q: m('howto.ungroup'), a: m('howto.ungroupA'), go: { command: 'ungroup' } },
  { id: 'hide', q: m('howto.hide'), a: m('howto.hideA'), go: { command: 'hide' } },
  { id: 'lock', q: m('howto.lock'), a: m('howto.lockA'), go: { command: 'lock' } },
  { id: 'isolate', q: m('howto.isolate'), a: m('howto.isolateA'), go: { command: 'isolate' } },
  { id: 'front', q: m('howto.front'), a: m('howto.frontA'), go: { command: 'front' } },
  { id: 'back', q: m('howto.back'), a: m('howto.backA'), go: { command: 'back' } },
  { id: 'precompose', q: m('howto.precompose'), a: m('howto.precomposeA'), go: { command: 'precompose' } },
  { id: 'flip', q: m('howto.flip'), a: m('howto.flipA'), go: { command: 'flipH' } },
  { id: 'resetTransform', q: m('howto.resetTransform'), a: m('howto.resetTransformA'), go: { command: 'resetTransform' } },
  { id: 'play', q: m('howto.play'), a: m('howto.playA'), go: { command: 'play' } },
  { id: 'watch', q: m('howto.watch'), a: m('howto.watchA'), go: { command: 'watch' } },
  { id: 'loop', q: m('howto.loop'), a: m('howto.loopA'), go: { command: 'loopSelection' } },
  { id: 'split', q: m('howto.split'), a: m('howto.splitA'), go: { command: 'split' } },
  { id: 'trimIn', q: m('howto.trimIn'), a: m('howto.trimInA'), go: { command: 'trimIn' } },
  { id: 'trimOut', q: m('howto.trimOut'), a: m('howto.trimOutA'), go: { command: 'trimOut' } },
  { id: 'link', q: m('howto.link'), a: m('howto.linkA'), go: { command: 'link' } },
  { id: 'marker', q: m('howto.marker'), a: m('howto.markerA'), go: { command: 'marker' } },
  { id: 'beats', q: m('howto.beats'), a: m('howto.beatsA'), go: { command: 'onBeats' } },
  { id: 'animate', q: m('howto.animate'), a: m('howto.animateA'), go: { command: 'record' } },
  { id: 'nextKey', q: m('howto.nextKey'), a: m('howto.nextKeyA'), go: { command: 'nextKey' } },
  { id: 'goIn', q: m('howto.goIn'), a: m('howto.goInA'), go: { command: 'goIn' } },
  { id: 'fit', q: m('howto.fit'), a: m('howto.fitA'), go: { command: 'fit' } },
  { id: 'frameSelection', q: m('howto.frameSelection'), a: m('howto.frameSelectionA'), go: { command: 'frameSelection' } },
  { id: 'safe', q: m('howto.safe'), a: m('howto.safeA'), go: { command: 'safe' } },
  { id: 'text', q: m('howto.text'), a: m('howto.textA'), go: { command: 'tool.text' } },
  { id: 'rect', q: m('howto.rect'), a: m('howto.rectA'), go: { command: 'tool.rect' } },
  { id: 'pen', q: m('howto.pen'), a: m('howto.penA'), go: { command: 'tool.pen' } },
  { id: 'dropper', q: m('howto.dropper'), a: m('howto.dropperA'), go: { command: 'tool.dropper' } },
  { id: 'camera', q: m('howto.camera'), a: m('howto.cameraA'), go: { command: 'tool.camera' } },
  { id: 'copyPosition', q: m('howto.copyPosition'), a: m('howto.copyPositionA'), go: { command: 'copyPosition' } },
  { id: 'search', q: m('howto.search'), a: m('howto.searchA'), go: { command: 'search' } },
  { id: 'media', q: m('howto.media'), a: m('howto.mediaA') },
  { id: 'export', q: m('howto.export'), a: m('howto.exportA'), go: { open: 'export' } },
  { id: 'vertical', q: m('howto.vertical'), a: m('howto.verticalA'), go: { open: 'export' } },
  { id: 'gif', q: m('howto.gif'), a: m('howto.gifA'), go: { open: 'export' } },
  { id: 'still', q: m('howto.still'), a: m('howto.stillA'), go: { open: 'export' } },
  { id: 'formats', q: m('howto.formats'), a: m('howto.formatsA'), go: { open: 'formats' } },
  { id: 'version', q: m('howto.version'), a: m('howto.versionA'), go: { open: 'versions' } },
  { id: 'restore', q: m('howto.restore'), a: m('howto.restoreA'), go: { open: 'versions' } },
  { id: 'compare', q: m('howto.compare'), a: m('howto.compareA'), go: { open: 'versions' } },
  { id: 'takeBack', q: m('howto.takeBack'), a: m('howto.takeBackA'), go: { open: 'versions' } },
  { id: 'history', q: m('howto.history'), a: m('howto.historyA'), go: { open: 'history' } },
  { id: 'fill', q: m('howto.fill'), a: m('howto.fillA') },
  { id: 'views', q: m('howto.views'), a: m('howto.viewsA') },
  { id: 'shortcuts', q: m('howto.shortcuts'), a: m('howto.shortcutsA'), go: { settings: 'shortcuts' } },
  { id: 'sheet', q: m('howto.sheet'), a: m('howto.sheetA'), go: { sheet: true } },
  { id: 'language', q: m('howto.language'), a: m('howto.languageA'), go: { settings: 'appearance' } },
  { id: 'tours', q: m('howto.tours'), a: m('howto.toursA') },
  { id: 'template', q: m('howto.template'), a: m('howto.templateA'), go: { home: true } },
  { id: 'trash', q: m('howto.trash'), a: m('howto.trashA'), go: { home: true } },
  { id: 'organize', q: m('howto.organize'), a: m('howto.organizeA'), go: { home: true } },
];

/** the common problems (plan S9.4): each with its cause and what to do, leading where it is done */
export const PROBLEMS: HowTo[] = [
  { id: 'stutter', q: m('problems.stutter'), cause: m('problems.stutterCause'), a: m('problems.stutterFix'), go: { settings: 'preview' } },
  { id: 'exportStopped', q: m('problems.exportStopped'), cause: m('problems.exportStoppedCause'), a: m('problems.exportStoppedFix'), go: { open: 'export' } },
  { id: 'webm', q: m('problems.webm'), cause: m('problems.webmCause'), a: m('problems.webmFix'), go: { open: 'export' } },
  { id: 'noSound', q: m('problems.noSound'), cause: m('problems.noSoundCause'), a: m('problems.noSoundFix'), go: { open: 'export' } },
  { id: 'videoBlack', q: m('problems.videoBlack'), cause: m('problems.videoBlackCause'), a: m('problems.videoBlackFix') },
  { id: 'font', q: m('problems.font'), cause: m('problems.fontCause'), a: m('problems.fontFix') },
  { id: 'conflict', q: m('problems.conflict'), cause: m('problems.conflictCause'), a: m('problems.conflictFix') },
  { id: 'readOnly', q: m('problems.readOnly'), cause: m('problems.readOnlyCause'), a: m('problems.readOnlyFix') },
  { id: 'space', q: m('problems.space'), cause: m('problems.spaceCause'), a: m('problems.spaceFix'), go: { home: true } },
  { id: 'textCut', q: m('problems.textCut'), cause: m('problems.textCutCause'), a: m('problems.textCutFix'), go: { command: 'safe' } },
  { id: 'assistant', q: m('problems.assistant'), cause: m('problems.assistantCause'), a: m('problems.assistantFix'), go: { settings: 'providers' } },
  { id: 'shortcut', q: m('problems.shortcut'), cause: m('problems.shortcutCause'), a: m('problems.shortcutFix'), go: { settings: 'shortcuts' } },
];

/** the keys an answer may name besides its own command's: the placeholder, and the command whose key it shows */
export const OTHER_KEYS: Record<string, string> = { search: 'search', undo: 'undo', prevKey: 'prevKey', goOut: 'goOut', ellipse: 'tool.ellipse', pencil: 'tool.pencil' };

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}?]+/gu, ' ').trim();

/**
 * The questions matching the words asked, the closest first: every word found in the question or its answer, in
 * any language of the interface (`texts` gives a key's words in each), a whole word of the question worth most.
 */
export function findHowTo(query: string, texts: (key: string) => string[], list: HowTo[] = HOW_TO): HowTo[] {
  const words = norm(query).split(' ').filter((w) => w.length > 1 || w === '?');
  if (!words.length) return list;
  const scored = list.map((h) => {
    const q = norm(texts(h.q).join(' ')), a = norm([...texts(h.a), ...(h.cause ? texts(h.cause) : [])].join(' ')), qWords = q.split(' ');
    let score = 0;
    for (const w of words) {
      // the word itself in the question, the start of one of its words, anywhere in it, then in the answer
      if (qWords.includes(w)) score += 4;
      else if (qWords.some((x) => x.startsWith(w))) score += 3;
      else if (q.includes(w)) score += 2;
      else if (a.includes(w)) score += 1;
      else return { h, score: -1 };
    }
    return { h, score };
  });
  return scored.filter((x) => x.score >= 0).sort((x, y) => y.score - x.score).map((x) => x.h);
}
