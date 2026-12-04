// The recordings shipped with the editor beside Kenney's packs: whooshes,
// risers, impacts and foley, CC0 sounds of Freesound listed in
// sounds/recorded.json (gathered and judged by scripts/sound-candidates.ts).
// Fetches each one through Openverse (the preview Freesound serves), writes
// it as sounds/recorded/<kind>/<slug>.ogg (Vorbis, as the packs), measures it
// as the library does and puts its entry in sounds/catalog.json, credited to
// its author with its page. Run again after changing the list.
//
//   node scripts/sound-recordings.ts

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { soundFigures, type SoundEntry } from '@tramme/core';
import { FFMPEG } from '../packages/cli/src/media.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOUNDS = path.join(ROOT, 'sounds'), OUT = path.join(SOUNDS, 'recorded');

interface Recorded { openverse: string; title: string; author: string; url: string; license: string; kind: string; tags: string[] }
const list = (JSON.parse(fs.readFileSync(path.join(SOUNDS, 'recorded.json'), 'utf8')) as { sounds: Recorded[] }).sounds;

const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** the file Openverse points to for a sound (Freesound's preview) */
async function source(id: string): Promise<string> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch(`https://api.openverse.org/v1/audio/${id}/`, { headers: { 'user-agent': 'tramme-sound-recordings' } });
    if (r.ok) return ((await r.json()) as { url: string }).url;
    await sleep(4000 * (attempt + 1));
  }
  throw new Error(`openverse ${id}: not found`);
}

fs.rmSync(OUT, { recursive: true, force: true });
const entries: SoundEntry[] = [];
const taken = new Set<string>();
for (const s of list) {
  const res = await fetch(await source(s.openverse));
  if (!res.ok) throw new Error(`${s.title}: HTTP ${res.status}`);
  const tmp = path.join(os.tmpdir(), `tramme-recorded-${s.openverse}`);
  fs.writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
  let name = slug(s.title) || s.openverse.slice(0, 8);
  while (taken.has(`${s.kind}/${name}`)) name += '-2';
  taken.add(`${s.kind}/${name}`);
  const file = `recorded/${s.kind}/${name}.ogg`;
  fs.mkdirSync(path.join(SOUNDS, 'recorded', s.kind), { recursive: true });
  // Vorbis at 48 kHz, as the packs ship; the levels left as recorded
  execFileSync(FFMPEG, ['-v', 'error', '-y', '-i', tmp, '-map_metadata', '-1', '-ar', '48000', '-c:a', 'libvorbis', '-q:a', '5', path.join(SOUNDS, file)]);
  const raw = execFileSync(FFMPEG, ['-v', 'error', '-i', path.join(SOUNDS, file), '-ac', '1', '-ar', '48000', '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  fs.rmSync(tmp);
  const f = soundFigures([new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4)], 48000);
  entries.push({ id: `recorded-${s.kind}-${name}`, title: s.title, kind: s.kind, tags: s.tags, source: 'built-in', file, duration: f.duration, peakAt: f.peakAt, peakDb: f.peakDb, loudDb: f.loudDb, license: s.license, author: s.author, url: s.url });
  console.log(`${file} (${f.duration.toFixed(1)} s)`);
  await sleep(800);
}

// variants of one sound ("Footstep in a hall 1", "… 2") share a family, so a sound placed many times alternates them
const familyOf = (e: SoundEntry) => e.id.replace(/-\d+$/, '');
const count = new Map<string, number>();
for (const e of entries) count.set(familyOf(e), (count.get(familyOf(e)) ?? 0) + 1);
for (const e of entries) if ((count.get(familyOf(e)) ?? 0) > 1) e.family = familyOf(e);

// the catalog keeps the packs' entries; the recordings' are replaced
const catalogPath = path.join(SOUNDS, 'catalog.json');
const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as { version: number; sounds: SoundEntry[] };
catalog.sounds = [...catalog.sounds.filter((e) => !e.file?.startsWith('recorded/')), ...entries];
fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 1) + '\n');
console.log(`${entries.length} recordings in the catalog (${catalog.sounds.length} sounds in all)`);
