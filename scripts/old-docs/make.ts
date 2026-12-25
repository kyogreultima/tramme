// The old projects and their pictures (plan E11), made once and kept in packages/cli/test/fixtures/old-docs:
// for each published version (each release tag), a checkout of that tag makes its projects with its own
// code (generate-at.ts) and draws them with its own `tramme still`. A document two versions saved alike is
// kept once, drawn by the oldest. packages/cli/test/old-docs.test.ts opens them with today's code and draws
// them again: the pictures must be the same.
//   node scripts/old-docs/make.ts [--work <folder for the checkouts>] [--tags v0.1.0,v0.38.0]
// The checkouts reuse this checkout's installed packages (the oldest tags have no lockfile), and their
// Chrome is given --no-sandbox when this runs as root, as today's browser.ts does.

import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'packages/cli/test/fixtures/old-docs');
const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const WORK = path.resolve(arg('work') ?? path.join(os.tmpdir(), 'tramme-old-versions'));
/** the pictures are kept small: the test compares them at this size */
export const THUMB = 160;

const run = (cmd: string, args: string[], cwd = ROOT) => {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 256 << 20 });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')}: ${r.stderr || r.stdout}`.slice(0, 2000));
  return r.stdout;
};
const tags = (arg('tags')?.split(',') ?? run('git', ['tag']).split('\n').filter((t) => /^v\d+\.\d+\.\d+$/.test(t)))
  .sort((a, b) => { const [x, y] = [a, b].map((t) => t.slice(1).split('.').map(Number)); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; });

/** a checkout of the tag, with this checkout's packages and its own @tramme/* */
function checkout(tag: string): string {
  const wt = path.join(WORK, tag);
  if (!fs.existsSync(path.join(wt, 'package.json'))) run('git', ['worktree', 'add', '-f', '--detach', wt, tag]);
  const nm = path.join(wt, 'node_modules');
  fs.rmSync(nm, { recursive: true, force: true });
  fs.mkdirSync(path.join(nm, '@tramme'), { recursive: true });
  for (const src of [path.join(ROOT, 'node_modules/.pnpm/node_modules'), path.join(ROOT, 'node_modules')]) {
    for (const e of fs.readdirSync(src)) {
      if (e === '.pnpm' || e === '.bin' || e === '@tramme') continue;
      const names = e.startsWith('@') ? fs.readdirSync(path.join(src, e)).map((n) => `${e}/${n}`) : [e];
      for (const n of names) {
        const to = path.join(nm, n);
        if (fs.existsSync(to)) continue;
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.symlinkSync(fs.realpathSync(path.join(src, n)), to);
      }
    }
  }
  for (const dir of ['packages', 'apps']) for (const p of fs.readdirSync(path.join(wt, dir))) {
    const pkg = path.join(wt, dir, p, 'package.json');
    if (!fs.existsSync(pkg)) continue;
    const name = JSON.parse(fs.readFileSync(pkg, 'utf8')).name as string;
    if (name?.startsWith('@tramme/')) fs.symlinkSync(path.join(wt, dir, p), path.join(nm, name));
  }
  // Chrome refuses to start as root without --no-sandbox, which the oldest browser.ts did not pass
  const browser = path.join(wt, 'packages/cli/src/browser.ts');
  const src = fs.readFileSync(browser, 'utf8');
  if (!src.includes('no-sandbox')) fs.writeFileSync(browser, src.replace(/args: \[/, "args: [...(process.getuid?.() === 0 ? ['--no-sandbox'] : []),"));
  return wt;
}

interface Entry { tag: string; name: string; doc: string; times: number[] }
const index: Entry[] = fs.existsSync(path.join(OUT, 'index.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'index.json'), 'utf8')) : [];
fs.mkdirSync(path.join(OUT, 'docs'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'pictures'), { recursive: true });

for (const tag of tags) {
  const wt = checkout(tag);
  const made = JSON.parse(run(process.execPath, [path.join(ROOT, 'scripts/old-docs/generate-at.ts'), wt])) as { name: string; doc: unknown; times: number[] }[];
  let drawn = 0;
  for (const m of made) {
    const text = JSON.stringify(m.doc, null, 1) + '\n';
    const hash = crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);
    const docFile = path.join(OUT, 'docs', `${hash}.json`);
    const pictures = m.times.map((t) => path.join(OUT, 'pictures', `${hash}_${t.toFixed(3)}.png`));
    // the oldest version that saved it drew it
    if (!pictures.every((p) => fs.existsSync(p))) {
      fs.writeFileSync(docFile, text);
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tramme-old-still-'));
      const file = path.join(tmp, 'old.tramme.json');
      fs.copyFileSync(docFile, file);
      run(process.execPath, [path.join(wt, 'packages/cli/src/main.ts'), 'still', file, '--t', m.times.join(','), '--out', tmp], wt);
      for (let i = 0; i < m.times.length; i++) {
        const shot = fs.readdirSync(tmp).find((f) => f.endsWith(`_${m.times[i].toFixed(3)}.png`));
        if (!shot) throw new Error(`${tag} ${m.name}: no picture at ${m.times[i]} s`);
        await sharp(path.join(tmp, shot)).resize(THUMB, THUMB, { fit: 'inside' }).png({ compressionLevel: 9 }).toFile(pictures[i]);
      }
      fs.rmSync(tmp, { recursive: true, force: true });
      drawn++;
    }
    if (!index.some((e) => e.tag === tag && e.name === m.name)) index.push({ tag, name: m.name, doc: hash, times: m.times });
  }
  console.log(`${tag}: ${made.length} projects, ${drawn} drawn`);
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 1) + '\n');
}
