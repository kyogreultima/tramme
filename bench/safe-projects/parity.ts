// node bench/safe-projects/parity.ts [--out out/safe-projects/parity] [--cases video,3d,...]
//
// The release gate's comparison on this machine: representative projects
// (video, transparency, 3D, simulations, expressions, modifiers, effects, a
// plugin, vector output) drawn twice by the command line, on the render page
// and in the project's sandbox (--isolate), stills compared (PSNR, the share
// of pixels that differ visibly) and a two-second export of each timed, with
// the peak memory of the headless Chrome while it runs. Writes result.json
// and prints a table; the understood differences are written beside it in
// docs/safe-projects-roadmap.md.

import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { newProject } from '@tramme/project';
import { packGlb } from '../../apps/editor/src/glb.ts';
import { compareFiles } from '../../packages/cli/src/compare.ts';
import { FFMPEG } from '../../packages/cli/src/media.ts';

const argv = process.argv.slice(2);
const flag = (name: string, fallback: string) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : fallback; };
const out = path.resolve(flag('out', 'out/safe-projects/parity'));
const only = flag('cases', '').split(',').filter(Boolean);
const CLI = path.resolve('packages/cli/src/main.ts');
const W = 640, H = 360, TIMES = [0.4, 1.3];

type Doc = ReturnType<typeof newProject>['doc'];
interface Case { id: string; what: string; build(dir: string, doc: Doc): void }

const base = (name: string) => {
  const { doc } = newProject({ name, width: W, height: H, fps: 24, duration: 2 });
  doc.compositions[doc.root].background = '#20242c';
  return doc;
};
const comp = (doc: Doc) => doc.compositions[doc.root];
const put = (doc: Doc, layers: Record<string, unknown>) => { comp(doc).layers = layers as never; comp(doc).order = Object.keys(layers); };

const CASES: Case[] = [
  {
    id: 'video', what: 'a video file playing, scaled and faded',
    build(dir, doc) {
      fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
      execFileSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=24:d=3', '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', path.join(dir, 'assets', 'clip.webm')]);
      doc.assets.clip = { type: 'video', src: 'assets/clip.webm' };
      put(doc, { v: { type: 'video', transform: { position: [320, 180], scale: { $k: [{ t: 0, v: [1, 1] }, { t: 2, v: [0.8, 0.8] }] }, opacity: 0.9 }, props: { video: 'clip', size: [640, 360] } } });
    },
  },
  {
    id: 'transparency', what: 'a transparent background, layers at partial opacity and blend over each other',
    build(_dir, doc) {
      comp(doc).background = null as never;
      put(doc, {
        a: { type: 'shape.ellipse', transform: { position: [260, 180], opacity: 0.6 }, props: { size: [260, 260], fill: '#ff5a36' } },
        b: { type: 'shape.rect', transform: { position: { $k: [{ t: 0, v: [300, 180] }, { t: 2, v: [400, 180] }] }, opacity: 0.5 }, props: { size: [240, 160], radius: 24, fill: { type: 'linear', from: [-120, 0], to: [120, 0], stops: [[0, '#2e6bff'], [1, '#2e6bff00']] } } },
      });
    },
  },
  {
    id: '3d', what: 'a glTF model and a glossy solid on the WebGL2 service',
    build(dir, doc) {
      fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
      const positions = new Float32Array([-0.7, -0.7, 0, 0.7, -0.7, 0, 0, 0.7, 0]), indices = new Uint16Array([0, 1, 2]);
      const bin = new Uint8Array(positions.byteLength + indices.byteLength);
      bin.set(new Uint8Array(positions.buffer), 0); bin.set(new Uint8Array(indices.buffer), positions.byteLength);
      const gltf = {
        asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
        materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.9, 0.3, 0.2, 1] } }],
        accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [-0.7, -0.7, 0], max: [0.7, 0.7, 0] }, { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' }],
        bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: positions.byteLength }, { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength }],
        buffers: [{ uri: 'tri.bin', byteLength: bin.byteLength }],
      };
      fs.writeFileSync(path.join(dir, 'assets', 'tri.glb'), Buffer.from(packGlb(gltf, { 'tri.bin': bin.buffer })));
      doc.assets.tri = { type: 'model', src: 'assets/tri.glb' };
      put(doc, {
        m: { type: 'model.3d', transform: { position: [200, 180] }, props: { source: 'tri', height: 240, spin: 40 } },
        s: { type: 'solid.3d', transform: { position: [460, 180] }, props: { shape: 'torus', material: 'glossy', height: 240, spin: 30 } },
      });
    },
  },
  {
    id: 'simulation', what: 'particles, a rope, a cloth and a flock stepped from the start',
    build(_dir, doc) {
      put(doc, {
        p: { type: 'particles', transform: { position: [120, 300] }, props: { rate: 60, life: 1.5, speed: 160, spread: 40, gravity: [0, 120], size: 6, color: '#ffd166', seed: 3 } },
        r: { type: 'rope', transform: { position: [260, 40] }, props: {} },
        c: { type: 'cloth', transform: { position: [420, 60] }, props: {} },
        f: { type: 'flock', transform: { position: [320, 180] }, props: { count: 40, seed: 5 } },
      });
    },
  },
  {
    id: 'expressions', what: 'positions, a rotation and a text driven by expressions',
    build(_dir, doc) {
      put(doc, {
        dot: { type: 'shape.ellipse', transform: { position: { $expr: '[320 + 200 * Math.sin(t * 2), 180 + 80 * Math.cos(t * 3)]' } }, props: { size: [60, 60], fill: '#06d6a0' } },
        bar: { type: 'shape.rect', transform: { position: [320, 300], rotation: { $expr: 'smoothstep(0, 2, t) * 90' } }, props: { size: [300, 20], fill: '#ef476f' } },
        label: { type: 'text', transform: { position: [320, 80] }, props: { text: { $expr: '`t = ${t.toFixed(2)} s`' }, size: 40, color: '#ffffff', align: 'center' } },
      });
    },
  },
  {
    id: 'modifiers', what: 'wiggle, spring and a time field on animated properties',
    build(_dir, doc) {
      const k = { $k: [{ t: 0, v: [120, 180] }, { t: 1, v: [520, 180] }] };
      put(doc, Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`m${i}`, {
        type: 'shape.rect',
        transform: { position: { ...k, $k: k.$k.map((x) => ({ t: x.t, v: [x.v[0], 60 + i * 50] })), $mod: [i % 2 ? { type: 'wiggle', freq: 2, amp: 10, seed: i } : { type: 'spring', freq: 3, damping: 0.4 }, { type: 'timeField', mode: 'rank', amount: 0.08 }] } },
        props: { size: [40, 30], fill: '#118ab2' },
      }])));
    },
  },
  {
    id: 'effects', what: 'layer blur, glow, shadow, colour and curves, the composition\'s bloom and grain',
    build(_dir, doc) {
      comp(doc).effects = [{ id: 'b', type: 'look.bloom', props: { amount: 0.6, threshold: 0.6 } }, { id: 'g', type: 'look.grain', props: { amount: 0.3, seed: 2 } }] as never;
      put(doc, {
        a: { type: 'shape.ellipse', transform: { position: [200, 180] }, props: { size: [180, 180], fill: '#ffd166' }, effects: [{ id: 'gl', type: 'fx.glow', props: { color: '#ffd166', radius: 30, strength: 1 } }] },
        b: { type: 'shape.rect', transform: { position: [440, 180] }, props: { size: [200, 140], fill: '#ef476f' }, effects: [{ id: 'sh', type: 'fx.shadow', props: { color: '#000000', blur: 20, offset: [10, 10] } }, { id: 'bl', type: 'fx.blur', props: { radius: { $k: [{ t: 0, v: 0 }, { t: 2, v: 12 }] } } }, { id: 'co', type: 'fx.color', props: { brightness: 0.1, contrast: 0.2 } }] },
      });
    },
  },
  {
    id: 'plugin', what: 'a project plugin\'s node drawing in Canvas 2D, animated',
    build(dir, doc) {
      fs.mkdirSync(path.join(dir, 'plugins'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'plugins', 'star.js'), `export const meta = { name: 'Star', version: '1.0.0', api: 1 };
export const nodes = [{ type: 'star.star', title: 'Star', category: 'Shapes', props: { points: { type: 'number', default: 5 }, radius: { type: 'number', default: 100 }, fill: { type: 'color', default: '#ffd166' } },
  render: { canvas2d(ctx, p) { const n = p.points * 2; ctx.beginPath(); for (let i = 0; i < n; i++) { const r = i % 2 ? p.radius * 0.45 : p.radius, a = (i / n) * Math.PI * 2 - Math.PI / 2; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fillStyle = p.fill; ctx.fill(); } },
  bounds(p) { return { x: -p.radius, y: -p.radius, w: p.radius * 2, h: p.radius * 2 }; } }];
`);
      doc.assets.star = { type: 'module', src: 'plugins/star.js' };
      doc.plugins = ['star'];
      put(doc, { s: { type: 'star.star', transform: { position: [320, 180], rotation: { $k: [{ t: 0, v: 0 }, { t: 2, v: 72 }] } }, props: { points: 6, radius: 120 } } });
    },
  },
];

const cli = (args: string[]) => new Promise<{ code: number | null; out: string; ms: number; peakMB: number }>((resolve) => {
  const started = Date.now(); let text = '', peak = 0;
  const child = spawn(process.execPath, [CLI, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', (d) => { text += d; }); child.stderr.on('data', (d) => { text += d; });
  // the headless Chrome's memory, summed over its processes, every second
  const sample = setInterval(() => {
    try {
      const mb = Number(execFileSync('powershell', ['-NoProfile', '-Command', "(Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | Where-Object { $_.CommandLine -match 'headless' } | Measure-Object WorkingSetSize -Sum).Sum / 1MB"], { encoding: 'utf8' }).trim());
      if (Number.isFinite(mb)) peak = Math.max(peak, mb);
    } catch { /* a sample missed */ }
  }, 1000);
  child.on('close', (code) => { clearInterval(sample); resolve({ code, out: text, ms: Date.now() - started, peakMB: Math.round(peak) }); });
});

fs.mkdirSync(out, { recursive: true });
const results: Record<string, unknown>[] = [];
for (const c of CASES.filter((x) => !only.length || only.includes(x.id))) {
  const dir = path.join(out, c.id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const doc = base(c.id);
  c.build(dir, doc);
  // a project with code goes through its sandbox under --isolate (one without stays on the page): an expression
  // that draws nothing sends every case there, so the two renders are the page's and the sandbox's
  comp(doc).layers.__code = { type: 'shape.rect', transform: { position: [0, 0], opacity: { $expr: '0' } }, props: { size: [2, 2] } } as never;
  comp(doc).order = [...comp(doc).order, '__code'];
  fs.writeFileSync(path.join(dir, 'document.tramme.json'), JSON.stringify(doc, null, 2));
  const row: Record<string, unknown> = { case: c.id, what: c.what };
  for (const mode of ['page', 'sandbox'] as const) {
    const iso = mode === 'sandbox' ? ['--isolate'] : [];
    const s = await cli(['still', dir, '--t', TIMES.join(','), '--out', path.join(out, `${c.id}-${mode}`), ...iso]);
    if (s.code !== 0) row[`${mode}Error`] = s.out.trim().split('\n').slice(-2).join(' ').slice(0, 300);
    const r = await cli(['render', dir, '--format', 'mp4', '--pages', '1', '--out', path.join(out, `${c.id}-${mode}.mp4`), ...iso]);
    const perFrame = r.out.match(/\((\d+) ms\/frame/);
    row[mode] = { exit: r.code, msPerFrame: perFrame ? Number(perFrame[1]) : null, peakMB: r.peakMB, seconds: +(r.ms / 1000).toFixed(1) };
  }
  row.stills = TIMES.map((t) => {
    const name = `${c.id}_${t.toFixed(3)}.png`, a = path.join(out, `${c.id}-page`, name), b = path.join(out, `${c.id}-sandbox`, name);
    if (!fs.existsSync(a) || !fs.existsSync(b)) return { t, missing: true };
    const d = compareFiles(a, b, { threshold: 16, diffOut: path.join(out, `${c.id}-diff-${t}.png`) });
    return { t, psnr: Number.isFinite(d.psnr) ? +d.psnr.toFixed(1) : 'identical', mean: +d.mean.toFixed(3), max: d.max, visible: +(d.over * 100).toFixed(3) };
  });
  results.push(row);
  console.log(JSON.stringify(row));
}
fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify({ at: new Date().toISOString(), machine: process.env.COMPUTERNAME ?? '', results }, null, 2) + '\n');
console.log('\ncase          stills (PSNR dB; % visibly different)     page ms/frame, MB   sandbox ms/frame, MB');
for (const r of results as any[]) {
  const st = r.stills.map((s: any) => (s.missing ? 'missing' : `${s.psnr}; ${s.visible} %`)).join(' | ');
  console.log(`${r.case.padEnd(13)} ${st.padEnd(42)} ${String(r.page.msPerFrame).padStart(6)}, ${String(r.page.peakMB).padStart(5)}   ${String(r.sandbox.msPerFrame).padStart(6)}, ${String(r.sandbox.peakMB).padStart(5)}`);
}
