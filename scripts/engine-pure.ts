// The esbuild plugin both builds of the plugin sandbox's worker use: the editor's (apps/editor/build.ts) and the
// local server's (packages/cli/src/server.ts), so the worker each serves is the same size.

import type * as esbuild from 'esbuild';
import path from 'node:path';

/**
 * The engine's sources have no effect of their own when imported (nothing registers itself at import): told so,
 * the sandbox bundle leaves out the modules the worker never uses (the document schema and its validator among
 * them), which keeps its data: URL far under the limit as the built-in effects grow.
 */
export const enginePure: esbuild.Plugin = {
  name: 'engine-pure',
  setup: (b) => {
    b.onResolve({ filter: /\.ts$/ }, async (a) => {
      if (a.pluginData === 'engine-pure') return undefined;
      const r = await b.resolve(a.path, { resolveDir: a.resolveDir, kind: a.kind, importer: a.importer, pluginData: 'engine-pure' });
      if (r.errors.length || !/[\\/]packages[\\/](core|nodes|render|interop)[\\/]src[\\/]/.test(r.path)) return undefined;
      return { path: r.path, sideEffects: false };
    });
    // zod's every language for its messages (`z.locales`, a quarter of the bundle): the worker reads none of them,
    // its English messages come from zod's own `en`, so the namespace keeps only that one
    b.onResolve({ filter: /[\\/]locales[\\/]index\.js$/ }, (a) => (/[\\/]zod[\\/]/.test(a.importer)
      ? { path: path.join(a.resolveDir, '../locales/en.js'), namespace: 'zod-locales' } : undefined));
    b.onLoad({ filter: /.*/, namespace: 'zod-locales' }, (a) => ({ contents: `export { default as en } from ${JSON.stringify(a.path)};`, resolveDir: path.dirname(a.path), loader: 'js' }));
  },
};

/**
 * The project sandbox starts the worker from a data: URL of this bundle (project-sandbox.html), and Chrome refuses
 * a URL over 2 MiB without a word: the worker fails with "unknown error" and every project with code stops. Both
 * builds and the test that measures the bundle keep it under 85 % of that.
 */
export const SANDBOX_URL_LIMIT = 2 * 1024 * 1024;
export const SANDBOX_URL_BUDGET = Math.floor(SANDBOX_URL_LIMIT * 0.85);
export const sandboxUrlLength = (code: string) => `data:text/javascript;charset=utf-8,${encodeURIComponent(code)}`.length;
