// The plugin sandbox's worker as both builds make it (plan N17, found at the end of lot N): Chrome refuses the
// data: URL the project sandbox starts it from past 2 MiB, without a word, and every project with code stops.
// The bundle stays under the budget, and zod's other languages stay out of it.

import { describe, expect, it } from 'vitest';
import * as esbuild from 'esbuild';
import { enginePure, SANDBOX_URL_BUDGET, sandboxUrlLength } from '../../../scripts/engine-pure.ts';

describe('the plugin sandbox worker', () => {
  it('stays under the size the project sandbox can start it from', async () => {
    const r = await esbuild.build({
      entryPoints: ['apps/editor/src/plugins/worker.ts'], bundle: true, format: 'esm', platform: 'browser', target: 'chrome120',
      minify: true, write: false, metafile: true, logLevel: 'error', plugins: [enginePure],
    });
    const code = r.outputFiles[0].text;
    expect(sandboxUrlLength(code)).toBeLessThan(SANDBOX_URL_BUDGET);
    const inputs = Object.keys(Object.values(r.metafile.outputs)[0].inputs);
    expect(inputs.filter((f) => /zod[\\/]v4[\\/]locales[\\/](?!en\.js)/.test(f))).toEqual([]);
  }, 60_000);
});
