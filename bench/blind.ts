// node bench/blind.ts <series> [<series> …] --out out/bench/blind/<name> [--url http://localhost:8792]
// node bench/blind.ts --reveal out/bench/blind/<name> <scores.json>
//
// The films of one or more series shown shuffled and unnamed, to be scored
// blind. Each run's project is taken from its server (the link in run.json),
// rendered to MP4 by the command line, and given a code of two letters; the
// page lists the films by brief in a random order, with a score from 1 to 10
// under each and a button that copies the scores. The key (code → series,
// brief, run) is written apart, in key.json, and read only by --reveal, which
// joins the scores to it and prints them by brief and by series.

import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

interface Run { brief: string; series: string; project: string; dollars: number; minutes: number; capped: boolean; error: string | null }
interface Film { code: string; brief: string; series: string; run: string; dollars: number; minutes: number; capped: boolean; file: string | null }

const argv = process.argv.slice(2);
const flag = (name: string) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : undefined; };
const CLI = path.join('packages', 'cli', 'src', 'main.ts');
const cli = (args: string[], log: string) => {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
  fs.writeFileSync(log, `${r.stdout ?? ''}${r.stderr ?? ''}`);
  return r.status === 0;
};

/** every run of the series (folders under out/bench, or paths) */
function runsOf(names: string[]): { run: Run; dir: string }[] {
  const out: { run: Run; dir: string }[] = [];
  for (const name of names) {
    const dir = fs.existsSync(name) ? name : path.join('out', 'bench', name);
    if (!fs.existsSync(dir)) throw new Error(`no series at ${dir}`);
    for (const d of fs.readdirSync(dir).sort()) {
      const file = path.join(dir, d, 'run.json');
      if (fs.existsSync(file)) out.push({ run: JSON.parse(fs.readFileSync(file, 'utf8')) as Run, dir: path.join(dir, d) });
    }
  }
  return out;
}

/** codes of two letters, each drawn once, in a random order */
function codes(n: number): string[] {
  const all: string[] = [];
  for (const a of 'BCDFGHJKLMNPQRSTVWXZ') for (const b of 'AEIOU') all.push(a + b);
  for (let i = all.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [all[i], all[j]] = [all[j], all[i]]; }
  if (n > all.length) throw new Error(`at most ${all.length} films at once`);
  return all.slice(0, n);
}

const shuffled = <T,>(xs: T[]): T[] => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function page(films: Film[], prompts: Map<string, string>): string {
  const briefs = shuffled([...new Set(films.map((f) => f.brief))]);
  const bands = briefs.map((b) => {
    const cards = shuffled(films.filter((f) => f.brief === b)).map((f) => `
      <figure>
        ${f.file ? `<video controls preload="metadata" src="films/${f.code}.mp4"></video>` : '<div class="missing">not rendered</div>'}
        <figcaption><b>${f.code}</b>
          <label>Score <input type="number" min="1" max="10" step="1" data-code="${f.code}"></label>
        </figcaption>
      </figure>`).join('');
    return `<section><h2>${esc(prompts.get(b) ?? b)}</h2><div class="films">${cards}</div></section>`;
  }).join('\n');
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Blind scoring</title>
<style>
:root { --bg: #f6f6f4; --fg: #18181a; --muted: #6b6b70; --line: #e2e2de; color-scheme: light dark }
@media (prefers-color-scheme: dark) { :root { --bg: #111113; --fg: #ececee; --muted: #9a9aa2; --line: #2a2a2f } }
body { background: var(--bg); color: var(--fg); font: 15px/1.5 system-ui, sans-serif; margin: 0; padding: 32px 16px 64px }
main { max-width: 1240px; margin: 0 auto; display: grid; gap: 40px }
h1 { font-size: 26px; margin: 0 } h2 { font-size: 16px; font-weight: 500; color: var(--muted); max-width: 90ch; margin: 0 0 12px }
.films { display: grid; gap: 16px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 360px), 1fr)); align-items: start }
figure { margin: 0; display: grid; gap: 8px } video { width: 100%; background: #000; border: 1px solid var(--line); border-radius: 6px }
figcaption { display: flex; justify-content: space-between; align-items: center; font-family: ui-monospace, monospace }
input { width: 4em; font: inherit } .missing { padding: 48px; text-align: center; color: var(--muted); border: 1px dashed var(--line) }
button { font: inherit; padding: 8px 16px; justify-self: start } #out { font-family: ui-monospace, monospace; font-size: 13px; white-space: pre-wrap; color: var(--muted) }
</style>
<main>
<header><h1>Blind scoring</h1><p>Each film 1 to 10 against the reference's level of finish. The codes say nothing about who made them.</p></header>
${bands}
<button id="copy">Copy the scores</button><div id="out"></div>
</main>
<script>
const KEY = 'blind-scores-' + location.pathname;
const inputs = [...document.querySelectorAll('input[data-code]')];
try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); for (const i of inputs) if (s[i.dataset.code]) i.value = s[i.dataset.code]; } catch {}
const scores = () => Object.fromEntries(inputs.filter((i) => i.value).map((i) => [i.dataset.code, Number(i.value)]));
for (const i of inputs) i.addEventListener('input', () => { try { localStorage.setItem(KEY, JSON.stringify(scores())); } catch {} });
document.getElementById('copy').onclick = async () => {
  const text = JSON.stringify(scores(), null, 2);
  document.getElementById('out').textContent = text;
  try { await navigator.clipboard.writeText(text); } catch {}
};
</script>`;
}

function make(names: string[], out: string) {
  const runs = runsOf(names).filter(({ run }) => run.project);
  const prompts = new Map<string, string>(JSON.parse(fs.readFileSync(path.join('bench', 'briefs.json'), 'utf8')).briefs.map((b: { id: string; prompt: string }) => [b.id, b.prompt]));
  fs.mkdirSync(path.join(out, 'films'), { recursive: true });
  fs.mkdirSync(path.join(out, 'src'), { recursive: true });
  const given = codes(runs.length);
  const films: Film[] = [];
  for (const [i, { run, dir }] of runs.entries()) {
    const code = given[i], url = new URL(run.project), id = url.pathname.split('/').pop()!;
    const archive = path.join(out, 'src', `${code}.tramme`), folder = path.join(out, 'src', code), mp4 = path.join(out, 'films', `${code}.mp4`);
    let file: string | null = null;
    const r = spawnSync('curl', ['-s', '-f', '-o', archive, `${flag('url') ?? url.origin}/api/projects/${id}/export`]);
    // a plugin's declarations are read in a browser, which a loaded machine can keep past its deadline: tried twice
    const twice = (args: string[], log: string) => cli(args, log) || cli(args, log);
    if (r.status === 0 && twice(['unpack', archive, '--out', folder], path.join(out, 'src', `${code}.unpack.log`))
      && twice(['render', folder, '--format', 'mp4', '--crf', '23', '--out', mp4], path.join(out, 'src', `${code}.render.log`))) file = mp4;
    console.log(`${code} ${file ? 'rendered' : 'NOT RENDERED'}`);
    films.push({ code, brief: run.brief, series: run.series, run: dir, dollars: run.dollars, minutes: run.minutes, capped: run.capped, file });
  }
  fs.writeFileSync(path.join(out, 'key.json'), JSON.stringify(films, null, 2) + '\n');
  fs.writeFileSync(path.join(out, 'index.html'), page(films, prompts));
  console.log(`${films.length} films in ${out}/index.html; the key is ${out}/key.json (do not open it before scoring)`);
}

function reveal(out: string, scoresFile: string) {
  const films = JSON.parse(fs.readFileSync(path.join(out, 'key.json'), 'utf8')) as Film[];
  const scores = JSON.parse(fs.readFileSync(scoresFile, 'utf8')) as Record<string, number>;
  const bySeries = new Map<string, number[]>();
  for (const brief of [...new Set(films.map((f) => f.brief))].sort()) {
    console.log(brief);
    for (const f of films.filter((x) => x.brief === brief).sort((a, b) => a.series.localeCompare(b.series))) {
      const s = scores[f.code];
      console.log(`  ${f.series.padEnd(14)} ${f.code}  ${s ?? '-'}  $${f.dollars.toFixed(2)}${f.capped ? ' (cap)' : ''}  ${f.minutes} min`);
      if (s) bySeries.set(f.series, [...(bySeries.get(f.series) ?? []), s]);
    }
  }
  for (const [s, xs] of bySeries) console.log(`${s.padEnd(16)} mean ${(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(2)} on ${xs.length} films`);
}

if (argv[0] === '--reveal') reveal(argv[1], argv[2]);
else {
  const names = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--out' && argv[i - 1] !== '--url');
  const out = flag('out');
  if (!names.length || !out) { console.error('usage: node bench/blind.ts <series> [<series> …] --out <folder>\n       node bench/blind.ts --reveal <folder> <scores.json>'); process.exit(1); }
  make(names, out);
}
