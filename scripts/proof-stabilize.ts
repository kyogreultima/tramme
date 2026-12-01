// The stabilisation of a clip, end to end, for its proof (docs/proofs-roadmap.md):
//   node scripts/proof-stabilize.ts <video> [--start 0] [--seconds 8] [--strength 0.5] [--out out/proofs/stabilize]
// The span cut to 1080p, read as the editor's tool reads it (grey frames 320
// wide, the move between each two by frameMotion, the path smoothed over
// `strength` seconds, the zoom that hides the edges), saved as the
// stabilisation asset of a project whose video layer plays it, rendered by
// the command line, and the shake measured before and after
// (scripts/proof-shake.ts: pixels of a 1920-wide frame).

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { corrections, coverZoom, frameMotion, type GrayFrame, type Motion, type Stabilization } from '@tramme/core';
import { newProject } from '@tramme/project';
import { FFMPEG } from '../packages/cli/src/media.ts';
import { shake } from './proof-shake.ts';

const args = process.argv.slice(2);
const num = (f: string, d: number) => { const i = args.indexOf(`--${f}`); return i >= 0 ? Number(args[i + 1]) : d; };
const str = (f: string, d: string) => { const i = args.indexOf(`--${f}`); return i >= 0 ? args[i + 1] : d; };
const file = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
if (!file) { console.error('usage: node scripts/proof-stabilize.ts <video> [--start 0] [--seconds 8] [--strength 0.5] [--out folder]'); process.exit(1); }
const start = num('start', 0), seconds = num('seconds', 8), strength = num('strength', 0.5), out = path.resolve(str('out', 'out/proofs/stabilize'));
const FPS = 24, W = 320, H = 180;

const project = path.join(out, 'project');
fs.rmSync(project, { recursive: true, force: true });
fs.mkdirSync(path.join(project, 'assets'), { recursive: true });
const clip = path.join(project, 'assets', 'clip.mp4');
execFileSync(FFMPEG, ['-v', 'error', '-y', '-ss', String(start), '-t', String(seconds), '-i', file, '-vf', `fps=${FPS},scale=1920:1080`, '-an', '-c:v', 'libx264', '-crf', '16', '-preset', 'veryfast', clip]);

// the frames as the tool reads them, and the move from each to the next
const raw = execFileSync(FFMPEG, ['-v', 'error', '-i', clip, '-vf', `scale=${W}:${H},format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 30 });
const n = Math.floor(raw.length / (W * H));
const frame = (i: number): GrayFrame => ({ width: W, height: H, data: Float32Array.from(raw.subarray(i * W * H, (i + 1) * W * H), (v) => v / 255) });
const moves: Motion[] = [];
let prev = frame(0);
for (let i = 1; i < n; i++) { const f = frame(i); moves.push(frameMotion(prev, f)); prev = f; }
const list = corrections(moves, W, H, strength * FPS);
const zoom = coverZoom(list, W, H);
const data: Stabilization = { version: 1, kind: 'stabilize', source: 'clip', width: 1920, height: 1080, zoom, frames: list.map((c, i) => ({ t: +(i / FPS).toFixed(4), ...c })) };
fs.writeFileSync(path.join(project, 'assets', 'clip.stabilize.json'), JSON.stringify(data));

const { doc, manifest } = newProject({ name: 'stabilize', width: 1920, height: 1080, fps: FPS, duration: +(n / FPS).toFixed(3) });
doc.assets.clip = { type: 'video', src: 'assets/clip.mp4' };
doc.assets.stab = { type: 'json', src: 'assets/clip.stabilize.json' };
const comp = doc.compositions[doc.root];
comp.layers = { v: { type: 'video', transform: { position: [960, 540] }, props: { video: 'clip', size: [1920, 1080], stabilize: 'stab' } } } as never;
comp.order = ['v'];
fs.writeFileSync(path.join(project, 'document.tramme.json'), JSON.stringify(doc, null, 2));
fs.writeFileSync(path.join(project, 'tramme.json'), JSON.stringify(manifest, null, 2));
const after = path.join(out, 'stabilized.mp4');
execFileSync(process.execPath, [path.resolve('packages/cli/src/main.ts'), 'render', project, '--format', 'mp4', '--pages', '1', '--out', after], { stdio: 'inherit' });

const b = shake(clip, seconds, 0), a = shake(after, seconds, 0);
console.log(JSON.stringify({ file, start, seconds, strength, zoom: +zoom.toFixed(3), before: b.jitter, after: a.jitter, frames: n }));
