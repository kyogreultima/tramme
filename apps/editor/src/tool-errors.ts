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
  'needs-image': m('toolErrors.needs-image'),
  'needs-svg': m('toolErrors.needs-svg'),
  'not-said': m('toolErrors.not-said'),
  'needs-text': m('toolErrors.needs-text'),
  'needs-data': m('toolErrors.needs-data'),
  'too-many': m('toolErrors.too-many'),
  'needs-digits': m('toolErrors.needs-digits'),
  'needs-logo': m('toolErrors.needs-logo'),
  'needs-items': m('toolErrors.needs-items'),
  'needs-media': m('toolErrors.needs-media'),
  'needs-choice': m('toolErrors.needs-choice'),
  'needs-name': m('toolErrors.needs-name'),
  'needs-layers': m('toolErrors.needs-layers'),
  'needs-component': m('toolErrors.needs-component'),
  'needs-layer': m('toolErrors.needs-layer'),
  'needs-colours': m('toolErrors.needs-colours'),
  'needs-events': m('toolErrors.needs-events'),
  'needs-event-list': m('toolErrors.needs-event-list'),
  'events-unread': m('toolErrors.events-unread'),
  'needs-video': m('toolErrors.needs-video'),
  'needs-picture': m('toolErrors.needs-picture'),
  'needs-sound': m('toolErrors.needs-sound'),
  'needs-track': m('toolErrors.needs-track'),
  'needs-cutout': m('toolErrors.needs-cutout'),
  'needs-glb': m('toolErrors.needs-glb'),
  'needs-character': m('toolErrors.needs-character'),
  'needs-script': m('toolErrors.needs-script'),
  'needs-reference': m('toolErrors.needs-reference'),
  'needs-sound-track': m('toolErrors.needs-sound-track'),
  'needs-prompt': m('toolErrors.needs-prompt'),
  'not-playing': m('toolErrors.not-playing'),
  'needs-clip': m('toolErrors.needs-clip'),
  'needs-clips': m('toolErrors.needs-clips'),
  'clip-locked': m('toolErrors.clip-locked'),
  'nothing-to-change': m('toolErrors.nothing-to-change'),
  'needs-media-file': m('toolErrors.needs-media-file'),
  'needs-video-sound': m('toolErrors.needs-video-sound'),
  'empty-range': m('toolErrors.empty-range'),
  'needs-scene': m('toolErrors.needs-scene'),
  'needs-plugin': m('toolErrors.needs-plugin'),
  'needs-reasons': m('toolErrors.needs-reasons'),
  'needs-files': m('toolErrors.needs-files'),
  'needs-input': m('toolErrors.needs-input'),
  'needs-target': m('toolErrors.needs-target'),
  'needs-plan': m('toolErrors.needs-plan'),
  'needs-assistant': m('toolErrors.needs-assistant'),
  'needs-provider': m('toolErrors.needs-provider'),
  'model-unreachable': m('toolErrors.model-unreachable'),
  'paid-cap': m('toolErrors.paid-cap'),
};

/** the media a tool needs, said by its kinds: a sound (or the sound of a video), a picture (a video or an image), a video, an image */
export function needsMedia(kinds: readonly string[], message: string): ToolError {
  const k = new Set(kinds.map((x) => (x === 'sound' ? 'audio' : x)));
  const code = k.has('audio') ? 'needs-sound' : k.has('video') && k.has('image') ? 'needs-picture' : k.has('video') ? 'needs-video' : 'needs-image';
  return new ToolError(code, message);
}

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
