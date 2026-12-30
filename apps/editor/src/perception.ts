// What the material holds, found at authoring time and saved as JSON assets
// the render and the assistant read: the music (tempo, beats, bars, sections,
// loudness per band) and the shots of a video. Tools of the editor's
// vocabulary, run by the assistant (use_tool) or from the / menu.

import { ALL_FORMATS, AudioBufferSink, CanvasSink, Input, UrlSource } from 'mediabunny';
import { analyseAudio, busyGrid, clearMargins, dominant, freeSides, keyOf, largestFree, pointer, ToolError, type Op, type ToolContext, type ToolType } from '@tramme/core';
import { t } from './i18n/index.ts';
import { freshId } from './model.ts';
import { sceneMarkersOps } from './blade.ts';
import { progressCallback, type DownloadProgress } from './model-cache.ts';
import { madeBy, type ModelEntry } from './models.ts';
import { chosenModel } from './settings.ts';
import { needsMedia, noPicture } from './tool-errors.ts';

export { dominant };
export const RATE = 16000;

/** a canvas and its 2D context, set up for reading its pixels often */
export const canvas = (width: number, height: number) => {
  const c = Object.assign(document.createElement('canvas'), { width, height });
  return { c, g: c.getContext('2d', { willReadFrequently: true })! };
};

/** a media file's length in seconds, read from its container (a few kB of it); 0 when it cannot be read */
export async function mediaDuration(url: string): Promise<number> {
  // two more tries, then 0: mediabunny's own default tries again for ever, and the layer would wait with it
  const input = new Input({ source: new UrlSource(url, { getRetryDelay: (tries) => (tries < 3 ? 0.5 : null) }), formats: ALL_FORMATS });
  try { return await input.computeDuration(); } catch { return 0; } finally { input.dispose(); }
}

/** whether a media file has a sound of its own (read from its container, a few kB of it); false when it cannot be read */
export async function hasSound(url: string): Promise<boolean> {
  const input = new Input({ source: new UrlSource(url, { getRetryDelay: (tries) => (tries < 3 ? 0.5 : null) }), formats: ALL_FORMATS });
  try { return !!(await input.getPrimaryAudioTrack()); } catch { return false; } finally { input.dispose(); }
}

/** a picture, decoded */
export async function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

/** a picture of w × h drawn at scale k (on a background when given: what is transparent), as a JPEG data URL */
export function jpegOf(image: CanvasImageSource, w: number, h: number, k: number, background?: string): string {
  const { c, g } = canvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
  if (background) { g.fillStyle = background; g.fillRect(0, 0, c.width, c.height); }
  g.drawImage(image, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.86);
}

/** the sound of a media file, mono at RATE, decoded a minute at a time; `seconds` stops at that point of the file */
export async function decodeMono(url: string, signal: AbortSignal, seconds = Infinity): Promise<Float32Array> {
  const input = new Input({ source: new UrlSource(url), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw new Error('this file has no sound');
    if (!(await track.canDecode())) throw new Error(`sound codec not supported by this browser (${track.codec ?? 'unknown'})`);
    const duration = Math.min(await input.computeDuration(), seconds), sink = new AudioBufferSink(track);
    const out = new Float32Array(Math.ceil(duration * RATE));
    for (let from = 0; from < duration; from += 60) {
      if (signal.aborted) throw new Error('stopped');
      const to = Math.min(duration, from + 60);
      const ctx = new OfflineAudioContext(1, Math.max(1, Math.ceil((to - from) * RATE)), RATE);
      for await (const b of sink.buffers(from, to)) {
        const src = ctx.createBufferSource();
        src.buffer = b.buffer;
        src.connect(ctx.destination);
        src.start(Math.max(0, b.timestamp - from), Math.max(0, from - b.timestamp));
      }
      out.set((await ctx.startRendering()).getChannelData(0).subarray(0, out.length - Math.round(from * RATE)), Math.round(from * RATE));
    }
    return out;
  } finally {
    input.dispose();
  }
}

/** the media asset a tool works on: the one given, or the first sound, or the first video */
function mediaOf(ctx: ToolContext, asset: string | undefined, kinds: string[]): string {
  if (asset) {
    const a = ctx.doc.assets[asset];
    if (!a || !kinds.includes(a.type)) throw needsMedia(kinds, `${asset}: a ${kinds.join(' or ')} asset is expected`);
    return asset;
  }
  for (const k of kinds) { const id = Object.entries(ctx.doc.assets).find(([, a]) => a.type === k)?.[0]; if (id) return id; }
  throw needsMedia(kinds, `the project has no ${kinds.join(' or ')}`);
}

/** what a JSON asset holds, read from its file */
export async function readJson(ctx: ToolContext, id: string): Promise<unknown> {
  try { return await (await fetch(ctx.assetUrl(id), { cache: 'no-store' })).json(); } catch (e) { throw new Error(`${id} could not be read: ${(e as Error).message}`); }
}

/** the analyses of the project (the JSON assets these tools save), its event lists and its transcripts, loaded for the checks, the sounds' moments and the expressions that read them */
export async function analyses(ctx: ToolContext): Promise<(id: string) => unknown> {
  const loaded = new Map<string, unknown>();
  await Promise.all(Object.entries(ctx.doc.assets).filter(([id, a]) => a.type === 'json' && /^(analysis|subjects|shots|events|space|transcription)-/.test(id)).map(async ([id]) => {
    try { loaded.set(id, await readJson(ctx, id)); } catch { /* unreadable: left out */ }
  }));
  return (id) => loaded.get(id);
}

/** saves an analysis beside the media and declares it as an asset */
async function save(ctx: ToolContext, asset: string, kind: string, data: unknown, name: string, models?: string[]): Promise<{ id: string; ops: Op[]; reload: string[] }> {
  const id = `${kind}-${asset}`.slice(0, 64);
  // asset ids are letters, digits, _ and -: safe in a path as they are
  const path = await ctx.writeFile(`assets/analysis/${asset}-${kind}.json`, JSON.stringify(data));
  const had = !!ctx.doc.assets[id];
  return { id, ops: [{ op: had ? 'replace' : 'add', path: pointer('assets', id), value: { type: 'json', src: path, name, ...(models ? { madeBy: models } : {}) } }], reload: had ? [id] : [] };
}

const list = (xs: number[], max = 64) => `${xs.slice(0, max).map((x) => x.toFixed(2)).join(', ')}${xs.length > max ? ` … (${xs.length} in all)` : ''}`;

const beats: ToolType<{ asset?: string }> = {
  name: 'beats', title: 'Analyse the music', description: 'finds the tempo, the beats, the bars, the sections and the loudness of a sound or video, so the animation can follow the music',
  input: { type: 'object', properties: { asset: { type: 'string', format: 'asset', assetType: ['audio', 'video'], title: 'Sound' } } },
  ai: { when: 'before cutting to the beat or making things move with the music: then place cuts and entrances on the beats or bars it lists, and use the react modifier or audio() in expressions', avoid: 'footage cut on the speech: cutting on the beats there breaks the sentences' },
  async run({ asset: wanted }, ctx) {
    const asset = mediaOf(ctx, wanted, ['audio', 'video']), a = ctx.doc.assets[asset];
    const samples = await decodeMono(ctx.assetUrl(asset), ctx.signal);
    const analysis = analyseAudio(samples, RATE);
    analysis.key = keyOf(samples, RATE);
    analysis.source = asset;
    const { id, ops, reload } = await save(ctx, asset, 'analysis', analysis, `Analysis · ${a.name ?? asset}`);
    const layers = Object.entries(ctx.doc.compositions[ctx.compId].layers).filter(([, l]) => (l.type === 'audio' || l.type === 'video') && l.props?.[l.type] === asset).map(([lid]) => lid);
    const src = layers[0] ?? id;
    return {
      ops, reload, label: `Analysis of ${a.name ?? asset}`,
      text: [
        `Analysis of "${asset}" saved as asset "${id}" (${analysis.duration} s, times in the file${layers.length ? `; layer ${layers.join(', ')} plays it` : ''}).`,
        analysis.tempo ? `Tempo ${analysis.tempo} bpm, ${analysis.beats.length} beats, ${analysis.downbeats.length} bars.` : 'No steady pulse found (speech, ambience or free tempo): use the hits and the loudness.',
        analysis.downbeats.length ? `Bars at: ${list(analysis.downbeats)}` : '',
        analysis.beats.length ? `Beats at: ${list(analysis.beats, 96)}` : '',
        `Hits at: ${list(analysis.onsets, 48)}`,
        analysis.sections.length ? `Sections (the energy changes for good): ${analysis.sections.map((s) => `${s.t.toFixed(2)} s → level ${s.level}`).join(', ')}` : 'No clear section change.',
        `Follow it: modifier { "type": "react", "source": "${src}", "signal": "beat" | "bar" | "hit" | "rms" | "low" | "mid" | "high", "amount": 0.06, "decay": 0.18 }, or in an expression audio('${src}').pulse(0.2), .energy('low'), .beat, .bar, .phase, .section. With a layer id as source, times follow that layer; cut or enter on the bars for the strongest effect.`,
      ].filter(Boolean).join('\n'),
      notice: analysis.tempo
        ? t('perception.beatsDone', { tempo: analysis.tempo, beats: analysis.beats.length, bars: analysis.downbeats.length, sections: analysis.sections.length })
        : t('perception.noPulse', { hits: analysis.onsets.length }),
    };
  },
};

/** how different two small pictures are: their colour histograms, 0 (same) to 1 */
export function histogram(g: CanvasRenderingContext2D, w: number, h: number): Float32Array {
  const px = g.getImageData(0, 0, w, h).data, bins = new Float32Array(48), n = w * h;
  for (let i = 0; i < px.length; i += 4) { bins[px[i] >> 4]++; bins[16 + (px[i + 1] >> 4)]++; bins[32 + (px[i + 2] >> 4)]++; }
  for (let k = 0; k < 48; k++) bins[k] /= n;
  return bins;
}
export const distance = (a: Float32Array, b: Float32Array) => { let s = 0; for (let k = 0; k < a.length; k++) s += Math.abs(a[k] - b[k]); return s / 6; };
/** a change of picture this large (their distance) is a cut */
export const CUT = 0.3;

/** how often the cut detection looks at a video (s) */
export const SHOT_STEP = 0.2;

/**
 * The cuts in a run of picture changes (the histogram distance from the look
 * before, `step` s apart): a jump well above its neighbourhood, at least 0.6 s
 * from the previous one, placed between the two looks.
 */
export function cutsOf(diffs: { t: number; d: number }[], sensitivity = 0.5, step = SHOT_STEP): number[] {
  const threshold = 0.5 - 0.35 * sensitivity, cuts: number[] = [];
  diffs.forEach(({ t: at, d }, k) => {
    const around = diffs.slice(Math.max(0, k - 5), k + 6).filter((_, j) => j !== Math.min(5, k)).map((x) => x.d);
    const base = around.length ? around.reduce((s, x) => s + x, 0) / around.length : 0;
    if (d > threshold && d > base * 2.5 && (!cuts.length || at - cuts.at(-1)! >= 0.6)) cuts.push(+(at - step / 2).toFixed(2));
  });
  return cuts;
}

/** the cuts and the shots of a video file (s of the file), looking every SHOT_STEP s */
async function detectShots(ctx: ToolContext, asset: string, sensitivity: number): Promise<{ version: 1; kind: 'shots'; source: string; duration: number; cuts: number[]; shots: { from: number; to: number }[] }> {
    const input = new Input({ source: new UrlSource(ctx.assetUrl(asset)), formats: ALL_FORMATS });
    const diffs: { t: number; d: number }[] = [], step = SHOT_STEP;
    let duration = 0;
    try {
      const track = await input.getPrimaryVideoTrack();
      if (!track) throw noPicture();
      duration = await input.computeDuration();
      const W = 48, H = 27, sink = new CanvasSink(track, { width: W, height: H, fit: 'fill', poolSize: 2 });
      const { g } = canvas(W, H);
      const times = Array.from({ length: Math.floor(duration / step) }, (_, i) => +(i * step).toFixed(3));
      let prev: Float32Array | null = null, i = 0;
      for await (const frame of sink.canvasesAtTimestamps(times)) {
        if (ctx.signal.aborted) throw new Error('stopped');
        const at = times[i++];
        ctx.progress?.(i, times.length);
        if (!frame) continue;
        g.drawImage(frame.canvas as CanvasImageSource, 0, 0, W, H);
        const h = histogram(g, W, H);
        if (prev) diffs.push({ t: at, d: distance(prev, h) });
        prev = h;
      }
    } finally {
      input.dispose();
    }
    const cuts = cutsOf(diffs, sensitivity, step);
    const bounds = [0, ...cuts, +duration.toFixed(2)];
    return { version: 1, kind: 'shots', source: asset, duration: +duration.toFixed(3), cuts, shots: bounds.slice(1).map((to, k) => ({ from: bounds[k], to })) };
}

const shots: ToolType<{ asset?: string; sensitivity?: number }> = {
  name: 'shots', title: 'Find the shots', description: 'finds the cuts between shots in a video',
  input: {
    type: 'object',
    properties: {
      asset: { type: 'string', format: 'asset', assetType: 'video', title: 'Video' },
      sensitivity: { type: 'number', minimum: 0.1, maximum: 1, title: 'Sensitivity', description: 'higher finds softer cuts (0.5 by default)' },
    },
  },
  ai: { when: 'before dressing a montage or footage edited elsewhere: titles and transitions land on the cuts it lists', avoid: 'a single continuous shot, or animated graphics: there are no cuts to find' },
  async run({ asset: wanted, sensitivity = 0.5 }, ctx) {
    const asset = mediaOf(ctx, wanted, ['video']), a = ctx.doc.assets[asset];
    const data = await detectShots(ctx, asset, sensitivity), cuts = data.cuts;
    const { id, ops, reload } = await save(ctx, asset, 'shots', data, `Shots · ${a.name ?? asset}`);
    return {
      ops, reload, label: `Shots of ${a.name ?? asset}`,
      text: `${cuts.length} cut(s) in "${asset}" (times in the file), saved as asset "${id}": ${cuts.length ? list(cuts) : 'a single shot'}. Shots: ${data.shots.slice(0, 40).map((s) => `${s.from.toFixed(2)}-${s.to.toFixed(2)}`).join(', ')}.`,
      notice: t('perception.shotsDone', { cuts: cuts.length }),
    };
  },
};

/** a video clip's scenes found and named (plan L17.3): a marker of the clip where each shot begins, from its file's shots (found once, kept) */
const scenes: ToolType<{ layer?: string; sensitivity?: number }> = {
  name: 'scenes', title: 'Name the scenes', description: 'finds the shots of a video clip and puts a named marker of the clip at the start of each one (Scene 1, Scene 2…)',
  input: {
    type: 'object',
    properties: {
      layer: { type: 'string', format: 'layer', layerType: 'video', title: 'Video clip', description: 'the clip whose scenes are named (the selected video by default)' },
      sensitivity: { type: 'number', minimum: 0.1, maximum: 1, title: 'Sensitivity', description: 'higher finds softer cuts (0.5 by default)' },
    },
  },
  ai: { when: 'to see and name the scenes of a long clip filmed or edited elsewhere before cutting it up', avoid: 'a clip with one shot; a clip already marked' },
  async run({ layer: wanted, sensitivity = 0.5 }, ctx) {
    const c = ctx.doc.compositions[ctx.compId];
    const id = wanted ?? ctx.selection.find((x) => c.layers[x]?.type === 'video') ?? Object.keys(c.layers).find((x) => c.layers[x].type === 'video');
    const l = id ? c.layers[id] : undefined;
    if (!id || l?.type !== 'video' || typeof l.props?.video !== 'string') throw new ToolError('needs-video', 'a video clip is expected');
    const asset = l.props.video as string, kept = ctx.doc.assets[`shots-${asset}`];
    let data: { shots: { from: number; to: number }[] } | null = null, ops: Op[] = [], reload: string[] = [];
    if (kept?.type === 'json') { try { data = JSON.parse((await ctx.readText(kept.src)) ?? 'null'); } catch { data = null; } }
    if (!data?.shots) {
      const found = await detectShots(ctx, asset, sensitivity);
      const saved = await save(ctx, asset, 'shots', found, `Shots · ${ctx.doc.assets[asset]?.name ?? asset}`);
      data = found; ops = saved.ops; reload = saved.reload;
    }
    const markers = sceneMarkersOps(ctx.doc, ctx.compId, id, data.shots, (n) => t('timeline.sceneN', { n }));
    return {
      ops: [...ops, ...markers], reload, label: t('timeline.nameScenes'),
      text: `${data.shots.length} shot(s) in the file of "${id}"; ${markers.length ? 'markers added on the clip at each scene inside the part it plays' : 'no new scene inside the part it plays'}.`,
      notice: t('timeline.scenesNamed', { n: data.shots.length }),
    };
  },
};

// ── people in the picture ────────────────────────────────────
interface Detection { label: string; score: number; box: { xmin: number; ymin: number; xmax: number; ymax: number } }
type Detector = (image: unknown, opts: { threshold: number }) => Promise<Detection[]>;

/** a model loaded on first use and kept; a failed load is tried again next time */
export function onDemand<T>(what: string, load: () => Promise<T>): () => Promise<T> {
  let loading: Promise<T> | null = null;
  return () => (loading ??= load().catch((e) => { loading = null; throw new ToolError('model-unreachable', `${what} could not load: ${(e as Error).message}`); }));
}

const PIPELINES = new Map<string, () => Promise<unknown>>();

/** how a pipeline runs: cpu on the processor whatever the device (its smaller weights download faster); progress told while its files download */
export interface PipelineRun { cpu?: boolean; progress?: DownloadProgress }

/**
 * A model's transformers.js pipeline, loaded on first use and kept (per
 * model): on the GPU (WebGPU) in the precisions its adapter lists, in turn,
 * on the processor without one or when the GPU refuses them all (slower).
 */
export function pipelineOf<T>(entry: ModelEntry, what: string, run: PipelineRun = {}): Promise<T> {
  const a = entry.adapter;
  if (a.kind !== 'pipeline') return Promise.reject(new Error(`${entry.name} does not run as a pipeline`));
  const key = run.cpu ? `${entry.id}:cpu` : entry.id;
  if (!PIPELINES.has(key)) PIPELINES.set(key, onDemand(what, () => import('@huggingface/transformers').then(async ({ pipeline }) => {
    const told = run.progress ? { progress_callback: progressCallback(run.progress) } : {};
    const make = (opts: object) => pipeline(a.pipeline, entry.source, { revision: entry.revision, ...told, ...opts } as never);
    const cpu = () => make({ dtype: a.cpu });
    if (run.cpu || !('gpu' in navigator)) return cpu();
    let p = make({ device: 'webgpu', dtype: a.gpu[0] });
    for (const dtype of a.gpu.slice(1)) p = p.catch(() => make({ device: 'webgpu', dtype }));
    return p.catch(cpu);
  })));
  return PIPELINES.get(key)!() as Promise<T>;
}

/** the object detector chosen in the settings (by default YOLOS tiny, a few MB), downloaded once and run in the browser */
const loadDetector = async () => {
  const { RawImage } = await import('@huggingface/transformers');
  const detect = await pipelineOf<Detector>(chosenModel('detection'), 'the detection model');
  return { detect, fromCanvas: (c: HTMLCanvasElement) => RawImage.fromCanvas(c) };
};

export interface PersonBox { x: number; y: number; w: number; h: number; label: string; score: number }

/** what the detector sees in a picture (a canvas about 512 px wide is enough): boxes in 0..1 of its size, labelled (person, car, dog, bicycle, surfboard, bottle…) */
export async function objectsIn(canvas: HTMLCanvasElement, threshold = 0.6): Promise<PersonBox[]> {
  const { detect, fromCanvas } = await loadDetector();
  const found = await detect(fromCanvas(canvas), { threshold });
  return found.map((d) => ({
    x: +(d.box.xmin / canvas.width).toFixed(3), y: +(d.box.ymin / canvas.height).toFixed(3),
    w: +((d.box.xmax - d.box.xmin) / canvas.width).toFixed(3), h: +((d.box.ymax - d.box.ymin) / canvas.height).toFixed(3), label: d.label, score: +d.score.toFixed(2),
  }));
}

/** the people in a picture */
export const peopleIn = async (canvas: HTMLCanvasElement, threshold = 0.6) => (await objectsIn(canvas, threshold)).filter((d) => d.label === 'person');

/** where the people are, summed up for the assistant: their extent and the free sides */
function layoutOf(frames: { boxes: { x: number; y: number; w: number; h: number }[] }[]): string {
  const all = frames.flatMap((f) => f.boxes);
  if (!all.length) return 'Nobody found: the whole frame is free.';
  const x0 = Math.min(...all.map((b) => b.x)), x1 = Math.max(...all.map((b) => b.x + b.w)), y0 = Math.min(...all.map((b) => b.y)), y1 = Math.max(...all.map((b) => b.y + b.h));
  const free = [x0 > 0.3 && `left (x < ${x0.toFixed(2)})`, x1 < 0.7 && `right (x > ${x1.toFixed(2)})`, y0 > 0.2 && `top (y < ${y0.toFixed(2)})`, y1 < 0.8 && `bottom (y > ${y1.toFixed(2)})`].filter(Boolean);
  return `People seen over the whole span within x ${x0.toFixed(2)}..${x1.toFixed(2)}, y ${y0.toFixed(2)}..${y1.toFixed(2)} of the picture (0..1, the head in the top quarter of each box). ${free.length ? `Free for text: ${free.join(', ')}.` : 'No side stays free: put text above or below the head, on a band or a box.'}`;
}

const subjects: ToolType<{ asset?: string; every?: number }> = {
  name: 'subjects', title: 'Find the people', description: 'finds where the people are in a video or an image over time, so text and graphics stay off faces',
  input: {
    type: 'object',
    properties: {
      asset: { type: 'string', format: 'asset', assetType: ['video', 'image'], title: 'Video or image' },
      every: { type: 'number', minimum: 0.2, maximum: 5, title: 'Every (s)', description: 'time between two looks (0.5 s by default)' },
    },
  },
  ai: { when: 'before placing titles, captions or graphics over filmed people: the check tool then warns when text covers a face', avoid: 'pictures with no people; running it again on a file that has not changed' },
  async run({ asset: wanted, every = 0.5 }, ctx) {
    const asset = mediaOf(ctx, wanted, ['video', 'image']), a = ctx.doc.assets[asset];
    const pic = canvas(1, 1), frames: { t: number; boxes: PersonBox[] }[] = [];
    const look = async (t: number, source: CanvasImageSource, w: number, h: number) => {
      const k = Math.min(1, 512 / Math.max(w, h));
      pic.c.width = Math.round(w * k); pic.c.height = Math.round(h * k);
      pic.g.drawImage(source, 0, 0, pic.c.width, pic.c.height);
      frames.push({ t: +t.toFixed(3), boxes: await peopleIn(pic.c) });
    };
    let width = 0, height = 0;
    if (a.type === 'image') {
      const img = await loadImage(ctx.assetUrl(asset));
      width = img.naturalWidth; height = img.naturalHeight;
      await look(0, img, width, height);
    } else {
      const input = new Input({ source: new UrlSource(ctx.assetUrl(asset)), formats: ALL_FORMATS });
      try {
        const track = await input.getPrimaryVideoTrack();
        if (!track) throw noPicture();
        width = track.displayWidth; height = track.displayHeight;
        const duration = await input.computeDuration(), step = Math.max(every, duration / 240);
        const times = Array.from({ length: Math.max(1, Math.floor(duration / step)) }, (_, i) => +(i * step).toFixed(3));
        const sink = new CanvasSink(track, { width: Math.round(width * Math.min(1, 512 / Math.max(width, height))), height: Math.round(height * Math.min(1, 512 / Math.max(width, height))), fit: 'fill', poolSize: 2 });
        let i = 0;
        for await (const f of sink.canvasesAtTimestamps(times)) {
          if (ctx.signal.aborted) throw new Error('stopped');
          const at = times[i++];
          ctx.progress?.(i, times.length);
          if (f) await look(at, f.canvas as CanvasImageSource, (f.canvas as HTMLCanvasElement).width, (f.canvas as HTMLCanvasElement).height);
        }
      } finally {
        input.dispose();
      }
    }
    const data = { version: 1, kind: 'subjects', source: asset, width, height, frames };
    const { id, ops, reload } = await save(ctx, asset, 'subjects', data, `People · ${a.name ?? asset}`, [madeBy(chosenModel('detection'))]);
    const seen = frames.filter((f) => f.boxes.length).length;
    return {
      ops, reload, label: `People in ${a.name ?? asset}`,
      text: `People found in ${seen} of ${frames.length} look(s) at "${asset}", saved as asset "${id}". ${layoutOf(frames)} The check tool now warns when text covers a face.`,
      notice: t('perception.subjectsDone', { seen, looks: frames.length }),
    };
  },
};

// ── colours of the picture ───────────────────────────────────
/** an image, or a video's frame at `at` (s), drawn on a 96 × 96 canvas */
export async function pictureCanvas(ctx: ToolContext, asset: string, at = 0): Promise<CanvasRenderingContext2D> {
  const { g } = canvas(96, 96);
  if (ctx.doc.assets[asset]?.type === 'image') {
    g.drawImage(await loadImage(ctx.assetUrl(asset)), 0, 0, 96, 96);
    return g;
  }
  const input = new Input({ source: new UrlSource(ctx.assetUrl(asset)), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw noPicture();
    const f = await new CanvasSink(track, { width: 96, height: 96, fit: 'fill' }).getCanvas(at);
    if (!f) throw new Error(`no frame at ${at} s`);
    g.drawImage(f.canvas as CanvasImageSource, 0, 0, 96, 96);
  } finally { input.dispose(); }
  return g;
}

/** a colour as #RRGGBB */
export const hex = ([r, g, b]: [number, number, number]) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
const saturation = ([r, g, b]: [number, number, number]) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx ? (mx - mn) / mx : 0; };
const luma = ([r, g, b]: [number, number, number]) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

/** the main colours of a picture drawn on a canvas, and the plate, ink and accent they give (the ink always reads on the plate) */
export function paletteOf(g: CanvasRenderingContext2D, w: number, h: number) {
  const colours = dominant(g.getImageData(0, 0, w, h).data);
  if (!colours.length) throw new Error('no colour found');
  // the plate: the largest dark or light group; the ink: the most contrasting; the accent: the most saturated of the rest
  const plate = colours[0].rgb, ink = [...colours].sort((x, y) => Math.abs(luma(y.rgb) - luma(plate)) - Math.abs(luma(x.rgb) - luma(plate)))[0].rgb;
  const inkSafe: [number, number, number] = Math.abs(luma(ink) - luma(plate)) < 0.45 ? (luma(plate) > 0.5 ? [17, 17, 17] : [255, 255, 255]) : ink;
  const accent = [...colours].filter((c) => c.rgb !== plate).sort((x, y) => saturation(y.rgb) * (0.5 + y.share) - saturation(x.rgb) * (0.5 + x.share))[0]?.rgb ?? inkSafe;
  return { colours, plate: hex(plate), ink: hex(inkSafe), accent: hex(accent) };
}

/** the colour tokens a palette sets: each colour, then plate, ink and accent (`from` names the picture they come from) */
export function paletteOps(p: ReturnType<typeof paletteOf>, from: string): Op[] {
  return [
    ...p.colours.map((c, i) => ({ op: 'add' as const, path: pointer('tokens', `picture${i + 1}`), value: { type: 'color', value: hex(c.rgb), description: `${Math.round(c.share * 100)} % of ${from}` } })),
    { op: 'add', path: pointer('tokens', 'plate'), value: { type: 'color', value: p.plate } },
    { op: 'add', path: pointer('tokens', 'ink'), value: { type: 'color', value: p.ink } },
    { op: 'add', path: pointer('tokens', 'accent'), value: { type: 'color', value: p.accent } },
  ];
}

const palette: ToolType<{ asset?: string; t?: number; tokens?: boolean }> = {
  name: 'palette', title: 'Colours of a picture', description: 'takes the main colours of an image or a video frame and offers them as colour tokens (plate, ink, accent)',
  input: {
    type: 'object',
    properties: {
      asset: { type: 'string', format: 'asset', assetType: ['image', 'video'], title: 'Image or video' },
      t: { type: 'number', minimum: 0, title: 'Time in the video (s)' },
      tokens: { type: 'boolean', title: 'Make tokens', description: 'set plate, ink and accent from these colours (yes by default)' },
    },
  },
  ai: { when: 'dressing footage or a photo: graphics in the colours of the picture look designed for it; also on a picture you generated when the project has no palette yet: its colours become the tokens of the project (a picture in the right colours first, then the palette from it)', avoid: 'replacing colours the user chose; a frame that is mostly black or a title' },
  async run({ asset: wanted, t: at = 0, tokens = true }, ctx) {
    const asset = mediaOf(ctx, wanted, ['image', 'video']), a = ctx.doc.assets[asset];
    const p = paletteOf(await pictureCanvas(ctx, asset, at), 96, 96), { colours } = p;
    const ops: Op[] = tokens ? paletteOps(p, asset) : [];
    return {
      ops, label: `Colours of ${a.name ?? asset}`,
      text: `Main colours of "${asset}"${a.type === 'video' ? ` at ${at} s` : ''}: ${colours.map((c) => `${hex(c.rgb)} (${Math.round(c.share * 100)} %)`).join(', ')}. ${tokens ? `Tokens set: picture1..${colours.length}, plate ${p.plate}, ink ${p.ink}, accent ${p.accent}.` : ''}`,
      notice: t('perception.paletteDone', { colours: colours.map((c) => hex(c.rgb)).join(' ') }),
    };
  },
};

// ── free space of a frame ────────────────────────────────────
/** how busy each cell of a small canvas is and its luminance (the measure is the core's) */
const busyOf = (g: CanvasRenderingContext2D, w: number, h: number) => busyGrid(g.getImageData(0, 0, w, h).data, w, h);

/** the free space of a picture of w × h pixels (a frame of a video at `at`): its grid of how busy and how bright, its clear sides and rectangle */
export function spaceOf(source: CanvasImageSource, w: number, h: number, asset: string, at = 0) {
  const gw = w >= h ? 48 : 27, gh = w >= h ? 27 : 48;
  const { g } = canvas(gw, gh);
  g.drawImage(source, 0, 0, gw, gh);
  const { busy, luma } = busyOf(g, gw, gh);
  const grid = { cols: gw, rows: gh, busy };
  return { version: 1 as const, kind: 'space' as const, source: asset, t: at, width: w, height: h, cols: gw, rows: gh, busy, luma, sides: freeSides(grid), rect: largestFree(grid), margins: clearMargins(grid) };
}

const space: ToolType<{ asset?: string; t?: number }> = {
  name: 'space', title: 'Free space', description: 'finds where a frame stays clear (the free sides, the largest clear rectangle) so titles and captions land where nothing matters sits',
  input: {
    type: 'object',
    properties: {
      asset: { type: 'string', format: 'asset', assetType: ['image', 'video'], title: 'Image or video' },
      t: { type: 'number', minimum: 0, title: 'Time in the video (s)' },
    },
  },
  ai: { when: 'before placing a title, a caption block or a logo over footage or a photo: it says where the frame is quiet, and the space stays saved as data for the checks', avoid: 'graphics on a plain background, where the whole frame is free' },
  async run({ asset: wanted, t: at = 0 }, ctx) {
    const asset = mediaOf(ctx, wanted, ['image', 'video']), a = ctx.doc.assets[asset];
    // the grid follows the frame's shape: 48 cells across the long side
    let source: CanvasImageSource, w = 0, h = 0;
    if (a.type === 'image') {
      const img = await loadImage(ctx.assetUrl(asset));
      source = img; w = img.naturalWidth; h = img.naturalHeight;
    } else {
      const input = new Input({ source: new UrlSource(ctx.assetUrl(asset)), formats: ALL_FORMATS });
      try {
        const track = await input.getPrimaryVideoTrack();
        if (!track) throw noPicture();
        w = track.displayWidth; h = track.displayHeight;
        // the frame is read straight at the grid's size: a 4K video is not decoded full width for 48 cells
        const f = await new CanvasSink(track, { width: w >= h ? 48 : 27, height: w >= h ? 27 : 48, fit: 'fill' }).getCanvas(at);
        if (!f) throw new Error(`no frame at ${at} s`);
        source = f.canvas as CanvasImageSource;
      } finally { input.dispose(); }
    }
    const data = spaceOf(source, w, h, asset, at), { cols: gw, rows: gh, sides, rect, margins } = data;
    const { id, ops, reload } = await save(ctx, asset, 'space', data, `Free space · ${a.name ?? asset}`);
    const pct = (x: number) => `${Math.round(x * 100)} %`;
    return {
      ops, reload, label: `Free space of ${a.name ?? asset}`,
      text: [
        `Free space of "${asset}"${a.type === 'video' ? ` at ${at} s` : ''}, saved as asset "${id}" (a ${gw}×${gh} grid of how busy each cell is and how bright it is, plus the sides and the largest clear rectangle, all in fractions of the frame).`,
        `Clear edges: left ${pct(sides.left)}, right ${pct(sides.right)}, top ${pct(sides.top)}, bottom ${pct(sides.bottom)}.`,
        `Clear bands inward from each edge: left ${pct(margins.left)}, right ${pct(margins.right)}, top ${pct(margins.top)}, bottom ${pct(margins.bottom)} of the frame.`,
        `The largest clear rectangle holds at x ${pct(rect.x)}–${pct(rect.x + rect.w)}, y ${pct(rect.y)}–${pct(rect.y + rect.h)}: that is where a title or a caption block fits without covering what matters.`,
        'The check tool reads the same data: it warns when text lands on a busy cell.',
      ].join('\n'),
      notice: t('perception.spaceDone', { free: pct(Math.max(sides.left, sides.right, sides.top, sides.bottom)) }),
    };
  },
};

// ── a still of the composition ───────────────────────────────
const still: ToolType<{ at?: number; place?: boolean }> = {
  name: 'still', title: 'Save a still', description: 'saves a picture of the composition at a moment as an image asset (a cover, a thumbnail, a frame to reuse)',
  input: {
    type: 'object',
    properties: {
      at: { type: 'number', minimum: 0, title: 'At (s)' },
      place: { type: 'boolean', title: 'Place it', description: 'add the still to the composition as its own layer (no by default)' },
    },
  },
  ai: { when: 'a cover or a thumbnail for the video, or a frame worth keeping as a picture', avoid: 'as a substitute for a real export: the still is a working copy' },
  async run({ at: atWanted, place = false }, ctx) {
    const c = ctx.doc.compositions[ctx.compId];
    const at = r2(Math.max(0, Math.min(atWanted ?? ctx.time, c.duration)));
    const url = await ctx.renderStill(at);
    const blob = await (await fetch(url)).blob();
    const id = `still-${Math.round(at * 1000)}`.slice(0, 64);
    const path = await ctx.writeFile(`assets/stills/${id}.jpg`, blob);
    const had = !!ctx.doc.assets[id];
    const ops: Op[] = [{ op: had ? 'replace' : 'add', path: pointer('assets', id), value: { type: 'image', src: path, name: `Still at ${at.toFixed(2)} s` } }];
    if (place) {
      const taken: Record<string, unknown> = { ...c.layers };
      const lid = freshId(taken, id);
      ops.push(
        { op: 'add', path: pointer('compositions', ctx.compId, 'layers', lid), value: { type: 'image', name: `Still at ${at.toFixed(2)} s`, in: ctx.time, props: { image: id, size: [c.width, c.height], fit: 'contain' }, transform: { position: [Math.round(c.width / 2), Math.round(c.height / 2)] } } },
        { op: 'replace', path: pointer('compositions', ctx.compId, 'order'), value: [...c.order, lid] },
      );
    }
    return {
      ops, reload: had ? [id] : [], label: `Still at ${at.toFixed(2)} s`,
      text: `The composition at ${at.toFixed(2)} s is saved as the image asset "${id}" (assets/stills/${id}.jpg).${place ? ' Placed as its own layer.' : ''} Covers and thumbnails read best at a pause: a face looking at the camera, one clear subject, room for a title.`,
      notice: t('perception.stillDone', { at: at.toFixed(2) }),
    };
  },
};

const r2 = (x: number) => Math.round(x * 100) / 100;

export const PERCEPTION_TOOLS: ToolType[] = [beats, shots, scenes, subjects, palette, space, still];

/**
 * A short run of a pipeline model on a blank input (a small grey picture, a
 * second of silence): a model hub id the user typed is used only once it has
 * loaded and answered. Throws with the reason otherwise.
 */
export async function tryPipeline(entry: ModelEntry): Promise<void> {
  if (entry.adapter.kind !== 'pipeline') throw new Error(`${entry.name} does not run as a pipeline`);
  const run = await pipelineOf<(input: unknown, opts?: object) => Promise<unknown>>(entry, entry.name);
  if (entry.adapter.pipeline === 'automatic-speech-recognition') { await run(new Float32Array(16000)); return; }
  const { RawImage } = await import('@huggingface/transformers');
  const c = canvas(64, 64);
  c.g.fillStyle = '#808080';
  c.g.fillRect(0, 0, 64, 64);
  await run(RawImage.fromCanvas(c.c));
}
