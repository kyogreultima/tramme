// A tool's error said to the person (plan R1): the model reads the English sentence the tool threw; the person reads
// this sentence instead, in their language, with what to do. A code the interface does not know falls back on the
// tool's own words.

import { ToolError, toolErrorOf } from '@tramme/core';
import { m, t } from './i18n/index.ts';

/** the person's sentence of each error code */
const TOOL_ERRORS: Record<string, string> = {
  'no-picture': m('toolErrors.no-picture'),
  'detach-what': m('toolErrors.detach-what'),
  'no-voice': m('toolErrors.no-voice'),
  'no-transcript': m('toolErrors.no-transcript'),
};

/** a file brought in as a video or a picture that holds no picture (a sound only, a damaged file) */
export const noPicture = () => new ToolError('no-picture', 'this file has no picture');

/** the person's sentence of a tool's error, or null when it is not one the interface words itself */
export function toolErrorText(e: unknown): string | null {
  const x = e && typeof e === 'object' && 'code' in e && 'values' in e && !(e instanceof Error) ? e as { code: string; values: Record<string, string | number> } : toolErrorOf(e);
  if (!x) return null;
  const key = TOOL_ERRORS[x.code];
  return key ? t(key, x.values) : null;
}

/** the codes the interface words (the test checks each has its sentence in every language) */
export const TOOL_ERROR_CODES = Object.keys(TOOL_ERRORS);
