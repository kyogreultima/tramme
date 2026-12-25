// What the audit scripts and the reference pictures draw: every layer, effect and preset of the
// editor and its packs as a document of its own, and the page that draws them (page.ts).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { builtinRegistry } from '../../packages/nodes/src/index.ts';
import { presetLayerOf } from '../../packages/core/src/index.ts';
import { launch } from '../../packages/cli/src/browser.ts';
import { Server } from '../../packages/cli/src/server.ts';
import { EDITOR_PRESETS } from '../../apps/editor/src/presets.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');

// ── the units ────────────────────────────────────────────────
export type Unit = { kind: 'node' | 'effect' | 'preset'; name: string; def: any; pack?: string; mod?: any };
const reg: any = builtinRegistry();
export const units: Unit[] = [];
const take = (m: any, pack?: string) => {
  for (const def of m.nodes ?? []) units.push({ kind: 'node', name: def.type, def, pack });
  for (const def of m.effects ?? []) units.push({ kind: 'effect', name: def.type, def, pack });
  for (const def of m.presets ?? []) units.push({ kind: 'preset', name: def.name, def, pack, mod: pack ? m : undefined });
};
take({ nodes: reg.listNodes(), effects: reg.listEffects(), presets: EDITOR_PRESETS });
for (const f of fs.readdirSync(path.join(ROOT, 'plugins')).filter((x) => x.endsWith('.js')).sort()) take(await import(pathToFileURL(path.join(ROOT, 'plugins', f)).href), f);
export const finishing = new Set(units.filter((u) => u.kind === 'effect' && u.def.stage === 'finish').map((u) => u.name));
/** what cannot draw on its own: a file to give, a code to write */
export const NEEDS = new Set(['model.3d', 'webscene', 'shader']);
/** the kinds of transition the engine draws (fx.transition) */
export const TRANSITIONS: string[] = reg.listEffects().find((d: any) => d.type === 'fx.transition')?.props.kind.options ?? [];

// ── one unit in a document: a new project's colours, its accent under effects ──
export const W = 960, H = 540, BG = '#0E0F12';
const colour = (value: string) => ({ type: 'color', value });
const TOKENS = { background: colour(BG), text: colour('#F4F5F7'), accent: colour('#2EC4B6') };
// the picture effects are tried on: a photo short of the frame's edges (a shadow, a glow show around it), a disc and a word
/** the box the picture fills, where a corner pin's corners go (plan H1) */
export const SUBJECT = { x: 60, y: 45, w: W - 120, h: H - 90 };
const under = {
  photo: { type: 'shape.rect', transform: { position: [W / 2, H / 2] }, props: { size: [SUBJECT.w, SUBJECT.h], fill: { type: 'linear', from: [-W / 2, -H / 2], to: [W / 2, H / 2], stops: [[0, '#1B3A5C'], [0.5, '#C98B5A'], [1, '#2A6E4F']] } } },
  disc: { type: 'shape.ellipse', transform: { position: [300, 260] }, props: { size: [260, 260], fill: '#E5402A' } },
  word: { type: 'text', transform: { position: [600, 320] }, props: { text: 'Tramme', size: 120, color: '#FFFFFF', align: 'center' } },
};
/** a small LUT that warms the picture: what the LUT effect is shown with */
const WARM_LUT = `data:text/plain,${encodeURIComponent(['LUT_3D_SIZE 2', ...[0, 1].flatMap((b) => [0, 1].flatMap((g) => [0, 1].map((r) => `${Math.min(1, r * 1.0 + 0.08).toFixed(3)} ${(g * 0.95).toFixed(3)} ${(b * 0.8).toFixed(3)}`)))].join('\n'))}`;
/** what an effect cannot do without, given from the picture: the disc as a matte, the photo as depth, the warm LUT */
const SAMPLES: Record<string, Record<string, unknown>> = { 'fx.matte': { source: 'disc' }, 'fx.parallax': { source: 'photo', pan: [60, 0] }, 'fx.lut': { lut: 'warm' }, 'fx.glitch': { rate: 4, length: 0.5 }, 'fx.datamosh': { motion: [60, 0] }, 'fx.liquify': { points: [[0.5, 0.5], [0.62, 0.42]] }, 'fx.lightSweep': { delay: 1.1 }, 'fx.posterizeTime': { fps: 4 }, 'fx.keyDifference': { source: 'disc' }, 'fx.colorKeyMulti': { color1: '#E5402A' }, 'fx.depthMask': { source: 'photo' }, 'fx.timeDisplace': { source: 'disc' }, 'fx.mesh': { cols: 2, rows: 2, points: [[0, 0], [0.5, 0], [1, 0], [0, 0.5], [0.62, 0.42], [1, 0.5], [0, 1], [0.5, 1], [1, 1]] } };
/** effects that read the layer at other moments: they show only on a picture that moves, so theirs crosses the frame */
const MOVING = new Set(['fx.echo', 'fx.trail', 'fx.posterizeTime', 'fx.freeze', 'fx.timeDisplace', 'fx.slitScan']);
// (fx.glitch comes in bursts: one that never stops shows it on a still; a datamosh drags along the movement the editor measures; a liquify and a mesh wait for points pushed by hand; a light sweep passes at its time)
/** when a unit is drawn: at 1.6 s, an entrance in the middle of its way */
export const timeOf = (u: Unit) => (u.name === 'fx.reveal' ? 0.3 : 1.6);
export function docOf(u: Unit, props: Record<string, unknown> = {}) {
  // a preset's layer as the editor adds it: centred, its shares of the composition in pixels (plan C19)
  const presetReg = () => (u.mod ? builtinRegistry().use(u.mod, u.pack!) : reg);
  const layer: any = u.kind === 'node' ? { type: u.name, ...(u.def.container ? { children: [] } : {}), props } : u.def.layer && presetLayerOf(u.def, { width: W, height: H }, presetReg());
  if (layer) layer.transform = { position: [W / 2, H / 2], ...layer.transform };
  // an effect as the menu adds it: with what it sets then (`added`, `addedAt` on the picture's box), and what it
  // cannot do without given from the picture (plan H1)
  const added = u.kind === 'effect' ? { ...structuredClone(u.def.added ?? {}), ...(u.def.addedAt?.(SUBJECT) ?? {}), ...(SAMPLES[u.name] ?? {}) } : {};
  const list = (u.kind === 'effect' ? [{ type: u.name, props: { ...added, ...props } }] : u.def.effects ?? []).map((e: any, i: number) => ({ id: `e${i}`, ...e }));
  const finish = list.filter((e: any) => finishing.has(e.type)), own = list.filter((e: any) => !finishing.has(e.type));
  // the picture on a grey table, so that what falls outside it (a shadow) shows
  const table = { type: 'shape.rect', transform: { position: [W / 2, H / 2] }, props: { size: [W, H], fill: '#5A606A' } };
  const layers = layer ? { a: layer } : { table, ...under, g: { type: 'group', children: Object.keys(under), ...(own.length ? { effects: own } : {}), ...(MOVING.has(u.name) ? { transform: { position: { $k: [{ t: 0, v: [-80, 0] }, { t: 3, v: [80, 0] }] } } } : {}) } };
  return {
    schema: 'tramme/1', meta: { title: u.name }, tokens: TOKENS, root: 'main',
    assets: { ...(u.pack ? { pack: { type: 'module', src: `plugins/${u.pack}` } } : {}), ...(u.name === 'fx.lut' ? { warm: { type: 'lut', name: 'Warm', src: WARM_LUT } } : {}) }, ...(u.pack ? { plugins: ['pack'] } : {}),
    compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 4, background: BG, ...(finish.length ? { effects: finish } : {}), layers, order: layer ? ['a'] : ['table', 'g'] } },
  };
}

/** a transition between two shots, as the timeline lays it: the first shot to 2 s, the second from 1 s, the transition on it */
export function transitionDoc(kind: string) {
  const shot = (fill: string, word: string) => ({ ...structuredClone(under), word: { ...under.word, props: { ...under.word.props, text: word } }, photo: { ...under.photo, props: { ...under.photo.props, size: [W, H], fill } } });
  const a = shot('#1B3A5C', 'One'), b = shot('#C98B5A', 'Two');
  const layers: Record<string, any> = { m: { type: 'shape.rect', visible: false, transform: { position: [W / 2, H / 2] }, props: { size: [W, H], fill: { type: 'linear', from: [-W / 2, 0], to: [W / 2, 0], stops: [[0, '#000000'], [1, '#FFFFFF']] } } } };
  for (const [k, l] of Object.entries(a)) layers[`a${k}`] = l;
  for (const [k, l] of Object.entries(b)) layers[`b${k}`] = l;
  layers.a = { type: 'group', in: 0, out: 2, children: Object.keys(a).map((k) => `a${k}`) };
  layers.b = { type: 'group', in: 1, out: 3, children: Object.keys(b).map((k) => `b${k}`), effects: [{ id: 'tr', type: 'fx.transition', props: { from: 'a', kind, duration: 1, color: '#FFFFFF', map: 'm' } }] };
  return {
    schema: 'tramme/1', meta: { title: kind }, tokens: TOKENS, assets: {}, root: 'main',
    compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 3, background: BG, motionBlur: { samples: 1, shutter: 0 }, order: ['m', 'a', 'b'], layers } },
  };
}

// ── the page ─────────────────────────────────────────────────
export interface AuditPage {
  /** the folder served as /project/: a document's own files (a test's plugin) go there */
  dir: string;
  /** a function of the page (page.ts), with a time limit */
  call(name: string, ...a: unknown[]): Promise<any>;
  /** a picture the page gave, as RGB pixels at the size asked */
  pixels(url: string, w?: number, h?: number): Promise<Buffer>;
  close(): Promise<void>;
}

/** the audit page in Chrome; the packs under /project/plugins/ (and /plugins/, as the editor serves them), the examples under /examples/ */
export async function openAuditPage(): Promise<AuditPage> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tramme-audit-'));
  const server = new Server({ dir, mounts: [['/project/plugins/', path.join(ROOT, 'plugins')], ['/plugins/', path.join(ROOT, 'plugins')], ['/examples/', path.join(ROOT, 'examples')], ['/project/', dir]] });
  await server.bundle('audit', path.join(ROOT, 'scripts/audit/page.ts'));
  server.use((_q, res, url) => { if (url.pathname !== '/audit') return false; res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><body><script type="module" src="/__tramme/audit/page.js"></script>'); return true; });
  await server.start();
  const { browser, page } = await launch();
  await page.goto(`http://127.0.0.1:${server.port}/audit`);
  await page.waitForFunction('window.AUDIT');
  return {
    dir,
    call: (name, ...a) => Promise.race([page.evaluate((n, a) => (window as any).AUDIT[n](...a), name, a), new Promise((_, no) => setTimeout(() => no(new Error('no answer in 60 s')), 60_000))]),
    pixels: async (url, w = W, h = H) => sharp(Buffer.from(url.split(',')[1], 'base64')).removeAlpha().resize(w, h, { fit: 'fill' }).raw().toBuffer(),
    close: async () => { await browser.close(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); },
  };
}

/** an error, short enough for a line */
/** how far two pictures of the same size are: the mean gap, the share of gaps over 40 levels (%), the worst */
export const gap = (a: Buffer, b: Buffer) => { let sum = 0, big = 0, worst = 0; for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); sum += d; if (d > 40) big++; if (d > worst) worst = d; } return { mean: sum / a.length, big: (100 * big) / a.length, worst }; };

export const said = (e: unknown) => (e as Error).message.split('\n').slice(0, 2).join(' ').replace(/https?:\S+/g, '').slice(0, 200);
