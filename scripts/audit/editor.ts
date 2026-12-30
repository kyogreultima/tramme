// The tools of the "/" menu run in the real editor, each in a new project, with a picture of what they made.
//   node scripts/audit/editor.ts [--url http://127.0.0.1:8790] [--only title] [--part 0/3] [--media folder] [--out folder] [--lang fr] [--wait 700]
// --wait: how long to let the picture draw before it is taken (ms); a computer without a graphics card needs several seconds.
// It reads the editor in French by default (--lang en for English): what a person reads must be in their language (plan R1).
// The editor must be running (docs of the plan, 0.5). --media: a folder with clip.mp4 and music.wav; without it the tools that need them are left out.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { launch } from '../../packages/cli/src/browser.ts';

const flag = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? undefined : process.argv[i + 1]; };
const lang = flag('lang') ?? 'fr', wait = Number(flag('wait') ?? 700), url = flag('url') ?? 'http://127.0.0.1:8790', only = flag('only'), media = flag('media'), [part, parts] = (flag('part') ?? '0/1').split('/').map(Number);
const out = path.resolve(flag('out') ?? path.join(os.tmpdir(), 'tramme-audit')), sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(out, { recursive: true });

// [tool, its input (an expression: `ids` the layers, `c` the composition), when to look (s), what the project holds]
type Job = [tool: string, input: string, at?: number, holds?: 'layers' | 'film'];
const JOBS: Job[] = [
  ['title', `{ text: 'Une nouvelle façon de travailler ensemble' }`], ['keyword', `{ text: 'gratuit' }`, 0.7], ['lower-third', `{ text: 'Camille Dupont-Lajoie', subtitle: 'Directrice de la création' }`],
  ['progress', '{}', 4], ['end-card', `{ text: 'Merci de votre attention', at: 1 }`, 2], ['kinetic-title', `{ text: 'Le café du matin change tout', style: 'pop' }`], ['quote', `{ text: 'On ne voit bien qu’avec le cœur', author: 'Saint-Exupéry' }`], ['list', `{ items: 'Rapide\\nSimple et lisible\\nGratuit pour toujours', title: 'Pourquoi' }`],
  ['bar-chart', `{ data: 'Janvier: 12,5; Février: 30; Mars: 22', title: 'Ventes' }`], ['stat', `{ value: '1 200 €', label: 'par mois' }`], ['timeline', `{ data: '2019: Naissance; 2022: Croissance; 2026: International' }`],
  ['split-screen', `{ assets: ['photo', 'photo'] }`, 2, 'layers'], ['map-journey', `{ stops: '0.2,0.6; 0.5,0.3; 0.8,0.5', names: 'Paris; Rome; Le Caire' }`], ['logo-reveal', `{ logo: 'photo', name: 'Tramme', style: 'iris' }`, 2, 'layers'],
  ...['wipe', 'circle', 'bars', 'flash'].map((style): Job => ['transition', `{ at: 2, style: '${style}' }`, 2, 'layers']),
  ...['grain', 'paper', 'halftone', 'gradient', 'glow', 'ribbons', 'grid', 'bokeh', 'caustics'].map((kind): Job => ['surface', `{ kind: '${kind}' }`, 2, 'layers']),
  ['terrain', '{}'], ['keys', `{ label: 'TRAMME' }`], ['riffle', '{}'], ['pointer', '{ show: true }'], ['push-in', '{ layer: ids[0], at: 0.5 }', 1.8, 'layers'],
  ['pin', '{ layer: ids[0], corners: [[300,120],[1000,60],[1050,640],[260,560]] }', 2, 'layers'], ['kit', `{ kit: 'neon' }`, 2, 'layers'], ['grade-look', `{ look: 'look-teal-orange', layer: 'pic' }`, 2, 'layers'],
  ['define_component', `{ name: 'Carte', layers: ids.slice(0, 2) }`, 2, 'layers'], ['events', `{ events: '1 Essence cash -18; 2.5 Repas cash -7.5', totals: 'Cash: 50' }`], ['check', '{}', 2, 'layers'],
  ['insert_clip', `{ asset: 'photo', at: 2 }`, 3, 'layers'], ['typeface-use', `{ family: 'Playfair Display', role: 'display' }`, 2, 'layers'],
  ['silences', `{ video: 'clip' }`, 2, 'film'], ['stabilize', '{}', 2, 'film'], ['beats', `{ asset: 'music' }`, 2, 'film'], ['add_adjustment', '{ at: 1, length: 2 }', 2, 'film'],
];
const jobs = JOBS.filter((j) => (!only || j[0].includes(only)) && (j[3] !== 'film' || media)).filter((_, i) => i % parts === part);

const files: [id: string, name: string, type: string, mime: string, body: Buffer][] = [['photo', 'photo.jpg', 'image', 'image/jpeg', await sharp({ create: { width: 1200, height: 800, channels: 3, background: '#B4552D' } }).composite([{ input: Buffer.from('<svg width="1200" height="800"><circle cx="420" cy="380" r="260" fill="#F2B54D"/><rect x="700" y="200" width="380" height="460" fill="#1B3A5C"/></svg>') }]).jpeg().toBuffer()]];
if (media) files.push(['clip', 'clip.mp4', 'video', 'video/mp4', fs.readFileSync(path.join(media, 'clip.mp4'))], ['music', 'music.wav', 'audio', 'audio/wav', fs.readFileSync(path.join(media, 'music.wav'))]);

const { browser, page } = await launch({ quiet: true });
await page.setViewport({ width: 1600, height: 1000, deviceScaleFactor: 1 });
// the guided tours stay closed: they open over the picture (KEY in apps/editor/src/tours/engine.ts)
await page.evaluateOnNewDocument((language) => {
  try {
    localStorage.setItem('tramme.tours', JSON.stringify({ seen: {}, auto: false }));
    localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), language }));
  } catch { /* not a page of the editor */ }
}, lang);
// the words of the computer it runs on (no graphics card here), said once above the sheet and not as a fault of each tool
const MESSAGES = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, `../../apps/editor/src/i18n/${lang}.json`), 'utf8'));
const MACHINE = [MESSAGES.editor.softwareGpu as string];
const machine = new Set<string>();
const thrown: string[] = [];
page.on('pageerror', (e) => thrown.push(String((e as Error).message).slice(0, 160)));
/** a tool run as the menu does: its proposal is accepted */
const run = (tool: string, input: string) => page.evaluate(async (tool, input) => {
  const e = (window as any).__tramme, c = structuredClone(e.S.doc.value.compositions[e.S.compId.value]), said: string[] = [];
  let last: any;
  const all = (async () => { for await (const x of e.runTool(tool, new Function('c', 'ids', `return (${input})`)(c, [...c.order]))) { if (x.type === 'proposal') last = x; said.push(`${x.type}: ${String(x.message ?? x.text ?? x.summary ?? '').replace(/\s+/g, ' ').slice(0, 160)}`); } })();
  try { await Promise.race([all, new Promise((_, no) => setTimeout(() => no(new Error('no end after 25 s')), 25_000))]); if (last) e.commit(last.label, last.ops); e.S.proposal.value = null; } catch (x) { said.push(`FAILED ${(x as Error).message}`); }
  return said;
}, tool, input);

const tiles: any[] = [], cols = 4, tw = 440, th = 248;
let failed = 0;
for (const [k, [tool, input, at = 2, holds]] of jobs.entries()) {
  thrown.length = 0;
  const post = await fetch(`${url}/api/projects`, { method: 'POST', headers: { 'content-type': 'application/json', origin: url }, body: JSON.stringify({ name: tool, width: 1280, height: 720, fps: 30, duration: 8 }) });
  const { id } = await post.json() as { id: string };
  if (holds) for (const [, name, , mime, body] of files) await fetch(`${url}/api/projects/${id}/files/assets/${name}`, { method: 'PUT', headers: { 'content-type': mime, origin: url }, body: new Uint8Array(body) });
  // a busy development server may let a first request wait: asked again once
  const open = async () => { await page.goto(`${url}/p/${id}`, { waitUntil: 'domcontentloaded', timeout: 20_000 }); await page.waitForFunction(() => (window as any).__tramme?.S.doc.value && document.querySelector('canvas'), { timeout: 20_000 }); };
  try { await open(); } catch { await open(); }
  await sleep(500);
  for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await sleep(50); }
  if (holds) await page.evaluate((list) => {
    const e = (window as any).__tramme, at = `/compositions/${e.S.compId.value}`, layer = (id: string, value: any) => [{ op: 'add', path: `${at}/layers/${id}`, value }, { op: 'add', path: `${at}/order/-`, value: id }];
    e.commit('assets', list.map(([id, name, type]) => ({ op: 'add', path: `/assets/${id}`, value: { type, src: `assets/${name}`, name } })));
    e.commit('layers', [...layer('pic', { type: 'image', transform: { position: [640, 360] }, props: { image: 'photo', size: [900, 600] } }), ...layer('word', { type: 'text', transform: { position: [640, 380] }, props: { text: 'Bonjour', size: 90, align: 'center' } })]);
  }, files.map(([id, name, type]) => [id, name, type]));
  if (holds === 'film') await run('insert_clip', `{ asset: 'clip', at: 0 }`);
  const said = await run(tool, input);
  await page.evaluate((t) => { const e = (window as any).__tramme; e.select([]); e.setTime(t); }, at);
  await sleep(wait);
  const error = await page.evaluate(() => { const S = (window as any).__tramme.S; return [S.renderError.value, ...S.toasts.value.filter((x: any) => x.kind === 'error').map((x: any) => x.text)].filter(Boolean).join(' / '); });
  const told = error.split(' / ').filter((x) => { if (MACHINE.includes(x)) { machine.add(x); return false; } return true; }).join(' / ');
  const bad = [...said.filter((x) => /^(FAILED|error)/.test(x)), told, ...thrown].filter(Boolean);
  if (bad.length) { failed++; console.log(`${tool} ${input}\n   ${bad.join('\n   ')}`); }
  const clip = await page.evaluate(() => { const b = [...document.querySelectorAll('canvas')].map((x) => x.getBoundingClientRect()).sort((p, q) => q.width * q.height - p.width * p.height)[0]; return { x: Math.max(0, b.x), y: Math.max(0, b.y), width: b.width, height: b.height }; });
  const left = (k % cols) * (tw + 4), top = Math.floor(k / cols) * (th + 24);
  tiles.push({ input: await sharp(await page.screenshot({ clip, type: 'png' })).resize(tw, th, { fit: 'fill' }).png().toBuffer(), left, top }, { input: Buffer.from(`<svg width="${tw}" height="20"><text x="4" y="14" font-size="12" fill="${bad.length ? '#ff7a6b' : '#fff'}" font-family="sans-serif">${`${tool} ${input}`.replace(/[<&]/g, ' ').slice(0, 70)}</text></svg>`), left, top: top + th });
  await fetch(`${url}/api/projects/${id}`, { method: 'DELETE', headers: { origin: url } }).catch(() => {});
}
const file = path.join(out, `tools-${part}.jpg`);
if (tiles.length) await sharp({ create: { width: cols * (tw + 4), height: Math.ceil(jobs.length / cols) * (th + 24), channels: 3, background: '#333' } }).composite(tiles).jpeg({ quality: 86 }).toFile(file);
for (const x of machine) console.log(`this computer: ${x}`);
console.log(`${jobs.length} tools, ${failed} to look at, ${file}`);
await browser.close();
process.exit(failed ? 1 : 0);
