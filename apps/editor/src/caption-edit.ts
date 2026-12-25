// Correcting a captions layer's words (plan I9): its groups as rows, each edit a new version of its transcript
// written as a file of the project (named after its content), the asset pointed at it in one undoable step.

import { captionGroups, pointer, readingSpeed, MAX_READING_SPEED, type CaptionGroup, type Op, type Transcript, type TrammeDoc } from '@tramme/core';

export interface CaptionRow { group: CaptionGroup; index: number; from: number; to: number; text: string; speed: number; fast: boolean }

/** the rows of a transcript as the layer groups it: each group's words (their places in the list), text and reading speed */
export function captionRows(words: Transcript['words'], o: { maxWords: number; maxChars: number }): CaptionRow[] {
  const groups = captionGroups(words, { maxWords: Math.round(o.maxWords), maxChars: Math.round(o.maxChars) });
  const at = new Map(words.map((w, i) => [w, i]));
  return groups.map((g, index) => {
    const from = at.get(g.words[0])!, to = at.get(g.words[g.words.length - 1])! + 1, speed = readingSpeed(g);
    return { group: g, index, from, to, text: g.words.map((w) => w.w).join(' '), speed, fast: speed > MAX_READING_SPEED };
  });
}

/** which word of a row the caret is in (its place in the row), from the caret's offset in the row's text */
export function wordAtCaret(text: string, caret: number): number {
  return text.slice(0, Math.max(0, caret)).split(/\s+/u).length - 1;
}

/** a short name for a content: the same words, the same file */
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };

/**
 * A transcript saved as a new file beside its old one (its name from its content) and the op pointing its asset
 * at it; undoing the step points the asset back at the file it had.
 */
export async function saveTranscript(doc: TrammeDoc, asset: string, tr: Transcript, write: (path: string, body: Blob) => Promise<string>): Promise<Op> {
  const a = doc.assets[asset];
  const text = JSON.stringify(tr), base = (a?.src && !a.src.startsWith('data:') ? a.src.split('/').pop()!.replace(/(\.[a-z0-9]{4,8})?\.json$/i, '') : asset) || 'captions';
  const path = await write(`assets/transcripts/${base}.${hash(text)}.json`, new Blob([text], { type: 'application/json' }));
  return { op: 'replace', path: pointer('assets', asset), value: { ...(a ?? { type: 'json' }), type: 'json', src: path } };
}
