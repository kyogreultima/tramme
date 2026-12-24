// The render profiles, written once: the editor's preview and export, the command line
// (packages/cli/src/jobs.ts, page.ts) and the online render (apps/renderer, through the command
// line) read them, so one film looks the same wherever it is made.
//   faithful: the composition's own motion blur, as sub-frames (exact, slower)
//   fast:     one picture a frame, each layer blurred along its move (B5, B6; about five times faster)
// Both draw the layers on the graphics card (the editor's choice: on the processor an export of
// 1080p took twenty times longer), so a film differs between profiles by its blur alone.

import type { RendererOptions, RenderOptions } from './renderer.ts';

export type RenderProfileName = 'faithful' | 'fast';

export interface RenderProfile {
  /** sub-frames (the composition's samples) or one picture blurred along each layer's move */
  blur: 'subframes' | 'velocity';
  raster: NonNullable<RendererOptions['raster']>;
}

export const RENDER_PROFILES: Record<RenderProfileName, RenderProfile> = {
  faithful: { blur: 'subframes', raster: 'gpu' },
  fast: { blur: 'velocity', raster: 'gpu' },
};

/** the profile of an export that names none (the owner's decision DEC-1: the exact blur, the fast one offered beside it) */
export const DEFAULT_RENDER_PROFILE: RenderProfileName = 'faithful';

/** whether a name is a profile's (a command line flag, a request's query) */
export const isRenderProfile = (name: unknown): name is RenderProfileName => typeof name === 'string' && Object.hasOwn(RENDER_PROFILES, name);

/**
 * The per-frame options of a profile. A sample count asked for by hand
 * (--samples, a fast preview) is sub-frames whatever the profile says.
 */
export function profileFrameOptions(name: RenderProfileName = DEFAULT_RENDER_PROFILE, samples?: number): RenderOptions {
  if (samples !== undefined) return { samples };
  return RENDER_PROFILES[name].blur === 'velocity' ? { motionBlur: 'velocity' } : {};
}
