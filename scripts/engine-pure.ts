// The esbuild plugin both builds of the plugin sandbox's worker use: the editor's (apps/editor/build.ts) and the
// local server's (packages/cli/src/server.ts), so the worker each serves is the same size.

import type * as esbuild from 'esbuild';

/**
 * The engine's sources have no effect of their own when imported (nothing registers itself at import): told so,
 * the sandbox bundle leaves out the modules the worker never uses (the document schema and its validator among
 * them), which keeps its data: URL far under the limit as the built-in effects grow.
 */
export const enginePure: esbuild.Plugin = {
  name: 'engine-pure',
  setup: (b) => b.onResolve({ filter: /\.ts$/ }, async (a) => {
    if (a.pluginData === 'engine-pure') return undefined;
    const r = await b.resolve(a.path, { resolveDir: a.resolveDir, kind: a.kind, importer: a.importer, pluginData: 'engine-pure' });
    if (r.errors.length || !/[\\/]packages[\\/](core|nodes|render|interop)[\\/]src[\\/]/.test(r.path)) return undefined;
    return { path: r.path, sideEffects: false };
  }),
};
