// tramme: command line.
//   tramme validate <doc>
//   tramme check    <doc> [--comp id] [--isolate]                      the picture checks, issues folded by cause
//   tramme still    <doc> --t 0.5,1.2 [--out dir] [--samples n] [--comp id]
//   tramme cloud-export <folder|doc|project.tramme> [--app url] [--token tr_…] [--out film.mp4] [--comp id] [--master] [--fast] [--format mp4|webm|mov|gif|png]
//                   [--quality light|normal|high|max] [--size 720p|50%] [--fps n] [--from s] [--to s] [--transparent]   rendered in the cloud of an account (cloud-export.ts)
//   tramme render   <doc> [--format mp4|mov|webm|gif|png] [--out file] [--samples n] [--from s] [--to s] [--crf n] [--mute] [--comp id] [--pages n] [--depth 8|10] [--hdr pq|hlg] [--master] [--fast]
//                   [--data clients.csv [--name {project}-{n}]]   a film per row of a table (CSV, TSV, XLSX, ODS, JSON) into the --out folder, named from the pattern and the row's columns (plan P8.4) [--isolate] [--quality light|normal|high|max] [--size 720p|50%] [--fps n] [--alpha prores|hevc] [--transparent] [--zip file]
//                   --hdr: an HDR signal at 10 bits (mp4, mov, webm), the film's white at the reference white of HDR (203 cd/m²)
//                   --master: the encoder's slow settings, the best picture for its size (default: fast, for the web)
//                   --quality light|normal|high|max: a bitrate, named as in the editor (4, 8, 14, 26 Mb/s in 1080p30); the weight expected is printed
//                   --size 720p|1080p|4k|50%: the film's size (its short side, or a percentage); --fps n: its rate. The document is not changed
//                   --alpha hevc (with --format mov, on a Mac): HEVC with transparency for Safari, in place of ProRes 4444
//                   --transparent: the composition's background left out (webm, mov, gif, png); --zip file: PNG pictures as one zip
//                   --fast: the fast render profile, one picture a frame blurred along each layer's move (default: the composition's sub-frames, as the editor's export)
//                   --isolate: a project with code drawn in its sandbox, not on the render page (slower)
//   tramme export   <doc> --format lottie|svg|wav [--t s] [--comp id] [--out file] [--outline-text] [--animated]
//   tramme premiere <doc> [--out folder] [--comp id] [--zip file]       a Premiere Pro timeline: XML, the footage and sounds, the drawings as ProRes clips with alpha, SRT (premiere.ts)
//   tramme import   <animation.json> [--out folder]                     Lottie to a Tramme project folder
//   tramme pack     <folder> [--out project.tramme]                    a project folder as a .tramme archive (checked)
//   tramme unpack   <project.tramme> [--out folder]                    a .tramme archive as a project folder (checked)
//   tramme nodes    [<doc>]                                            the node and effect vocabulary (plugins included)
//   tramme bench    <editor url> [--layer id] [--t s]                  how the editor holds up: playback, drag, hover
//   tramme load     [case...] [--frames n] [--out folder] [--json file] [--before file]   the load cases of bench/load: where a frame's time goes
//   tramme check-export <doc> --format lottie|svg --t 0.5,1.5 [--out dir] [--min dB] [--outline-text] [--animated]   an export played back (lottie-web, Chrome) vs Tramme
//   tramme check-media <file> [--width n --height n --fps n --frames n --duration s] [--json] [--timeout ms]
//   tramme compare  <ref> <test> [--diff dir] [--threshold 16]     files, or folders paired by time
//   tramme schema   [--out schema/tramme-1.schema.json]
//   tramme mcp      [<folder>]                                         an MCP server on stdin/stdout for other agents: open, read, change, check, render a project (docs/mcp.md)
//   tramme agent    [--origin https://app.example] [--port 4317] [--renew]   the local companion of the editor's assistant (Claude Code, Codex or the Antigravity CLI of this computer), packages/companion
// <doc> is a project folder (its document.tramme.json) or a document file.

import fs from 'node:fs';
import path from 'node:path';
import { audioBitrate, docForRow, rowLabel, tableRows, cloudFile, readCloudSettings, estimateBytes, fromLaterVersion, type CloudSettings, EXPORT_LEVELS, exportSizeOf, isExportLevel, isolateExpressions, keepsTransparency, transparentDoc, upgradeDoc, documentJsonSchema, stringifyDoc, validate, videoBitrate, type ExportLevel, type TrammeDoc } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { fromLottie } from '@tramme/interop';
import { isolateProjects, launch, openDoc } from './browser.ts';
import { compareFiles } from './compare.ts';
import { formatParts } from '@tramme/render/src/timing.ts';
import { defaultPages, renderAudio, renderVideo, vectorOnPage } from './jobs.ts';
import { VIDEO_FORMATS, type AlphaCodec, type VideoFormat } from './media.ts';
import { docRegistry, filesRegistry } from './plugins.ts';
import { plainError } from './plain-error.ts';
import { readConfig, resolveMountedPath, Server } from './server.ts';
import { checkProject, readTableFile, containsExpression, DOCUMENT, isChatPath, MANIFEST, newProject, packProject, unpackProject, LEGACIES, migrateProject } from '@tramme/project';
import { lintSceneFiles, MAX_SCENE_SOURCE } from '@tramme/project/src/scene-lint.ts';
import { engineCapture, prepareWebScenes } from './webscene.ts';
import { fileDate, fileNames } from '../../../apps/editor/src/export-batch.ts';

// This native process never runs a project's expression: it converts, checks and renders through the browser sandbox.
isolateExpressions();

const [cmd, ...rest] = process.argv.slice(2);
const pos: string[] = [];
const flags: Record<string, string | true> = {};
for (let i = 0; i < rest.length; i++) {
  const a = rest[i];
  if (!a.startsWith('--')) { pos.push(a); continue; }
  const v = rest[i + 1];
  flags[a.slice(2)] = v === undefined || v.startsWith('--') ? true : (i++, v);
}
// a project folder stands for its document
const asDoc = (p?: string) => {
  if (!p || !fs.existsSync(p) || !fs.statSync(p).isDirectory()) return p;
  // a folder of a former name (document.trame.json, document.emotion.json) is read as well
  return [DOCUMENT, ...LEGACIES.map((l) => l.document)].map((d) => path.join(p, d)).find((f) => fs.existsSync(f)) ?? p;
};
if (!['compare', 'import', 'pack', 'unpack', 'bench', 'load', 'agent', 'mcp', 'check-media', 'cloud-export'].includes(cmd)) pos[0] = asDoc(pos[0])!;
const num = (k: string) => (flags[k] === undefined ? undefined : Number(flags[k]));
const str = (k: string) => (typeof flags[k] === 'string' ? (flags[k] as string) : undefined);
/** --hdr: pq or hlg, nothing else */
const hdrOf = (v: string | undefined): 'pq' | 'hlg' | undefined => {
  if (v === undefined) return undefined;
  if (v !== 'pq' && v !== 'hlg') throw new Error(`--hdr takes pq or hlg, not ${v}`);
  return v;
};
/** --quality: a quality as the editor names it (light, normal, high, max) */
const levelOf = (v: string | undefined): ExportLevel | undefined => {
  if (v === undefined) return undefined;
  if (!isExportLevel(v)) throw new Error(`--quality takes ${EXPORT_LEVELS.join(', ')}, not ${v}`);
  return v;
};
/** --alpha: what carries a mov's transparency, ProRes 4444 or HEVC with alpha (a Mac's encoder, plan D9) */
const alphaOf = (v: string | undefined): AlphaCodec | undefined => {
  if (v === undefined) return undefined;
  if (v !== 'prores' && v !== 'hevc') throw new Error(`--alpha takes prores or hevc, not ${v}`);
  return v;
};
// a project's code runs on the render page unless asked otherwise (browser.ts)
isolateProjects(!!flags.isolate);

function readDoc(file: string): TrammeDoc {
  if (!file || !fs.existsSync(file)) throw new Error(`document not found: ${file ?? '(none)'}`);
  return upgradeDoc(JSON.parse(fs.readFileSync(file, 'utf8')));
}

const stem = (file: string) => ([DOCUMENT, ...LEGACIES.map((l) => l.document)].includes(path.basename(file)) ? path.basename(path.dirname(path.resolve(file))) : path.basename(file).replace(/(\.tramme|\.emotion)?\.json$/, ''));

/** a running server + headless Chrome on one document */
/** the flags of a render that the online render takes (plan D20); one it does not take, an error that names it */
function cloudSettingsOf(): CloudSettings {
  const refused = ['samples', 'crf', 'pages', 'depth', 'hdr', 'alpha', 'mute', 'isolate'].filter((k) => flags[k] !== undefined);
  if (refused.length) throw new Error(`the online render does not take ${refused.map((k) => `--${k}`).join(', ')}: render here with tramme render for those`);
  const asked = { format: str('format') ?? 'mp4', level: str('quality'), size: str('size'), fps: num('fps'), from: num('from'), to: num('to'), transparent: !!flags.transparent };
  const s = readCloudSettings(asked);
  const bad = (Object.keys(asked) as (keyof typeof asked)[]).filter((k) => asked[k] !== undefined && asked[k] !== false && s[k] === undefined);
  if (bad.length) throw new Error(`the online render cannot use ${bad.map((k) => `--${k === 'level' ? 'quality' : k} ${asked[k]}`).join(', ')}${bad.includes('transparent') ? ' (a transparent background goes with webm, mov, gif or png)' : ''}`);
  return s;
}

async function session(docFile: string, served?: TrammeDoc) {
  const server = new Server(readConfig(path.resolve(docFile)));
  const docUrl = '/project/' + encodeURIComponent(path.basename(docFile));
  // a document other than the file's (its background left out, --transparent): served in its place, the file left as it is
  if (served) server.use((_req, res, url) => {
    if (url.pathname !== docUrl) return false;
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(served));
    return true;
  });
  const port = await server.start();
  const { browser, page } = await launch({ quiet: !flags.verbose });
  const info = await openDoc(page, port, docUrl, str('comp'));
  return { server, browser, page, info, docUrl, close: async () => { await browser.close(); server.close(); } };
}

/** the document's vocabulary, its plugins loaded from its folder and mounts */
function registryOf(file: string, doc: TrammeDoc) {
  const cfg = readConfig(path.resolve(file));
  const resolve = (u: string) => resolveMountedPath(cfg, u);
  return { registry: docRegistry(doc, cfg.dir, resolve), resolve, dir: cfg.dir };
}

async function cmdValidate(file: string) {
  const doc = readDoc(file);
  const later = fromLaterVersion(doc);
  if (later.length) throw new Error(`${file}: saved by a newer version of Tramme, which this one cannot fully read (${later.slice(0, 5).join(', ')}${later.length > 5 ? ', …' : ''}); update Tramme`);
  const issues = validate(doc, await registryOf(file, doc).registry);
  if (!issues.length) { console.log(`${file} : valide`); return; }
  for (const i of issues) console.log(`  ${i.path || '/'} : ${i.message}`);
  throw new Error(`${issues.length} issue(s)`);
}

async function cmdCheck(file: string) {
  const doc = readDoc(file);
  const project = registryOf(file, doc);
  if (containsExpression(doc)) {
    // the expressions are the project's code: read on the render page, where a render runs them too, never in this process
    if (flags.isolate) throw new Error('the picture checks of a project with expressions run on the render page, which --isolate keeps its code off');
    const s = await session(file);
    try { console.log(await s.page.evaluate((compId) => (window as any).TRAMME.check(compId), str('comp') ?? null)); } finally { await s.close(); }
  } else {
    const { checkReport } = await import('./check.ts');
    // the project's JSON assets (its analyses), read from its folder as the checks ask for them
    const data = (id: string) => {
      const a = doc.assets[id];
      if (a?.type !== 'json' || !a.src) return undefined;
      try { return JSON.parse(fs.readFileSync(path.resolve(project.dir, a.src), 'utf8')); } catch { return undefined; }
    };
    console.log(await checkReport(doc, await project.registry, str('comp'), data));
  }
  const issues = lintSceneFiles(readSceneScripts(project.dir));
  for (const issue of issues) console.log(`  ${issue.path}:${issue.line} : ${issue.message}`);
  if (issues.length) throw new Error(`${issues.length} scene issue(s)`);
}

async function cmdStill(file: string) {
  const times = String(flags.t ?? '0').split(',').map(Number);
  const outDir = path.resolve(str('out') ?? path.join('out', stem(file)));
  fs.mkdirSync(outDir, { recursive: true });
  // web scenes are captured to pictures first, as for a render (and reused by the next one)
  const scenes = await prepareWebScenes(file, readDoc(file), engineCapture, await registryOf(file, readDoc(file)).registry);
  if (scenes.captured || scenes.reused) console.log(`  web scenes: ${scenes.captured} captured, ${scenes.reused} reused from renders/webscene`);
  const s = await session(scenes.file).catch((error) => { scenes.cleanup(); throw error; });
  try {
    for (const t0 of times) {
      const t = Math.min(t0, s.info.duration - 1 / s.info.fps);
      const url: string = await s.page.evaluate((a) => (window as any).TRAMME.still(a.t, a.opts), { t, opts: { samples: num('samples') } });
      const f = path.join(outDir, `${stem(file)}_${t.toFixed(3)}.png`);
      fs.writeFileSync(f, Buffer.from(url.split(',')[1], 'base64'));
      console.log('wrote', path.relative(process.cwd(), f));
    }
  } finally { await s.close(); scenes.cleanup(); }
}

async function cmdRender(file: string) {
  const doc = readDoc(file);
  // web scenes are captured to pictures first (and only again when their folder changed)
  const scenes = await prepareWebScenes(file, doc, engineCapture, await registryOf(file, doc).registry);
  if (scenes.captured || scenes.reused) console.log(`  web scenes: ${scenes.captured} captured, ${scenes.reused} reused from renders/webscene`);
  const format = (str('format') ?? 'mp4') as VideoFormat;
  if (!VIDEO_FORMATS.includes(format)) { scenes.cleanup(); throw new Error(`unknown video format: ${format} (${VIDEO_FORMATS.join(', ')})`); }
  // --transparent (plan D20): the composition's background left out, in a format that keeps it
  if (flags.transparent && !keepsTransparency(format)) { scenes.cleanup(); throw new Error('--transparent goes with --format webm, mov, gif or png: an MP4 has no transparency'); }
  const served = flags.transparent ? transparentDoc(readDoc(scenes.file), str('comp') ?? doc.root) : undefined;
  // --data clients.csv (plan P8.4): a film per row of the table, each the document as its row makes it
  if (str('data')) { try { await renderRows(file, served ?? readDoc(scenes.file), scenes.file, format); } finally { scenes.cleanup(); } return; }
  const s = await session(scenes.file, served).catch((error) => { scenes.cleanup(); throw error; });
  try {
    const out = path.resolve(str('out') ?? path.join('out', format === 'png' ? `${stem(file)}_png` : `${stem(file)}.${format}`));
    // pages rendering segments at once: as many as the machine takes, unless --pages says otherwise (1: one after the other)
    const pages = num('pages') ?? defaultPages(s.info.width, s.info.height);
    const level = levelOf(str('quality')), sized = str('size') ? exportSizeOf(s.info.width, s.info.height, str('size')!) : null, fps = num('fps') ?? s.info.fps;
    const width = sized?.width ?? s.info.width, height = sized?.height ?? s.info.height;
    console.log(`rendering ${stem(file)} (${format}): ${width}x${height} at ${fps} fps${level ? `, ${level} quality` : ''}${pages > 1 ? `, up to ${pages} pages at once` : ''}`);
    const r = await renderVideo(s.server, s.page, {
      docUrl: s.docUrl, doc, compId: str('comp'), format, samples: num('samples'), from: num('from'), to: num('to'), crf: num('crf'), quality: flags.master ? 'master' : 'fast', ...(flags.fast ? { profile: 'fast' as const } : {}), mute: !!flags.mute, out, pages, depth: num('depth') === 10 || str('hdr') ? 10 : 8, hdr: hdrOf(str('hdr')),
      size: str('size'), fps: num('fps'), level: levelOf(str('quality')), alphaCodec: alphaOf(str('alpha')),
    });
    console.log(`${r.frames} frames in ${r.seconds.toFixed(1)} s (${r.msPerFrame.toFixed(0)} ms/frame${'pages' in r ? `, ${r.pages} pages` : ''})${r.audio ? ', with sound' : ''} -> ${path.relative(process.cwd(), out)}`);
    console.log(`  per frame: ${formatParts(r.parts)}`);
    // the weight a quality was to make, beside the file's (plan D3)
    if (level && (format === 'mp4' || format === 'webm') && fs.existsSync(out)) {
      const seconds = r.frames / fps, estimate = estimateBytes(seconds, videoBitrate(level, width, height, fps, format === 'webm' ? 'vp9' : 'avc'), r.audio ? audioBitrate(level, format === 'webm' ? 'opus' : 'aac') : 0);
      console.log(`  weight: ${(fs.statSync(out).size / 1e6).toFixed(1)} MB (about ${(estimate / 1e6).toFixed(1)} MB expected at ${level})`);
    }
    // PNG pictures as one zip (the online render hands back one file)
    if (format === 'png' && str('zip')) { const { zipFolder } = await import('./premiere.ts'); zipFolder(out, path.resolve(str('zip')!)); console.log(`  -> ${str('zip')}`); }
    console.log(r.verification ? '  Delivery checked: decoded dimensions, cadence, frame count and duration match the render.' : '  Delivery check skipped: GIF and PNG sequences use different timing rules.');
  } finally { await s.close(); scenes.cleanup(); }
}

/** the rows of a table file (CSV, TSV, XLSX, ODS, or a JSON list or table), as the editor reads them */
export function tableFileRows(file: string): Record<string, unknown>[] {
  if (!fs.existsSync(file)) throw new Error(`table not found: ${file}`);
  if (/\.json$/i.test(file)) return (tableRows(JSON.parse(fs.readFileSync(file, 'utf8'))) ?? []).filter((r): r is Record<string, unknown> => !!r && typeof r === 'object' && !Array.isArray(r));
  return readTableFile(path.basename(file), new Uint8Array(fs.readFileSync(file))).rows;
}

/**
 * A film per row (plan P8.4): each row's version (its columns as the project's variables, the stand-ins named like its
 * columns given its files), rendered one after the other into a folder, named from a pattern (--name, the words of the
 * editor's batch export and the row's columns: {project}-{n}, {firstName}…).
 */
async function renderRows(file: string, base: TrammeDoc, served: string, format: VideoFormat) {
  const rows = tableFileRows(path.resolve(str('data')!));
  if (!rows.length) throw new Error(`${str('data')}: no row to make a film of`);
  const dir = path.resolve(str('out') ?? path.join('out', `${stem(file)}-rows`));
  fs.mkdirSync(dir, { recursive: true });
  const compId = str('comp') ?? base.root, comp = base.compositions[compId];
  const names = fileNames(str('name') ?? '{project}-{n}', rows.map((r) => ({ vars: { ...r, project: stem(file), composition: comp?.name ?? compId, format, size: comp ? `${comp.width}x${comp.height}` : '', date: fileDate() } })));
  console.log(`rendering ${rows.length} versions of ${stem(file)} (${format}), one per row of ${path.basename(str('data')!)} -> ${path.relative(process.cwd(), dir) || '.'}`);
  for (let i = 0; i < rows.length; i++) {
    const doc = docForRow(base, rows[i]), out = path.join(dir, format === 'png' ? names[i] : `${names[i]}.${format}`);
    const s = await session(served, doc);
    try {
      const r = await renderVideo(s.server, s.page, {
        docUrl: s.docUrl, doc, compId: str('comp'), format, samples: num('samples'), from: num('from'), to: num('to'), crf: num('crf'), quality: flags.master ? 'master' : 'fast', ...(flags.fast ? { profile: 'fast' as const } : {}), mute: !!flags.mute, out, pages: num('pages') ?? 1, depth: 8,
        size: str('size'), fps: num('fps'), level: levelOf(str('quality')), alphaCodec: alphaOf(str('alpha')),
      });
      console.log(`  ${i + 1}/${rows.length} ${rowLabel(rows[i], i)}: ${r.frames} frames in ${r.seconds.toFixed(1)} s -> ${path.relative(process.cwd(), out)}`);
    } finally { await s.close(); }
  }
}

function cmdCompare(ref: string, test: string) {
  const threshold = num('threshold') ?? 16;
  const diffDir = str('diff');
  if (diffDir) fs.mkdirSync(diffDir, { recursive: true });
  const timeOf = (f: string) => /_(\d+(?:\.\d+)?)\.png$/.exec(f)?.[1];
  let pairs: [string, string, string][] = [];
  if (fs.statSync(ref).isDirectory()) {
    const tests = new Map(fs.readdirSync(test).filter((f) => f.endsWith('.png')).map((f) => [timeOf(f) ?? f, f]));
    for (const f of fs.readdirSync(ref).filter((x) => x.endsWith('.png'))) {
      const key = timeOf(f) ?? f, g = tests.get(key);
      if (g) pairs.push([key, path.join(ref, f), path.join(test, g)]);
    }
    pairs.sort((a, b) => Number(a[0]) - Number(b[0]));
  } else pairs = [[path.basename(ref), ref, test]];
  if (!pairs.length) throw new Error('no pair of images to compare');
  console.log(`${'image'.padEnd(10)} ${'PSNR'.padStart(7)} ${'moy.'.padStart(6)} ${'max'.padStart(4)} ${`>${threshold}`.padStart(8)}`);
  let worst = Infinity;
  for (const [key, a, b] of pairs) {
    const d = compareFiles(a, b, { threshold, diffOut: diffDir ? path.join(diffDir, `diff_${key}.png`) : null });
    worst = Math.min(worst, d.psnr);
    const psnr = Number.isFinite(d.psnr) ? d.psnr.toFixed(1) : 'inf';
    console.log(`${key.padEnd(10)} ${psnr.padStart(7)} ${d.mean.toFixed(2).padStart(6)} ${String(d.max).padStart(4)} ${(d.over * 100).toFixed(3).padStart(7)}%`);
  }
  console.log(`${pairs.length} pairs, lowest PSNR ${Number.isFinite(worst) ? worst.toFixed(1) : 'inf'} dB`);
}

async function cmdExport(file: string) {
  const doc = readDoc(file);
  const format = str('format');
  const compId = str('comp') ?? doc.root;
  const report = (w: string[]) => { for (const x of w) console.log(`  attention : ${x}`); };
  const write = (out: string, text: string) => { fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, text); };
  const t = num('t') ?? 0;
  const outOf = () => path.resolve(str('out') ?? path.join('out', format === 'lottie' ? `${stem(file)}.lottie.json` : `${stem(file)}_${t.toFixed(3)}.svg`));
  // converted by the render page: its renderer records or draws the layers drawn by code (plan D16), and a project with
  // code converts in the page's sandbox, its expressions and plugins never running in this process
  if (format === 'lottie' || format === 'svg') {
    const animated = format === 'svg' && !!flags.animated;
    const out = animated && !str('out') ? path.resolve(path.join('out', `${stem(file)}.svg`)) : outOf();
    const s = await session(file);
    try {
      const { text, warnings } = await vectorOnPage(s.page, format, t, compId, { ...(flags['outline-text'] ? { text: 'outline' as const } : {}), ...(animated ? { animated: true } : {}) });
      write(out, text);
      console.log(`wrote ${path.relative(process.cwd(), out)}${format === 'lottie' || animated ? ` (${(fs.statSync(out).size / 1024).toFixed(0)} KB)` : ''}`);
      report(warnings);
    } finally { await s.close(); }
  } else if (format === 'wav') {
    const out = path.resolve(str('out') ?? path.join('out', `${stem(file)}.wav`));
    const s = await session(file);
    try {
      const r = await renderAudio(s.server, s.page, s.docUrl, compId, out);
      console.log(`wrote ${path.relative(process.cwd(), r.file)}`);
    } finally { await s.close(); }
  } else throw new Error('export format: lottie, svg or wav (video: tramme render --format)');
}

function cmdImport(file: string) {
  if (!file || !fs.existsSync(file)) throw new Error(`file not found: ${file ?? '(none)'}`);
  const { doc, files, warnings } = fromLottie(JSON.parse(fs.readFileSync(file, 'utf8')));
  const name = path.basename(file).replace(/(\.lottie)?\.json$/, '');
  const dir = path.resolve(str('out') ?? path.join(path.dirname(file), name));
  const c = doc.compositions[doc.root];
  const { manifest } = newProject({ name, width: c.width, height: c.height, fps: c.fps, duration: c.duration });
  fs.mkdirSync(dir, { recursive: true });
  for (const f of files) { fs.mkdirSync(path.dirname(path.join(dir, f.path)), { recursive: true }); fs.writeFileSync(path.join(dir, f.path), f.data); }
  fs.writeFileSync(path.join(dir, MANIFEST), JSON.stringify(manifest, null, 2) + '\n');
  fs.writeFileSync(path.join(dir, DOCUMENT), stringifyDoc(doc));
  const issues = validate(doc, builtinRegistry());
  console.log(`wrote the project ${path.relative(process.cwd(), dir)}: ${Object.values(doc.compositions).reduce((n, x) => n + Object.keys(x.layers).length, 0)} layers, ${files.length} file(s)`);
  for (const w of warnings) console.log(`  attention : ${w}`);
  for (const i of issues) console.log(`  invalid: ${i.path} ${i.message}`);
}

/** every file of a project folder, by its path in the project */
function readFolder(dir: string): Map<string, Uint8Array> {
  const files = new Map<string, Uint8Array>();
  const walk = (rel: string) => {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { if (p !== 'renders' && p !== 'node_modules') walk(p); }
      else files.set(p, new Uint8Array(fs.readFileSync(path.join(dir, p))));
    }
  };
  walk('');
  // a folder of the former name takes today's names
  return migrateProject(files);
}

/** only the small script/text files of scenes: checking must not read a film's large media */
function readSceneScripts(dir: string): Map<string, Uint8Array> {
  const files = new Map<string, Uint8Array>(), root = path.join(dir, 'scenes');
  if (!fs.existsSync(root)) return files;
  const walk = (folder: string) => {
    for (const entry of fs.readdirSync(path.join(dir, folder), { withFileTypes: true })) {
      const relative = `${folder}/${entry.name}`.replaceAll('\\', '/');
      if (entry.isSymbolicLink()) throw new Error(`scene symlink not allowed: ${relative}`);
      if (entry.isDirectory()) walk(relative);
      else if (/\.(html|js|mjs)$/i.test(relative)) {
        const file = path.join(dir, relative);
        if (fs.statSync(file).size > MAX_SCENE_SOURCE) throw new Error(`scene script exceeds 1 MB: ${relative}`);
        files.set(relative, new Uint8Array(fs.readFileSync(file)));
      }
    }
  };
  walk('scenes');
  return files;
}

/** structure (format) then meaning (registry with the project's own plugins) of a project's files */
async function reportProject(files: Map<string, Uint8Array>, label: string) {
  const { issues, doc } = checkProject(files);
  const all = [...issues];
  all.push(...lintSceneFiles(files).map((i) => ({ path: `${i.path}:${i.line}`, message: i.message })));
  if (doc && !issues.length) {
    try { all.push(...validate(doc, await filesRegistry(doc, files)).map((i) => ({ path: `${DOCUMENT}${i.path}`, message: i.message }))); }
    catch (e) { all.push({ path: `${DOCUMENT}/plugins`, message: (e as Error).message }); }
  }
  // the issues are the error itself: a caller that keeps only the error (the renderer of the exports in the cloud) says what is wrong
  if (all.length) throw new Error([`${label}: ${all.length} issue(s)`, ...all.slice(0, 8).map((i) => `  ${i.path} : ${i.message}`), ...(all.length > 8 ? [`  … ${all.length - 8} more`] : [])].join('\n'));
}

async function cmdPack(dir: string) {
  if (!dir || !fs.existsSync(path.join(dir, MANIFEST))) throw new Error(`no Tramme project in ${dir ?? '(none)'} (${MANIFEST} missing)`);
  const files = readFolder(dir);
  for (const k of [...files.keys()]) if (k.startsWith('.tramme/') && !isChatPath(k)) files.delete(k);
  await reportProject(files, dir);
  const out = path.resolve(str('out') ?? `${path.basename(path.resolve(dir))}.tramme`);
  fs.writeFileSync(out, packProject(files));
  console.log(`wrote ${path.relative(process.cwd(), out)} (${files.size} files, ${(fs.statSync(out).size / 1024).toFixed(0)} KB)`);
}

async function cmdUnpack(file: string) {
  if (!file || !fs.existsSync(file)) throw new Error(`archive not found: ${file ?? '(none)'}`);
  const files = unpackProject(new Uint8Array(fs.readFileSync(file)));
  await reportProject(files, file);
  const dir = path.resolve(str('out') ?? path.basename(file).replace(/\.(tramme|trame|emotion)$/, ''));
  if (fs.existsSync(dir) && fs.readdirSync(dir).length) throw new Error(`folder ${dir} exists and is not empty`);
  for (const [p, data] of files) { fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true }); fs.writeFileSync(path.join(dir, p), data); }
  console.log(`wrote the project ${path.relative(process.cwd(), dir)} (${files.size} files)`);
}

async function cmdNodes(file?: string) {
  const reg = file ? await registryOf(file, readDoc(file)).registry : builtinRegistry();
  for (const n of reg.listNodes()) {
    console.log(`${n.type.padEnd(16)} ${n.title}${n.container ? ' (container)' : ''}`);
    for (const [k, d] of Object.entries(n.props)) console.log(`    ${k.padEnd(14)} ${d.type.padEnd(7)} ${JSON.stringify(d.default)}${d.options ? `  [${d.options.join(', ')}]` : ''}`);
  }
  console.log('\neffets');
  for (const e of reg.listEffects()) console.log(`${e.type.padEnd(16)} ${e.title} (${e.stage === 'finish' ? 'composition' : 'layer'}) : ${Object.keys(e.props).join(', ')}`);
  console.log('\nmodificateurs');
  for (const m of reg.listModifiers()) console.log(`${m.type.padEnd(16)} ${m.title} : ${Object.keys(m.params).join(', ')}`);
  const tools = reg.listTools();
  if (tools.length) {
    console.log('\noutils');
    for (const { tool, from } of tools) console.log(`${tool.name.padEnd(16)} ${tool.title ?? tool.description} (${from}) : ${Object.keys((tool.input?.properties ?? {}) as object).join(', ')}`);
  }
}

function cmdSchema() {
  const out = path.resolve(str('out') ?? 'schema/tramme-1.schema.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(documentJsonSchema(), null, 2) + '\n');
  console.log('wrote', path.relative(process.cwd(), out));
}

const COMMANDS: Record<string, () => Promise<void> | void> = {
  validate: () => cmdValidate(pos[0]),
  check: () => cmdCheck(pos[0]),
  still: () => cmdStill(pos[0]),
  render: () => cmdRender(pos[0]),
  premiere: async () => {
    const { premiereExport } = await import('./premiere.ts');
    const doc = pos[0];
    if (!doc || !fs.existsSync(doc)) throw new Error(`document not found: ${doc ?? '(none)'}`);
    const out = path.resolve(str('out') ?? path.join('out', `${stem(doc)}_premiere`));
    const r = await premiereExport(doc, { out, comp: str('comp'), verbose: !!flags.verbose });
    for (const w of r.warnings) console.log(`  note: ${w}`);
    console.log(`-> ${path.relative(process.cwd(), r.xml)} (File > Import in Premiere Pro)`);
    const zip = str('zip');
    if (zip) { const { zipFolder } = await import('./premiere.ts'); zipFolder(out, path.resolve(zip)); console.log(`-> ${zip}`); }
  },
  compare: () => cmdCompare(pos[0], pos[1]),
  schema: cmdSchema,
  export: () => cmdExport(pos[0]),
  import: () => cmdImport(pos[0]),
  pack: () => cmdPack(pos[0]),
  unpack: () => cmdUnpack(pos[0]),
  'cloud-export': async () => {
    const { cloudExport } = await import('./cloud-export.ts');
    const src = pos[0];
    if (!src || !fs.existsSync(src)) throw new Error(`project not found: ${src ?? '(none)'}`);
    // a project folder, its document (the folder sent), or a .tramme archive
    const folder = fs.statSync(src).isDirectory() ? src : src.endsWith('.json') ? path.dirname(src) : null;
    const files = folder ? readFolder(folder) : unpackProject(new Uint8Array(fs.readFileSync(src)));
    const token = str('token') ?? process.env.TRAMME_TOKEN;
    if (!token) throw new Error('an API token is needed: --token tr_… or TRAMME_TOKEN (made in the app, Your space, API tokens)');
    // the same settings as a render here (plan D20): what the online render does not take is said before anything is sent
    const settings = cloudSettingsOf();
    await cloudExport(files, { app: str('app') ?? process.env.TRAMME_APP_URL ?? 'https://app.tramme.dev', token, out: str('out') ?? `${path.basename(src).replace(/\.(tramme|trame|emotion)$/, '')}.${cloudFile(settings.format).ext}`, comp: str('comp'), ...(flags.master ? { profile: 'master' } : {}), ...(flags.fast ? { render: 'fast' as const } : {}), settings });
  },
  nodes: () => cmdNodes(pos[0]),
  bench: async () => { const { bench } = await import('./bench.ts'); await bench(pos[0], { layer: str('layer'), t: num('t'), width: num('width'), height: num('height'), dpr: num('dpr') }); },
  load: async () => { const { runLoad } = await import('./load.ts'); await runLoad(pos, { frames: num('frames'), out: str('out'), json: str('json'), before: str('before') }); },
  'check-export': async () => {
    const format = str('format') ?? 'lottie';
    if (format !== 'lottie' && format !== 'svg') throw new Error('check-export: --format lottie or svg');
    const { checkExport } = await import('./check-export.ts');
    const worst = await checkExport(pos[0], format, String(flags.t ?? '0').split(',').map(Number), path.resolve(str('out') ?? `out/check-${format}`), { compId: str('comp'), outlineText: !!flags['outline-text'], animated: !!flags.animated });
    // --min 30: the check passes when every instant reaches that PSNR
    const min = num('min');
    if (min !== undefined && !(worst >= min)) throw new Error(`check-export: lowest PSNR ${worst.toFixed(1)} dB, under ${min} dB`);
  },
  'check-media': async () => {
    if (!pos[0]) throw new Error('check-media: supply an MP4, MOV or WebM file');
    const { mediaReport, verifyMedia } = await import('./verify-media.ts');
    const expected = Object.fromEntries(['width', 'height', 'fps', 'frames', 'duration'].filter((key) => flags[key] !== undefined).map((key) => {
      if (flags[key] === true) throw new Error(`check-media: --${key} needs a value`);
      return [key, num(key)];
    }));
    const result = await verifyMedia(pos[0], expected, num('timeout'));
    console.log(flags.json ? JSON.stringify(result, null, 2) : mediaReport(result));
    if (!result.ok) process.exitCode = 1;
  },
  agent: async () => { const { companionCommand } = await import('@tramme/companion'); await companionCommand(rest); },
  // Tramme for other agents (plan R13): an MCP server on stdin and stdout over a project folder; this command line checks and renders for it
  mcp: async () => { const { projectMcp } = await import('@tramme/companion'); await projectMcp({ folder: pos[0], cli: [process.execPath, ...process.execArgv, process.argv[1]] }).serve(); },
};

const run = COMMANDS[cmd];
if (!run) {
  console.log('usage: tramme <validate|check|still|render|export|import|pack|unpack|nodes|compare|schema|bench|load|check-media|cloud-export|agent|mcp> ... (see the header of packages/cli/src/main.ts)');
  process.exit(cmd ? 1 : 0);
}
try {
  await run();
} catch (e) {
  // the reason, not the page's call stack Puppeteer appends to it (TRAMME_DEBUG keeps it)
  console.error(process.env.TRAMME_DEBUG ? (e as Error).stack ?? (e as Error).message : plainError((e as Error).message));
  process.exit(1);
}
