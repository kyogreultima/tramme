// The options every renderer the editor opens shares: the preview, its stills and thumbnails
// (frames.ts) and the export in the browser draw the same way, so the film exported is the one
// seen. Written here once; each adds only what is its own (the preview's scale, its isolation).

import { RENDER_PROFILES, type RendererOptions } from '@tramme/render';
import { filterModule } from './plugins/index.ts';
import { declaredModule } from './plugins/sandbox-draw.ts';

/** the editor served from this machine (pnpm dev): a simulation that changes the state it is given fails at once, named */
export const LOCAL = typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);

/**
 * How the editor draws: the layers on the graphics card (on the processor, an export of 1080p
 * took twenty times longer and froze the page), the plugins' render code from the sandbox's
 * declarations when it owns their modules, else without their tools and checks.
 */
export function editorRenderer(sandboxed: boolean, compId?: string): RendererOptions {
  return {
    compId, raster: RENDER_PROFILES.faithful.raster, freezeStates: LOCAL,
    pluginModule: sandboxed ? undefined : filterModule, sandboxModules: sandboxed, sandboxDeclarations: sandboxed ? declaredModule : undefined,
  };
}
