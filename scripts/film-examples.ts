// Writes the examples made from film templates (plan S7) into examples/<name>/: the check of
// apps/editor/test/film-examples.test.ts, run so that it writes rather than compares. Then make their stills
// with `node scripts/example-thumbnails.ts`.
//
//   node scripts/film-examples.ts

import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const r = spawnSync('pnpm', ['vitest', 'run', 'apps/editor/test/film-examples.test.ts'], {
  cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, TRAMME_WRITE_EXAMPLES: '1' },
});
process.exit(r.status ?? 1);
