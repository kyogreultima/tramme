// node scripts/sound-candidates.ts [--out out/sound-candidates] [--per 4]
//
// The candidates for the recordings shipped with the editor (sound-roadmap.md:
// whooshes, risers and foley, CC0 only, judged by hand before they ship).
// Searches Freesound's CC0 recordings through the anonymous Openverse search,
// as sound-find does, judges each one with the same soundFlaws (two events in
// one clip, a steady noise, clicks in a smooth sound, a clipped take) and
// keeps the clean ones, a few per kind, with a page to listen to them side by
// side. The ones kept go in sounds/recorded.json, which scripts/sound-recordings.ts
// ships with the editor.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { soundFlaws } from '../packages/core/src/spectrum.ts';
import { FFMPEG } from '../packages/cli/src/media.ts';

const argv = process.argv.slice(2);
const flag = (name: string, fallback: string) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : fallback; };
const out = path.resolve(flag('out', 'out/sound-candidates')), per = Number(flag('per', '4'));

/** the kinds to ship, each with its searches and the kind soundFlaws judges it as */
const KINDS: { kind: string; judge: string; queries: string[] }[] = [
  { kind: 'whoosh', judge: 'whoosh', queries: ['whoosh', 'swoosh transition', 'air whoosh fast'] },
  { kind: 'riser', judge: 'riser', queries: ['riser', 'tension riser', 'reverse swell'] },
  { kind: 'impact', judge: 'impact', queries: ['cinematic impact', 'deep boom hit'] },
  { kind: 'foley-paper', judge: 'foley', queries: ['paper rustle', 'page turn'] },
  { kind: 'foley-cloth', judge: 'foley', queries: ['cloth rustle', 'fabric movement'] },
  { kind: 'foley-click', judge: 'click', queries: ['mouse click', 'switch click'] },
  { kind: 'foley-keys', judge: 'foley', queries: ['keyboard typing', 'keys jingle'] },
  { kind: 'foley-steps', judge: 'foley', queries: ['footsteps wood', 'footsteps concrete'] },
];

interface Found { id: string; title: string; url: string; license?: string; duration?: number; creator?: string; foreign_landing_url?: string }
interface Kept { kind: string; id: string; title: string; author: string; page: string; file: string; seconds: number }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function search(q: string): Promise<Found[]> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(`https://api.openverse.org/v1/audio/?${new URLSearchParams({ q, license: 'cc0', source: 'freesound', page_size: '20' })}`, { headers: { 'user-agent': 'tramme-sound-candidates' } });
    if (r.ok) return ((await r.json()) as { results: Found[] }).results;
    await sleep(5000 * (attempt + 1));
  }
  return [];
}

/** mono samples at 48 kHz, decoded by ffmpeg */
function decode(file: string): Float32Array {
  const raw = execFileSync(FFMPEG, ['-v', 'error', '-i', file, '-ac', '1', '-ar', '48000', '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  return new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4).slice();
}

fs.mkdirSync(out, { recursive: true });
const kept: Kept[] = [], refused: string[] = [];
const seen = new Set<string>();
for (const k of KINDS) {
  const dir = path.join(out, k.kind);
  fs.mkdirSync(dir, { recursive: true });
  let n = 0;
  for (const q of k.queries) {
    for (const x of await search(q)) {
      if (n >= per) break;
      if (seen.has(x.id) || !x.url || (x.duration ?? 0) <= 0 || (x.duration ?? 0) > 12000 || x.license !== 'cc0') continue;
      seen.add(x.id);
      const res = await fetch(x.url).catch(() => null);
      if (!res?.ok) continue;
      const ext = (new URL(x.url).pathname.match(/\.(mp3|ogg|wav|flac)$/i)?.[1] ?? 'mp3').toLowerCase();
      const file = path.join(dir, `${x.id}.${ext}`);
      fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
      let flaws: string[];
      try { flaws = soundFlaws([decode(file)], 48000, k.judge); } catch { flaws = ['undecodable']; }
      if (flaws.length) { refused.push(`${k.kind}: ${x.title} (${flaws.join(', ')})`); fs.rmSync(file); continue; }
      kept.push({ kind: k.kind, id: x.id, title: x.title, author: x.creator ?? '', page: x.foreign_landing_url ?? '', file: path.relative(out, file).replace(/\\/g, '/'), seconds: (x.duration ?? 0) / 1000 });
      n++;
      console.log(`kept ${k.kind}: ${x.title} by ${x.creator}`);
    }
    await sleep(1500);
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const rows = KINDS.map((k) => `<section><h2>${k.kind}</h2>${kept.filter((x) => x.kind === k.kind).map((x) => `
  <div class="row"><audio controls preload="none" src="${x.file}"></audio><div><b>${esc(x.title)}</b> · ${esc(x.author)} · ${x.seconds.toFixed(1)} s · <a href="${esc(x.page)}">CC0, Freesound</a>
  <label><input type="checkbox" data-id="${x.id}" data-kind="${k.kind}"> ship it</label></div></div>`).join('') || '<p>none kept</p>'}</section>`).join('\n');
fs.writeFileSync(path.join(out, 'index.html'), `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sound candidates</title>
<style>:root{color-scheme:light dark}body{font:15px/1.5 system-ui,sans-serif;max-width:900px;margin:0 auto;padding:24px 16px}.row{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:8px 0}audio{width:280px}label{margin-left:8px}</style>
<h1>Sound candidates</h1><p>CC0 recordings from Freesound that passed the flaw check. Tick the ones to ship, then copy the list.</p>
${rows}
<p><button id="copy">Copy the ticked ids</button></p><pre id="out"></pre>
<script>document.getElementById('copy').onclick=()=>{const ids=[...document.querySelectorAll('input:checked')].map(i=>i.dataset.kind+':'+i.dataset.id);document.getElementById('out').textContent=ids.join('\\n');navigator.clipboard?.writeText(ids.join('\\n')).catch(()=>{});};</script>`);
fs.writeFileSync(path.join(out, 'candidates.json'), JSON.stringify({ kept, refused }, null, 2) + '\n');
console.log(`${kept.length} kept, ${refused.length} refused by the flaw check; listen at ${path.join(out, 'index.html')}`);
