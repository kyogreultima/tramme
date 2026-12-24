// What a layer cannot draw, told apart (plan B19). A node throws one of these instead of a plain
// error: the preview shows each state in its own way (a discreet outline while the file comes, the
// file's name when it is missing, a hint when nothing is chosen, red only for a real error), and an
// export draws none of them. A plugin, which cannot import these classes, sets `failure` on the
// error it throws to the same word.

/** the three states a layer can be in that are not errors of its own */
export type LayerFailure = 'loading' | 'missing' | 'choose';

/** the file is on its way: the frame is drawn again once it has come */
export class FileLoading extends Error {
  readonly failure = 'loading' as const;
  readonly file: string;
  constructor(file: string) { super(`${file} is still loading`); this.name = 'FileLoading'; this.file = file; }
}

/** the file could not be read: gone, renamed, or refused */
export class FileMissing extends Error {
  readonly failure = 'missing' as const;
  readonly file: string;
  constructor(file: string, why = '') { super(`${file} is missing${why ? `: ${why}` : ''}`); this.name = 'FileMissing'; this.file = file; }
}

/**
 * No file (or folder) is set yet: the layer waits for one; an export leaves it empty. `prop` names
 * the setting it waits for (a transcript, an event list, a video layer): the preview says it and
 * offers a button that leads to it (plan C6).
 */
export class NothingChosen extends Error {
  readonly failure = 'choose' as const;
  readonly what: 'file' | 'folder';
  readonly prop?: string;
  constructor(what: 'file' | 'folder', prop?: string) { super(`no ${prop ?? what} chosen`); this.name = 'NothingChosen'; this.what = what; if (prop) this.prop = prop; }
}

let losses = 0;
/** a graphics context was taken back (the picture's, an effect's, a node's): counted, so a frame drawn across it is drawn again once the card is back (plan B24) */
export function noteGpuLoss() { losses++; }
/** how many graphics contexts were taken back since the page opened */
export function gpuLosses(): number { return losses; }

/** which state an error stands for, or null for a real error (by its `failure` word, so a plugin's errors count too) */
export function failureOf(e: unknown): { kind: LayerFailure; file?: string; what?: 'file' | 'folder'; prop?: string } | null {
  const f = (e as { failure?: unknown } | null)?.failure;
  if (f !== 'loading' && f !== 'missing' && f !== 'choose') return null;
  const { file, what, prop } = e as { file?: unknown; what?: unknown; prop?: unknown };
  return { kind: f, ...(typeof file === 'string' ? { file } : {}), ...(what === 'file' || what === 'folder' ? { what } : {}), ...(typeof prop === 'string' && prop ? { prop } : {}) };
}
