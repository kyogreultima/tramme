// node bench/queue.ts <queue file> [--url http://localhost:8792]
//
// Runs bench/run.ts for each line of a queue file ("<brief> <series> [flags…]",
// # for a comment), one after the other, as long as the subscription allows:
// a run the 5-hour or weekly limit cut short (no usage, the limit named in its
// conversation) is removed and tried again once the limit has passed, checked
// every 15 minutes. A line done (its run.json in place, with usage) is not run
// again when the queue starts over, so it can be stopped and started at will.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const [file] = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--url');
const url = (() => { const i = process.argv.indexOf('--url'); return i >= 0 ? process.argv[i + 1] : 'http://localhost:8792'; })();
if (!file) { console.error('usage: node bench/queue.ts <queue file> [--url …]'); process.exit(1); }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const stamp = () => new Date().toTimeString().slice(0, 5);

/** the runs of a brief in a series, newest last */
const runsOf = (series: string, brief: string) => {
  const dir = path.join('out', 'bench', series);
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((d) => d.startsWith(`${brief}-`) && /^\d+$/.test(d.slice(brief.length + 1))).map((d) => path.join(dir, d)) : [];
};
/** whether a run spent anything: usage counted */
const spent = (dir: string) => { try { const r = JSON.parse(fs.readFileSync(path.join(dir, 'run.json'), 'utf8')); return r.dollars > 0 || r.requests > 1; } catch { return false; } };
const limited = (dir: string) => {
  const chats = path.join(dir, '.tramme', 'chats');
  if (!fs.existsSync(chats)) return false;
  return fs.readdirSync(chats).some((f) => /hit your .{0,20}limit|usage limit|rate limit/i.test(fs.readFileSync(path.join(chats, f), 'utf8')));
};

/** a run finished whole: it spent, and no limit cut it (its scenes built apart included) */
const whole = (dir: string) => spent(dir) && !limited(dir);
/** a run the limit cut after it had begun: kept apart (out/bench/cut/), its cost still counted there, and run again */
const setAside = (dir: string) => {
  const to = path.join('out', 'bench', 'cut', `${path.basename(path.dirname(dir))}-${path.basename(dir)}-${Date.now()}`);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.renameSync(dir, to);
  return to;
};

const lines = fs.readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
// a line asked twice (two runs of one brief) is done once that many runs spent something
const wanted = new Map<string, number>();
for (const line of lines) {
  const [brief, series, ...flags] = line.split(/\s+/);
  const key = `${series}/${brief}`;
  wanted.set(key, (wanted.get(key) ?? 0) + 1);
  for (const dir of runsOf(series, brief)) if (spent(dir) && limited(dir)) console.log(`${dir}: cut by the limit, set aside in ${setAside(dir)}`);
  if (runsOf(series, brief).filter(whole).length >= wanted.get(key)!) { console.log(`=== ${line}: done before`); continue; }
  for (;;) {
    console.log(`=== ${line} ${stamp()}`);
    // a line may name its own server (the baseline's): its address wins over the queue's
    const r = spawnSync(process.execPath, ['bench/run.ts', brief, '--series', series, '--effort', 'medium', ...(flags.includes('--url') ? [] : ['--url', url]), ...flags], { encoding: 'utf8' });
    const last = (r.stdout ?? '').trim().split('\n').at(-1) ?? '';
    const dir = runsOf(series, brief).sort((a, b) => fs.statSync(a).mtimeMs - fs.statSync(b).mtimeMs).at(-1);
    if (dir && whole(dir)) { console.log(last); break; }
    if (dir && limited(dir)) {
      if (spent(dir)) console.log(`cut by the limit after it began: set aside in ${setAside(dir)}`);
      else fs.rmSync(dir, { recursive: true, force: true });
      console.log(`limit reached at ${stamp()}: waiting for it to pass`);
      await sleep(15 * 60_000);
      continue;
    }
    // failed for another reason: said, and the queue goes on
    console.log(`failed: ${last || (r.stderr ?? '').trim().split('\n').at(-1)}`);
    break;
  }
}
console.log(`=== queue done ${stamp()}`);
